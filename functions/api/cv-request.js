// POST /api/cv-request {name,email,lang,website(honeypot)} -> {ok, confirm?}
// Auto mode (CV_KV + CV_TOKEN_SECRET + RESEND_API_KEY): checks the address (MX, disposable list), mails a signed
// confirmation link via Resend; /cv (functions/cv.js) sends the CV after the visitor presses the button there.
// Without those settings: old flow, the owner gets a notification and sends the CV by hand.
// Owner mail goes via Cloudflare Email Service: the `EMAIL` send_email binding if present,
// else the Email Sending REST API (CF_ACCOUNT_ID + CF_EMAIL_TOKEN secrets). Neither -> fail closed.
// DEV_LOG_EMAIL=1 (local only) logs instead of sending.
// OWNER_EMAIL is a Pages env var, so the address is not in this public repo
import DISPOSABLE from "./_disposable.js";

export const FROM = "cv@lazarkrstic.com", TTL = 86400; // confirmation link and per-address cooldown: 24h
const SITE = "https://lazarkrstic.com";
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

export async function send(env, m) {
  if (env.EMAIL) return env.EMAIL.send({ to: m.to, from: { email: FROM, name: m.fromName }, replyTo: m.replyTo, subject: m.subject, text: m.text });
  if (env.CF_ACCOUNT_ID && env.CF_EMAIL_TOKEN) {
    const r = await fetch(`https://api.cloudflare.com/client/v4/accounts/${env.CF_ACCOUNT_ID}/email/sending/send`, {
      method: "POST", headers: { Authorization: `Bearer ${env.CF_EMAIL_TOKEN}`, "Content-Type": "application/json" },
      body: JSON.stringify({ to: m.to, from: { address: FROM, name: m.fromName }, reply_to: m.replyTo, subject: m.subject, text: m.text }),
    });
    if (!r.ok) throw new Error("email api " + r.status);
    return;
  }
  if (env.DEV_LOG_EMAIL === "1") return console.log("[DEV_LOG_EMAIL]", JSON.stringify(m));
  throw new Error("no email transport configured");
}

// Resend: mails to any visitor address, with attachments (Cloudflare Free sends only to verified addresses)
export async function sendResend(env, m) {
  if (!env.RESEND_API_KEY && env.DEV_LOG_EMAIL === "1")
    return console.log("[DEV_LOG_EMAIL resend]", JSON.stringify({ ...m, attachments: (m.attachments || []).map((a) => a.filename + " " + a.content.length) }));
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST", headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: `Lazar Krstić <${FROM}>`, to: [m.to], reply_to: FROM, subject: m.subject, text: m.text, attachments: m.attachments }),
  });
  if (!r.ok) throw new Error("resend " + r.status);
}

export const b64 = (bytes) => { let s = ""; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return btoa(s); };
const b64url = (bytes) => b64(bytes).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64url = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const enc = (s) => new TextEncoder().encode(s);
const key = (env) => crypto.subtle.importKey("raw", enc(env.CV_TOKEN_SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
export const sign = async (env, s) => b64url(new Uint8Array(await crypto.subtle.sign("HMAC", await key(env), enc(s))));

// stateless token: base64url(JSON {n,e,l,x}) + "." + HMAC; null if forged, malformed or expired
export const makeToken = async (env, o) => { const p = b64url(enc(JSON.stringify(o))); return p + "." + await sign(env, p); };
export async function readToken(env, t) {
  const [p, s, extra] = String(t || "").split(".");
  if (!p || !s || extra !== undefined) return null;
  try {
    if (!await crypto.subtle.verify("HMAC", await key(env), unb64url(s), enc(p))) return null;
    const o = JSON.parse(new TextDecoder().decode(unb64url(p)));
    return o && typeof o.e === "string" && o.x > Date.now() ? o : null;
  } catch { return null; }
}

const disposable = (d) => d.split(".").some((_, i, a) => DISPOSABLE.has(a.slice(i).join(".")));
// -> "ok", "email" (domain takes no mail) or "dns" (lookup failed, e.g. SERVFAIL); both errors reject: no mail to unchecked domains
async function mailCheck(domain) {
  const q = async (type) => {
    const r = await (await fetch(`https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(domain)}&type=${type}`, { headers: { accept: "application/dns-json" } })).json();
    if (r.Status !== 0 && r.Status !== 3) throw new Error("dns status " + r.Status);
    return r;
  };
  try {
    const mx = await q("MX");
    if (mx.Status === 3) return "email"; // domain does not exist
    const ans = (mx.Answer || []).filter((a) => a.type === 15);
    if (ans.length) return ans.length === 1 && /^\d+\s+\.$/.test(ans[0].data) ? "email" : "ok"; // null MX (RFC 7505) = accepts no mail
    return ((await q("A")).Answer || []).some((a) => a.type === 1) ? "ok" : "email"; // no MX: the A record is the implicit mail host
  } catch { return "dns"; }
}

// confirmation mail does not repeat the visitor's name: the address is not verified yet, so no free text goes to it
const CONFIRM = {
  en: (link) => ({ subject: "Confirm your email - CV Lazar Krstić",
    text: `Hello,\n\nYou asked for my CV on lazarkrstic.com. To confirm this address and receive the CV, open the link below and press the button:\n\n${link}\n\nThe link is valid for 24 hours. If you did not ask for this, just ignore this email.\n\nLazar Krstić\nlazarkrstic.com\n` }),
  sr: (link) => ({ subject: "Potvrda mejl adrese - CV Lazar Krstić",
    text: `Poštovani/Poštovana,\n\nNa sajtu lazarkrstic.com zatražili ste moj CV. Da potvrdite adresu i dobijete CV, otvorite link ispod i kliknite na dugme:\n\n${link}\n\nLink važi 24 sata. Ako niste Vi poslali zahtev, samo zanemarite ovaj mejl.\n\nLazar Krstić\nlazarkrstic.com\n` }),
};

export async function onRequestPost({ request, env }) {
  const OWNER = env.OWNER_EMAIL;
  if (!OWNER) return json({ ok: false }, 502); // fail closed when not configured
  const origin = request.headers.get("Origin");
  const u = new URL(request.url);
  // same-origin only; the Origin must match the host being served (so localhost works for local tests)
  if (origin !== u.origin || (origin !== SITE && !/^(localhost|127\.0\.0\.1)$/.test(u.hostname))) return json({ ok: false }, 403);
  if (!/^application\/json\b/i.test(request.headers.get("Content-Type") || "")) return json({ ok: false }, 415);

  let b;
  try { b = await request.json(); } catch { return json({ ok: false }, 400); }
  if (!b || typeof b !== "object") return json({ ok: false }, 400);
  if (b.website) return json({ ok: true }); // honeypot: pretend success

  const name = typeof b.name === "string" ? b.name.trim() : "";
  const email = typeof b.email === "string" ? b.email.trim() : "";
  if (!name || name.length > 100 || /[\r\n\u2028\u2029]/.test(name)) return json({ ok: false, error: "name" }, 400);
  if (!email || email.length > 254 || !/^[^\s@<>(),;:"\\]+@[^\s@<>(),;:"\\]+\.[^\s@<>(),;:"\\]{2,}$/.test(email)) return json({ ok: false, error: "email" }, 400);

  // Turnstile: required in production; skipped only for local DEV_LOG_EMAIL tests
  if (env.TURNSTILE_SECRET) {
    const fd = new FormData();
    fd.append("secret", env.TURNSTILE_SECRET);
    fd.append("response", typeof b["cf-turnstile-response"] === "string" ? b["cf-turnstile-response"] : "");
    const ip = request.headers.get("CF-Connecting-IP"); if (ip) fd.append("remoteip", ip);
    let ok = false;
    try { ok = (await (await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body: fd })).json()).success === true; } catch {}
    if (!ok) return json({ ok: false, error: "captcha" }, 403);
  } else if (env.DEV_LOG_EMAIL !== "1") return json({ ok: false }, 403); // fail closed if the secret is missing

  if (env.CV_KV && env.CV_TOKEN_SECRET && (env.RESEND_API_KEY || env.DEV_LOG_EMAIL === "1")) {
    const domain = email.split("@").pop().toLowerCase();
    if (disposable(domain)) return json({ ok: false, error: "email" }, 400);
    const mc = await mailCheck(domain);
    if (mc !== "ok") return json({ ok: false, error: mc }, 400);
    const k = "c:" + await sign(env, email.toLowerCase()); // keyed hash: the plain address is never stored
    if (await env.CV_KV.get(k)) return json({ ok: true, confirm: true }); // one confirmation mail per address per 24h
    const lang = b.lang === "sr" ? "sr" : "en";
    const t = await makeToken(env, { n: name, e: email, l: lang, x: Date.now() + TTL * 1000 });
    try {
      await sendResend(env, { to: email, ...CONFIRM[lang](`${u.origin}/cv?t=${t}`) });
    } catch (e) {
      console.error("cv-request confirmation mail failed:", e && e.message);
      return json({ ok: false }, 502);
    }
    await env.CV_KV.put(k, "1", { expirationTtl: TTL });
    return json({ ok: true, confirm: true });
  }

  try {
    await send(env, { to: OWNER, fromName: "lazarkrstic.com", replyTo: email, subject: "CV request", text: `CV request from the website.\n\nName: ${name}\nEmail: ${email}\n` });
  } catch (e) {
    console.error("cv-request owner mail failed:", e && e.message);
    return json({ ok: false }, 502);
  }
  // visitor confirmation is best effort: the owner already has the request
  try {
    await send(env, { to: email, fromName: "Lazar Krstić", replyTo: OWNER, subject: "Your CV request / Zahtev za CV",
      text: "Hello,\n\nYour CV request was received. I will send the CV by email soon.\n\nZdravo,\n\nTvoj zahtev za CV je primljen. Uskoro ću ti poslati CV.\n\nLazar Krstić\nlazarkrstic.com\n" });
  } catch (e) {
    console.error("cv-request confirmation failed:", e && e.message);
  }
  return json({ ok: true });
}

export const onRequest = () => json({ ok: false }, 405); // any non-POST method
