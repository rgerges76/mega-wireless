// Auto-reply text for the website "Request a repair" form (Netlify form "repair-request").
// Netlify runs this function by itself after every verified (non-spam) form submission.
//
// Sends ONE text from the store's Android phone (SMSGate, same account as repair-sms.mjs) only when:
//  - the form is "repair-request", and
//  - the customer ticked the optional SMS consent box, and
//  - the phone number is a valid 10-digit US number, and
//  - we have not auto-replied to that number in the last 12 hours, and
//  - the shared hourly text limit (SMS_HOURLY_LIMIT, default 40) is not reached.
// The text is a fixed template; only a cleaned device name (letters, digits, spaces) is inserted.
// The owner still gets the normal Netlify email for every submission.
import { getStore } from "@netlify/blobs";

const GATE = (process.env.SMSGATE_URL || "https://api.sms-gate.app/3rdparty/v1").replace(/\/+$/, "");

const PROBLEMS = {
  en: { "Screen": "screen", "Battery": "battery", "Charging port": "charging port", "Water damage": "water damage", "Camera": "camera", "Computer / laptop": "computer", "Other / not sure": "repair" },
  es: { "Screen": "pantalla", "Battery": "batería", "Charging port": "puerto de carga", "Water damage": "daño por agua", "Camera": "cámara", "Computer / laptop": "computadora", "Other / not sure": "reparación" },
  ar: { "Screen": "الشاشة", "Battery": "البطارية", "Charging port": "سوكت الشحن", "Water damage": "مشكلة المياه", "Camera": "الكاميرا", "Computer / laptop": "الكمبيوتر", "Other / not sure": "الصيانة" },
};

const cleanDevice = (s) => String(s ?? "").replace(/https?:\/\/\S+|www\.\S+/gi, " ").replace(/[^A-Za-z0-9 +\-]/g, " ").replace(/\s+/g, " ").trim().slice(0, 28);

export function buildAutoReply(data) {
  const l = data.language || data.lang;
  const lang = ["en", "es", "ar"].includes(l) ? l : "en";
  const device = cleanDevice(data.device);
  const problem = PROBLEMS[lang][data.problem] || PROBLEMS[lang]["Other / not sure"];
  if (lang === "es") {
    return `Mega Wireless: recibimos su solicitud (${problem}${device ? ", " + device : ""}). Venga cuando quiera, 10 AM-8 PM, 4717 B Nolensville Pike. Diagnóstico gratis. Llame al (615) 678-5849. Responda STOP para no recibir mensajes.`;
  }
  if (lang === "ar") {
    return `Mega Wireless: وصلنا طلبك (${problem}${device ? " - " + device : ""}). تعالى في أي وقت من 10 الصبح لـ 8 بالليل، 4717 B Nolensville Pike. الفحص مجاني. كلمنا (615) 678-5849. ابعت STOP لإيقاف الرسائل.`;
  }
  return `Mega Wireless: we got your repair request (${problem}${device ? ", " + device : ""}). Walk in any time 10 AM-8 PM at 4717 B Nolensville Pike. Free diagnostic. Questions? Call (615) 678-5849. Reply STOP to opt out.`;
}

export function phoneDigits(raw) {
  let d = String(raw ?? "").replace(/\D/g, "");
  if (d.length === 11 && d.startsWith("1")) d = d.slice(1);
  return /^[2-9]\d{2}[2-9]\d{6}$/.test(d) ? d : null;
}

export default async (req) => {
  let payload;
  try { ({ payload } = await req.json()); } catch { return new Response("bad body", { status: 400 }); }
  const data = payload?.data || {};
  const form = payload?.form_name || data["form-name"];
  if (form !== "repair-request") return new Response("skip: form");
  if (String(data.consent || "").toLowerCase() !== "yes") return new Response("skip: no consent");
  const digits = phoneDigits(data.phone);
  if (!digits) return new Response("skip: phone");
  if (!process.env.SMSGATE_USERNAME || !process.env.SMSGATE_PASSWORD) return new Response("skip: sms not set up");

  const store = getStore("repair-sms");
  const key = `web-autoreply/${digits}`;
  const last = await store.get(key, { type: "json" });
  if (last && Date.now() - last.at < 12 * 3600 * 1000) return new Response("skip: recent");
  const hourKey = `hour/${Math.floor(Date.now() / 3600000)}`;
  const count = Number((await store.get(hourKey, { type: "json" }))?.n || 0);
  if (count >= Number(process.env.SMS_HOURLY_LIMIT || 40)) return new Response("skip: hourly limit");

  const auth = Buffer.from(`${process.env.SMSGATE_USERNAME}:${process.env.SMSGATE_PASSWORD}`).toString("base64");
  try {
    const gate = await fetch(`${GATE}/messages`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Basic ${auth}` },
      body: JSON.stringify({ textMessage: { text: buildAutoReply(data) }, phoneNumbers: [`+1${digits}`], ttl: 3600 }),
    });
    if (!gate.ok) { console.error("auto-reply: SMS service error", gate.status); return new Response("sms error"); }
  } catch (e) {
    console.error("auto-reply: could not reach SMS service");
    return new Response("sms error");
  }
  await store.setJSON(key, { at: Date.now() });
  await store.setJSON(hourKey, { n: count + 1 });
  return new Response("sent");
};
