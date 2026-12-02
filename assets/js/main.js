// Interactions: in-place language and theme switch, scroll reveal, scrollspy, cursor.
// Initial lang/theme are set by the inline script in <head>. The page works without this file.
(function () {
  var d = document.documentElement, S = window.SITE, st = null;
  try { st = localStorage; } catch (e) {}
  function save(k, v) { try { st.setItem(k, v); } catch (e) {} }
  function $(s) { return Array.prototype.slice.call(document.querySelectorAll(s)); }
  var lang = S && d.getAttribute("data-lang") === "sr" ? "sr" : "en"; // no content.js: stay EN so lang attr matches the text
  d.classList.add("nt");
  var theme = d.getAttribute("data-theme") === "dark" ? "dark" : "light";

  function t(k) { var c = S && S[lang]; return c && c[k] != null ? c[k] : S && S.en[k]; }
  function meta(sel, v, a) { var m = document.querySelector(sel); if (m && v != null) m.setAttribute(a || "content", v); }

  function applyLang() {
    d.lang = lang === "sr" ? "sr-Latn" : "en";
    d.setAttribute("data-lang", lang);
    if (S) {
      $("[data-i18n]").forEach(function (e) { e.textContent = t(e.getAttribute("data-i18n")); });
      $("[data-i18n-aria]").forEach(function (e) { e.setAttribute("aria-label", t(e.getAttribute("data-i18n-aria"))); });
      $("[data-i18n-alt]").forEach(function (e) { e.alt = t(e.getAttribute("data-i18n-alt")); });
      document.title = t("meta.title");
      meta('meta[name="description"]', t("meta.desc"));
      meta('meta[property="og:title"]', t("meta.ogt"));
      meta('meta[name="twitter:title"]', t("meta.ogt"));
      meta('meta[property="og:description"]', t("meta.ogd"));
      meta('meta[name="twitter:description"]', t("meta.ogd"));
      meta('meta[property="og:image:alt"]', t("meta.alt"));
      meta('meta[name="twitter:image:alt"]', t("meta.alt"));
      meta('meta[property="og:locale"]', lang === "sr" ? "sr_RS" : "en_US");
      meta('meta[property="og:locale:alternate"]', lang === "sr" ? "en_US" : "sr_RS");
    }
    $(".lang").forEach(function (e) { e.setAttribute("data-v", lang); });
    $("[data-set-lang]").forEach(function (e) {
      var on = e.getAttribute("data-set-lang") === lang;
      if (e.tagName === "BUTTON") e.setAttribute("aria-pressed", on); else if (on) e.setAttribute("aria-current", "true"); else e.removeAttribute("aria-current");
    });
  }

  function setLang(l) {
    if (l === lang) return;
    lang = l; save("lang", l);
    try { history.replaceState(null, "", (l === "sr" ? "?lang=sr" : location.pathname) + location.hash); } catch (e) {}
    d.classList.add("fo");
    setTimeout(function () { applyLang(); d.classList.remove("fo"); }, 150);
  }

  function applyTheme() {
    d.setAttribute("data-theme", theme);
    $(".themep").forEach(function (e) { e.setAttribute("data-v", theme); });
    $("[data-set-theme]").forEach(function (e) { e.setAttribute("aria-pressed", e.getAttribute("data-set-theme") === theme); });
    $('meta[name="theme-color"]').forEach(function (m) { m.setAttribute("content", theme === "dark" ? "#1a1d2d" : "#ecedf4"); });
  }

  function setTheme(v) {
    if (v === theme) return;
    theme = v; save("theme", v);
    d.classList.add("tt");
    applyTheme();
    setTimeout(function () { d.classList.remove("tt"); }, 850);
  }

  document.addEventListener("click", function (ev) {
    var l = ev.target.closest && ev.target.closest("[data-set-lang]");
    if (l) { ev.preventDefault(); setLang(l.getAttribute("data-set-lang")); return; }
    var h = ev.target.closest && ev.target.closest("[data-set-theme]");
    if (h) setTheme(h.getAttribute("data-set-theme"));
  });

  applyLang(); applyTheme();
  d.classList.remove("pending");
  requestAnimationFrame(function () { requestAnimationFrame(function () { d.classList.remove("nt"); }); });

  // scroll reveal: once per element; classes are removed afterwards so hover styles take over
  var rv = $(".rv");
  if (!("IntersectionObserver" in window)) {
    rv.forEach(function (e) { e.classList.remove("rv"); });
  } else {
    var io = new IntersectionObserver(function (es) {
      var n = 0;
      es.forEach(function (e) {
        if (!e.isIntersecting) return;
        var el = e.target, dl = Math.min(n++, 5) * 90;
        io.unobserve(el);
        el.style.setProperty("--d", dl + "ms");
        el.classList.add("in");
        setTimeout(function () { el.classList.remove("rv", "in"); el.style.removeProperty("--d"); }, 1000 + dl);
      });
    }, { threshold: 0.12, rootMargin: "0px 0px -6% 0px" });
    rv.forEach(function (e) { io.observe(e); });
  }

  // scrollspy
  if ("IntersectionObserver" in window) {
    var links = $('.bar nav a[href^="#"]');
    var so = new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        if (!e.isIntersecting) return;
        links.forEach(function (a) {
          if (a.hash === "#" + e.target.id) a.setAttribute("aria-current", "location"); else a.removeAttribute("aria-current");
        });
      });
    }, { rootMargin: "-45% 0px -50% 0px" });
    $("main section[id]").forEach(function (s) { so.observe(s); });
  }

  // cursor: ring (eased) + dot, fine pointers only
  if (matchMedia("(hover: hover) and (pointer: fine)").matches) {
    var ring = document.createElement("div"), dot = document.createElement("div");
    ring.className = "cur-ring"; dot.className = "cur-dot";
    ring.setAttribute("aria-hidden", "true"); dot.setAttribute("aria-hidden", "true");
    document.body.append(ring, dot);
    var x = 0, y = 0, rx = 0, ry = 0, raf = 0;
    var pos = function (el, a, b) { el.style.translate = a + "px " + b + "px"; };
    var loop = function () {
      rx += (x - rx) * 0.18; ry += (y - ry) * 0.18;
      pos(ring, rx, ry);
      raf = requestAnimationFrame(loop);
    };
    var show = function () { if (!raf) loop(); d.classList.add("cur-on"); };
    var hide = function () { d.classList.remove("cur-on"); cancelAnimationFrame(raf); raf = 0; };
    document.addEventListener("mousemove", function (e) {
      x = e.clientX; y = e.clientY; pos(dot, x, y);
      if (!raf) { rx = x; ry = y; }
      show();
    });
    // un-grow after a short delay so 2px nav gaps and links sliding under the pointer do not flicker the ring
    var ht = 0;
    document.addEventListener("mouseover", function (e) {
      clearTimeout(ht);
      if (e.target.closest && e.target.closest("a,button")) ring.classList.add("h");
      else ht = setTimeout(function () { ring.classList.remove("h"); }, 120);
    });
    document.documentElement.addEventListener("mouseleave", hide);
    // card glow: --mx/--my in card coordinates, one update per frame
    var cards = document.querySelector(".cards"), gc = null, gx = 0, gy = 0, gf = 0;
    if (cards) cards.addEventListener("pointermove", function (e) {
      var c = e.target.closest(".card");
      if (!c || e.pointerType !== "mouse") return;
      gc = c; gx = e.clientX; gy = e.clientY;
      if (gf) return;
      gf = requestAnimationFrame(function () {
        gf = 0;
        var b = gc.getBoundingClientRect();
        gc.style.setProperty("--mx", gx - b.left + "px");
        gc.style.setProperty("--my", gy - b.top + "px");
      });
    });
  }

  // CV request modal: progressive enhancement over the mailto link
  var dlg = document.getElementById("cv"), cvBtn = document.querySelector("[data-cv]");
  if (dlg && dlg.showModal && cvBtn) {
    var form = dlg.querySelector("form"), msg = document.getElementById("cv-m"), go = form.querySelector("[type=submit]");
    var nm = form.elements.name, em = form.elements.email;
    var say = function (k, bad) { msg.className = "msg" + (bad ? " err" : ""); msg.setAttribute("data-i18n", k); msg.textContent = t(k); };
    cvBtn.addEventListener("click", function (ev) { ev.preventDefault(); msg.className = "msg"; msg.textContent = ""; msg.removeAttribute("data-i18n"); dlg.showModal();
      // Turnstile loads only when the form is opened, so normal page views make no third-party request
      var tw = dlg.querySelector(".cf-turnstile");
      if (window.turnstile && tw.getAttribute("data-theme") !== theme) { // theme changed since the widget rendered
        try { turnstile.remove(tw); } catch (e) {}
        tw.innerHTML = ""; tw.setAttribute("data-theme", theme);
        try { turnstile.render(tw, { sitekey: tw.getAttribute("data-sitekey"), theme: theme, size: "flexible" }); } catch (e) {}
      }
      if (!window.turnstile && !document.getElementById("ts")) { tw.setAttribute("data-theme", theme); var ts = document.createElement("script"); ts.id = "ts"; ts.async = true; ts.src = "https://challenges.cloudflare.com/turnstile/v0/api.js"; document.head.appendChild(ts); }
    });
    dlg.querySelector("[data-cv-close]").addEventListener("click", function () { dlg.close(); });
    // backdrop only: clicks on the dialog's own padding also target dlg, so check the box
    dlg.addEventListener("click", function (ev) {
      if (ev.target !== dlg) return;
      var b = dlg.getBoundingClientRect();
      if (ev.clientX < b.left || ev.clientX > b.right || ev.clientY < b.top || ev.clientY > b.bottom) dlg.close();
    });
    dlg.addEventListener("close", function () { cvBtn.focus(); });
    form.addEventListener("submit", function (ev) {
      ev.preventDefault();
      var n = nm.value.trim(), m = em.value.trim();
      nm.removeAttribute("aria-invalid"); em.removeAttribute("aria-invalid");
      if (!n || n.length > 100 || /[\r\n]/.test(n)) { nm.setAttribute("aria-invalid", "true"); say("cv.e.name", 1); nm.focus(); return; }
      if (!m || m.length > 254 || !em.checkValidity()) { em.setAttribute("aria-invalid", "true"); say("cv.e.email", 1); em.focus(); return; }
      var tok = (form.elements["cf-turnstile-response"] || {}).value || "";
      if (window.turnstile && !tok) { say("cv.e.captcha", 1); return; }
      go.disabled = true; say("cv.sending");
      fetch("/api/cv-request", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: n, email: m, website: form.elements.website.value, "cf-turnstile-response": tok }) })
        .then(function (r) { if (r.ok) return true;
          return r.json().catch(function () { return {}; }).then(function (j) { say(j.error === "captcha" ? "cv.e.captcha" : "cv.err", 1); }); })
        .catch(function () { say("cv.err", 1); })
        .then(function (ok) {
          if (window.turnstile) try { turnstile.reset(); } catch (e) {}
          if (!ok) { go.disabled = false; return; }
          // success: show the thank-you, then close; the button stays disabled so it cannot be sent twice
          say("cv.ok");
          setTimeout(function () { form.reset(); go.disabled = false; if (dlg.open) dlg.close(); }, 2500);
        });
    });
  }
})();
