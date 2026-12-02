// POST /api/cv-request {name,email,website(honeypot)} -> {ok}
// Mail goes out via Cloudflare Email Service: the `EMAIL` send_email binding if present,
// else the Email Sending REST API (CF_ACCOUNT_ID + CF_EMAIL_TOKEN secrets). Neither -> fail closed.
// DEV_LOG_EMAIL=1 (local only) logs instead of sending.
// OWNER_EMAIL is a Pages env var, so the address is not in this public repo
const FROM = "cv@lazarkrstic.com", SITE = "https://lazarkrstic.com";
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

async function send(env, m) {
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
