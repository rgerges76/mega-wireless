// Sends repair texts ("ready for pickup", "review request") from the store's Android phone
// through SMSGate (https://sms-gate.app, Cloud mode). POST /api/repair-sms
//
// Security: the caller must be a logged-in staff member. We verify the Supabase session and read the
// ticket with the caller's own token, so Supabase RLS decides who may see it. The message text is
// built here from the ticket, never taken from the browser, so this cannot be used to text anyone else.
//
// Netlify environment variables: SMSGATE_USERNAME, SMSGATE_PASSWORD (shown on the app's Home tab).
// Optional: SMSGATE_URL (default https://api.sms-gate.app/3rdparty/v1), SMS_HOURLY_LIMIT (default 40).
import { getStore } from "@netlify/blobs";

const SUPABASE_URL = process.env.SUPABASE_URL || "https://fmppmrckilezaptjupkh.supabase.co";
const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || "sb_publishable_-1bjCijQPK60H5K0UuKs3A_fh4ATNKG";
const GATE = (process.env.SMSGATE_URL || "https://api.sms-gate.app/3rdparty/v1").replace(/\/+$/, "");
const REVIEW_URL = "https://g.page/r/CfDfDLKtcJSREBM/review";
const ORIGINS = ["https://megawirelessusa.com", "https://www.megawirelessusa.com"];

const json = (status, body) => new Response(JSON.stringify(body), {
  status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
});
const clean = (s, max) => String(s ?? "").replace(/[\u0000-\u001f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);

export function buildText(kind, t) {
  const device = clean(t.device, 28) || "device";
  if (kind === "ready") {
    return `Mega Wireless: your ${device} (ticket #${t.ticket_number}) is ready for pickup at 4717 B Nolensville Pike, open 10 AM-8 PM. Reply STOP to opt out.`;
  }
  return `Thanks for choosing Mega Wireless! A quick Google review helps us a lot: ${REVIEW_URL} Reply STOP to opt out.`;
}

export default async (req) => {
  if (req.method !== "POST") return json(405, { error: "POST only" });
  const origin = req.headers.get("origin") || "";
  if (origin && !ORIGINS.includes(origin) && !origin.startsWith("http://localhost:") && !/^https:\/\/[a-z0-9-]+--megawireless[a-z0-9-]*\.netlify\.app$/.test(origin)) {
    return json(403, { error: "Bad origin" });
  }
  const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
  if (!token) return json(401, { error: "Please log in again." });

  let body;
  try { body = await req.json(); } catch { return json(400, { error: "Bad request" }); }
  const kind = body.kind === "review" ? "review" : body.kind === "ready" ? "ready" : null;
  const id = String(body.ticket_id || "");
  if (!kind || !/^[0-9a-f-]{36}$/i.test(id)) return json(400, { error: "Bad request" });

  if (!process.env.SMSGATE_USERNAME || !process.env.SMSGATE_PASSWORD) {
    return json(503, { error: "not_configured", message: "Automatic texts are not set up yet." });
  }

  // 1. Who is calling? (valid Supabase staff session)
  const sbHeaders = { apikey: SUPABASE_ANON_KEY, authorization: `Bearer ${token}` };
  const who = await fetch(`${SUPABASE_URL}/auth/v1/user`, { headers: sbHeaders });
  if (!who.ok) return json(401, { error: "Please log in again." });
  const user = await who.json();

  // 2. Load the ticket with the caller's permissions (RLS).
  const tr = await fetch(`${SUPABASE_URL}/rest/v1/repair_tickets?id=eq.${id}&select=id,ticket_number,device,status,customer_phone,sms_consent`, { headers: sbHeaders });
  if (!tr.ok) return json(403, { error: "Not allowed to read this ticket." });
  const t = (await tr.json())[0];
  if (!t) return json(404, { error: "Ticket not found." });
  if (!t.sms_consent) return json(409, { error: "Customer did not agree to texts." });
  if (kind === "ready" && t.status !== "ready") return json(409, { error: "Ticket is not marked Ready." });
  if (kind === "review" && t.status !== "completed") return json(409, { error: "Ticket is not completed yet." });
  let digits = String(t.customer_phone || "").replace(/\D/g, "");
  if (digits.length === 11 && digits[0] === "1") digits = digits.slice(1);
  if (digits.length !== 10) return json(409, { error: "Customer phone number is not valid." });

  // 3. Duplicate + volume guards.
  const store = getStore("repair-sms");
  const key = `sent/${t.id}/${kind}`;
  const prev = await store.get(key, { type: "json" });
  if (prev && !body.force && Date.now() - prev.at < 12 * 3600 * 1000) {
    return json(409, { error: "already_sent", sentAt: new Date(prev.at).toISOString() });
  }
  const hourKey = `hour/${Math.floor(Date.now() / 3600000)}`;
  const count = Number((await store.get(hourKey, { type: "json" }))?.n || 0);
  const limit = Number(process.env.SMS_HOURLY_LIMIT || 40);
  if (count >= limit) return json(429, { error: `Hourly text limit reached (${limit}). Try again later.` });

  // 4. Send through the store phone.
  const text = buildText(kind, t);
  const auth = Buffer.from(`${process.env.SMSGATE_USERNAME}:${process.env.SMSGATE_PASSWORD}`).toString("base64");
  let gate;
  try {
    gate = await fetch(`${GATE}/messages`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Basic ${auth}` },
      body: JSON.stringify({ textMessage: { text }, phoneNumbers: [`+1${digits}`], ttl: 3600 }),
    });
  } catch (e) {
    return json(502, { error: "Could not reach the SMS service." });
  }
  const gateBody = await gate.json().catch(() => ({}));
  if (!gate.ok) {
    const msg = gate.status === 401 ? "SMS app username/password is wrong." : (gateBody.message || `SMS service error ${gate.status}`);
    return json(502, { error: msg });
  }

  await store.setJSON(key, { at: Date.now(), by: user.email || user.id, msgId: gateBody.id || null });
  await store.setJSON(hourKey, { n: count + 1 });
  return json(200, { ok: true, status: gateBody.state || gateBody.status || "queued", id: gateBody.id || null, to: `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}` });
};

export const config = { path: "/api/repair-sms" };
