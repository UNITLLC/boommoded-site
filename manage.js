/* Where BoomModed sets an applicant's status. Opened from the "New application" email or the Friday digest; the key after "#"
   is only in those emails. Nothing changes until Save is tapped, so opening or previewing the link is safe. */
(function () {
  "use strict";
  var me = document.currentScript, API = me.dataset.endpoint + "/rest/v1/rpc/", KEY = me.dataset.key;
  var $ = function (id) { return document.getElementById(id); };
  var form = $("form"), app = null;
  var STATUS = [
    ["reviewing", "Reviewing", "Their chart says you're looking at their photos and stats."],
    ["needs_info", "Need something", "Their chart lists what you need. Email them too, so they know to look."],
    ["digitals", "Digitals booked", "Their chart says you're taking new photos of them and to watch their email for the day and place, so send those."],
    ["signed", "Signed", "Their chart says Signed, and they're added to your roster so you can submit them to agencies. Agencies you send them to show on their chart."],
    ["declined", "Not a fit", "Their chart says it's not a fit right now and thanks them for applying."]
  ];
  var LABEL = { received: "Received" };
  var ROW = { not_started: "not started", submitted: "submitted", followed_up: "followed up", meeting: "meeting", signed: "signed", passed: "said no" };

  function token() { var k = location.hash.slice(1).trim(); return /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(k) ? k : null; }
  function call(fn, args) {
    return fetch(API + fn, { method: "POST", headers: { apikey: KEY, "Content-Type": "application/json" }, body: JSON.stringify(args), cache: "no-store" })
      .then(function (r) { return r.text().then(function (t) { var b = t ? JSON.parse(t) : null; if (!r.ok) throw new Error((b && b.message) || String(r.status)); return b; }); });
  }
  function el(tag, attrs, kids) {
    var e = document.createElement(tag);
    for (var k in attrs || {}) if (attrs[k] != null) e.setAttribute(k, attrs[k]);
    (Array.isArray(kids) ? kids : kids == null ? [] : [kids]).forEach(function (c) { if (c != null) e.append(c); });
    return e;
  }
  function nice(s) { return s ? new Date(s).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : ""; }
  function first() { return app.name.trim().split(/\s+/)[0]; }
  function say(text, bad) { var s = $("say"); s.textContent = text; s.className = bad ? "say bad" : "say"; }
  function show(ids) { ["loading", "problem", "head", "card", "foot"].forEach(function (id) { $(id).hidden = ids.indexOf(id) < 0; }); }
  function picked() { var p = form.querySelector("[name=status]:checked"); return p && p.value; }

  function fact(name, value, wide) { return value == null || value === "" ? null : el("div", wide ? { class: "wide" } : null, [el("dt", null, name), el("dd", null, value)]); }
  function draw() {
    $("title").textContent = app.name; document.title = app.name + " — BoomModed";
    $("sub").textContent = "Applied " + nice(app.applied) + ". Their chart says: " + LABEL[app.status] + "." + (app.on_roster && app.status === "signed" ? " They're on your roster." : "");
    var m = ["chest", "waist", "hips", "inseam", "shoe"].filter(function (k) { return app.measurements && app.measurements[k]; }).map(function (k) { return k + " " + app.measurements[k]; }).join(", ");
    var photos = (app.photos || []).filter(function (u) { return /^https?:\/\//i.test(u); }).map(function (u, i) { return el("div", null, el("a", { href: u, target: "_blank", rel: "noopener noreferrer" }, u)); });
    var others = (app.applying_to || []).map(function (r) { return r.agency + " (" + (ROW[r.status] || r.status) + ")"; }).join(", ");
    $("facts").replaceChildren.apply($("facts"), [
      fact("Age", app.age), fact("Height", app.height_in ? Math.floor(app.height_in / 12) + "'" + (app.height_in % 12) + '"' : null), fact("City", app.city),
      fact("Instagram", app.ig ? "@" + app.ig : null), fact("Email", app.email, true), fact("Measurements", m, true),
      photos.length ? fact("Photos", el("span", null, photos), true) : null, fact("Message", app.message, true), fact("Also applying to", others, true)
    ].filter(Boolean));
    form.querySelectorAll("[name=status]").forEach(function (i) { i.checked = i.value === app.status; });
    form.elements.missing.value = (app.missing || []).join("\n");
    $("mail").textContent = "Email " + first();
    $("mail").href = "mailto:" + encodeURIComponent(app.email).replace(/%40/g, "@") + "?subject=" + encodeURIComponent("Your application to BoomModed") +
      "&body=" + encodeURIComponent("Hi " + first() + ",\n\n\n\nYour chart: " + location.origin + "/chart#" + app.chart_key);
    choose();
  }
  function choose() {
    var p = picked(), s = STATUS.filter(function (x) { return x[0] === p; })[0];
    $("need").hidden = p !== "needs_info"; $("hint").textContent = s ? s[2] : "Pick one. Nothing changes until you save.";
  }
  function load() {
    var k = token(); say("");
    if (!k) { show(["problem"]); return; }
    show(["loading"]);
    call("application_review", { p_key: k }).then(function (a) {
      if (!a) { show(["problem"]); return; }
      app = a; draw(); show(["head", "card", "foot"]);
    }).catch(function () {
      $("problem-title").textContent = "This didn't load"; $("problem-text").textContent = "Check your connection, then try again."; $("retry").hidden = false; show(["problem"]);
    });
  }

  STATUS.forEach(function (s) { LABEL[s[0]] = s[0] === "needs_info" ? "We need something" : s[0] === "declined" ? "Not a fit right now" : s[1]; $("picks").append(el("label", null, [el("input", { type: "radio", name: "status", value: s[0] }), s[1]])); });
  form.addEventListener("change", choose);
  form.addEventListener("submit", function (ev) {
    ev.preventDefault();
    var p = picked(), b = form.querySelector("[type=submit]"), need = form.elements.missing.value.split("\n").map(function (x) { return x.trim(); }).filter(Boolean);
    if (!p) { say("Pick a status first.", true); return; }
    if (p === "needs_info" && !need.length) { say("Write what you need, so they know what to send.", true); form.elements.missing.focus(); return; }
    b.disabled = true; say("Saving...");
    call("application_set_status", { p_key: token(), p_status: p, p_missing: p === "needs_info" ? need : null }).then(function (a) {
      if (!a) throw new Error("gone");
      app = a; draw(); say("Saved. " + first() + "'s chart now says " + LABEL[app.status] + ". They don't get an email about it, so tap Email " + first() + " if you want to tell them. Their chart link is already in the draft.");
    }).catch(function (e) { say(/up to 8/.test(e.message) ? "Keep it to 8 lines, under 200 characters each." : "That didn't save. Check your connection and try again.", true); })
      .then(function () { b.disabled = false; $("say").scrollIntoView({ block: "center" }); });
  });
  $("retry").addEventListener("click", load);
  window.addEventListener("hashchange", load);
  load();
})();
