-- 005_repair_intake.sql
-- Repair intake checklist, customer tracking code and public status lookup.
-- Run once in Supabase > SQL Editor. Safe to re-run (uses IF NOT EXISTS / OR REPLACE).
-- Builds on 001_schema.sql: public.repair_tickets, public.repair_status, public.current_role().

-- 1. New columns on repair tickets
alter table public.repair_tickets
  add column if not exists customer_name     text,
  add column if not exists customer_phone    text,
  add column if not exists sms_consent       boolean not null default false,
  add column if not exists intake_check      jsonb   not null default '{}'::jsonb,  -- device check at drop-off
  add column if not exists condition_notes   text,
  add column if not exists accessories_left  text,                                  -- case, SIM tray, charger...
  add column if not exists find_my_off       boolean,                               -- iCloud / Google lock status
  add column if not exists deposit           numeric(12,2) not null default 0 check (deposit >= 0),
  add column if not exists terms_accepted_at timestamptz,
  add column if not exists tracking_code     text,
  add column if not exists ready_at          timestamptz,
  add column if not exists picked_up_at      timestamptz,
  add column if not exists review_requested_at timestamptz;

-- Passcodes are never stored: the policy is that staff never ask for them.

-- 2. Short tracking code for customers (6 characters, no look-alike letters)
create or replace function public.new_tracking_code()
returns text language sql volatile as $$
  select string_agg(substr('ABCDEFGHJKMNPQRSTUVWXYZ23456789', 1 + floor(random() * 31)::int, 1), '')
  from generate_series(1, 6)
$$;

update public.repair_tickets set tracking_code = public.new_tracking_code() where tracking_code is null;
alter table public.repair_tickets alter column tracking_code set default public.new_tracking_code();
create unique index if not exists repair_tickets_tracking_code_key on public.repair_tickets (tracking_code);

-- 3. Timestamps follow the status
create or replace function public.repair_ticket_touch()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  if new.status = 'ready' and (old.status is distinct from 'ready') and new.ready_at is null then new.ready_at := now(); end if;
  if new.status = 'completed' and (old.status is distinct from 'completed') and new.picked_up_at is null then new.picked_up_at := now(); end if;
  return new;
end $$;
drop trigger if exists repair_ticket_touch on public.repair_tickets;
create trigger repair_ticket_touch before update on public.repair_tickets
  for each row execute function public.repair_ticket_touch();

-- 4. Technicians can pick up unassigned tickets (owner/manager rules from 001 stay as they are)
drop policy if exists "repairs technician claim" on public.repair_tickets;
create policy "repairs technician claim" on public.repair_tickets for update to authenticated
  using (public.current_role() = 'technician' and technician_id is null)
  with check (public.current_role() = 'technician' and technician_id = auth.uid());

-- 5. Public status lookup for the website ("Track my repair").
-- Needs the tracking code AND the last 4 digits of the phone. Returns status only, no personal data.
create or replace function public.track_repair(p_code text, p_phone_last4 text)
returns table (ticket_number bigint, device text, status public.repair_status, updated_at timestamptz, ready_at timestamptz)
language sql stable security definer set search_path = public as $$
  select t.ticket_number, t.device, t.status, t.updated_at, t.ready_at
  from public.repair_tickets t
  where t.tracking_code = upper(trim(p_code))
    and length(regexp_replace(coalesce(p_phone_last4, ''), '\D', '', 'g')) = 4
    and right(regexp_replace(coalesce(t.customer_phone, ''), '\D', '', 'g'), 4) = regexp_replace(p_phone_last4, '\D', '', 'g')
  limit 1
$$;
revoke all on function public.track_repair(text, text) from public;
grant execute on function public.track_repair(text, text) to anon, authenticated;

-- 6. Website phones list straight from inventory.
-- Inventory (inventory.html) already has "website_visible". The public site can read ONLY these fields
-- of products marked visible, active and in stock. Cost, minimum price and quantity stay private.
create or replace function public.public_phones()
returns table (name text, category text, price numeric, image_url text)
language sql stable security definer set search_path = public as $$
  select p.name, p.category, p.price, p.image_url
  from public.products p
  where p.website_visible and p.active and p.quantity > 0
    and p.category ~* 'phone' and p.category !~* 'case|charg|cable|protect|accessor|part'
  order by p.price desc
$$;
revoke all on function public.public_phones() from public;
grant execute on function public.public_phones() to anon, authenticated;
