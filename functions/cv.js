// GET /cv?t=TOKEN -> page with one button; POST /cv (t) -> sends the CV PDF (KV keys "cv-en.pdf" / "cv-sr.pdf", SR falls back to EN) via Resend, then notifies the owner.
// The send needs the button press, because mail scanners open links on their own.
import { send, sendResend, readToken, b64, TTL } from "./api/cv-request.js";

const L = {
  en: { title: "Your CV request", ask: (e) => `Press the button to receive my CV at <b>${e}</b>.`, btn: "Send me the CV",
    done: (e) => `The CV was sent to <b>${e}</b>. Check your inbox, and the spam folder too.`,
    again: "The CV was already sent to this address. Check your inbox.",
    err: "Something went wrong. Please try again in a few minutes, or email me directly.",
    mail: (n) => ({ subject: "CV - Lazar Krstić", text: `Hello ${n},\n\nThank you for your interest. My CV is attached.\n\nI am looking for an internship or a junior role, remote, hybrid or on-site. You can find my projects at https://lazarkrstic.com.\n\nIf you have any questions, or would like to arrange a call, just reply to this email.\n\nBest regards,\nLazar Krstić\n` }) },
  sr: { title: "Zahtev za CV", ask: (e) => `Klikni na dugme da dobiješ moj CV na adresu <b>${e}</b>.`, btn: "Pošalji mi CV",
    done: (e) => `CV je poslat na <b>${e}</b>. Proveri inbox, a i folder za spam.`,
    again: "CV je već poslat na ovu adresu. Proveri inbox.",
    err: "Nešto je pošlo naopako. Pokušaj ponovo za nekoliko minuta ili mi piši direktno na mejl.",
    mail: (n) => ({ subject: "CV - Lazar Krstić", text: `Poštovani/Poštovana ${n},\n\nHvala na interesovanju. U prilogu Vam šaljem svoj CV.\n\nTražim praksu ili juniorsku poziciju, na daljinu, hibridno ili u kancelariji. Moje projekte možete pogledati na https://lazarkrstic.com.\n\nAko imate pitanja ili želite da dogovorimo razgovor, slobodno odgovorite na ovaj mejl.\n\nSrdačan pozdrav,\nLazar Krstić\n` }) },
};
const BAD = `<p lang="en">This link is invalid or has expired. <a href="/#contact">Request the CV again</a>.</p><p lang="sr-Latn">Link nije ispravan ili je istekao. <a href="/?lang=sr#contact">Zatraži CV ponovo</a>.</p>`;
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");

const page = (lang, body, status = 200) => new Response(`<!doctype html>
<html lang="${lang === "sr" ? "sr-Latn" : "en"}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${L[lang] ? L[lang].title : "CV"} | Lazar Krstić</title>
<meta name="robots" content="noindex">
<meta name="referrer" content="same-origin">
<link rel="icon" href="/favicon.ico" sizes="32x32">
<style>
:root{--bg:#ecedf4;--ink:#1a1d2d;--accent:#2b3a67}
body{margin:0;background:var(--bg);color:var(--ink);font:1rem/1.6 Arial,"Helvetica Neue",Helvetica,sans-serif}
main{max-width:640px;margin:0 auto;padding:96px 24px}
h1{font-size:2rem;margin:0 0 16px}
a{color:var(--accent)}
button{font:inherit;font-weight:700;background:var(--accent);color:#fff;border:0;border-radius:8px;padding:12px 20px;cursor:pointer}
button:disabled{opacity:.6;cursor:default}
</style>
</head>
<body>
<main id="main">
<h1>Lazar Krstić</h1>
${body}
</main>
</body>
</html>`, { status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Frame-Options": "DENY", "X-Content-Type-Options": "nosniff" } });

const ready = (env) => env.CV_KV && env.CV_TOKEN_SECRET && (env.RESEND_API_KEY || env.DEV_LOG_EMAIL === "1");

export async function onRequestGet({ request, env }) {
  const t = new URL(request.url).searchParams.get("t");
  const o = ready(env) && await readToken(env, t);
  if (!o) return page("en", BAD, 400);
  const s = L[o.l] || L.en;
  return page(o.l, `<p>${s.ask(esc(o.e))}</p>
<form method="post" action="/cv" onsubmit="this.querySelector('button').disabled=true">
<input type="hidden" name="t" value="${esc(t)}">
<button type="submit">${s.btn}</button>
</form>`);
}

export async function onRequestPost({ request, env }) {
  const u = new URL(request.url);
  if (request.headers.get("Origin") !== u.origin) return page("en", BAD, 403);
  let t = "";
  try { t = (await request.formData()).get("t"); } catch {}
  const o = ready(env) && await readToken(env, t);
  if (!o) return page("en", BAD, 400);
  const s = L[o.l] || L.en, lang = L[o.l] ? o.l : "en";
  const used = "u:" + t.split(".")[1]; // one CV per token
  if (await env.CV_KV.get(used)) return page(lang, `<p>${s.again}</p>`);
  try {
    let l = lang, pdf = await env.CV_KV.get(`cv-${l}.pdf`, "arrayBuffer");
    if (!pdf) { l = "en"; pdf = await env.CV_KV.get("cv-en.pdf", "arrayBuffer"); } // fallback when the SR file is missing
    if (!pdf) throw new Error("cv-en.pdf missing in KV");
    await sendResend(env, { to: o.e, ...s.mail(o.n), attachments: [{ filename: `Lazar-Krstic-CV-${l.toUpperCase()}.pdf`, content: b64(new Uint8Array(pdf)) }] });
  } catch (e) {
    console.error("cv send failed:", e && e.message);
    return page(lang, `<p>${s.err}</p>`, 502);
  }
  await env.CV_KV.put(used, "1", { expirationTtl: TTL });
  try { // owner notification is best effort: the visitor already has the CV
    if (env.OWNER_EMAIL) await send(env, { to: env.OWNER_EMAIL, fromName: "lazarkrstic.com", replyTo: o.e, subject: "CV sent",
      text: `The CV was sent automatically after the address was confirmed.\n\nName: ${o.n}\nEmail: ${o.e}\nLanguage: ${lang}\n` });
  } catch (e) { console.error("cv owner mail failed:", e && e.message); }
  return page(lang, `<p>${s.done(esc(o.e))}</p><p><a href="${lang === "sr" ? "/?lang=sr" : "/"}">lazarkrstic.com</a></p>`);
}
