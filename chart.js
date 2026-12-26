/* An applicant's own chart. The private key is the part of the address after "#": browsers never send that part
   to a server, so it stays out of logs. Everything typed by people is put on the page as text, never as HTML. */
(function () {
  "use strict";
  var me = document.currentScript, API = me.dataset.endpoint + "/rest/v1/rpc/", KEY = me.dataset.key;
  var $ = function (id) { return document.getElementById(id); };
  var form = $("form"), rows = $("rows"), chart = null, editing = null, busy = false;

  var STATUS = [["not_started", "Not started"], ["submitted", "Submitted"], ["followed_up", "Followed up"], ["meeting", "Meeting"], ["signed", "Signed"], ["passed", "Said no"]];
  var LABEL = { replied: "Replied", no_reply: "No reply" };
  STATUS.forEach(function (s) { LABEL[s[0]] = s[1]; });
  // What each stage of the BoomModed row says
  var US = {
    received: ["Received", "We have your application and will look at your photos and stats next. Nothing to do right now."],
    needs_info: ["We need something", "Reply to our email with:"],
    reviewing: ["Reviewing", "We're looking at your photos and stats. Nothing to do right now."],
    digitals: ["Digitals booked", "We're taking new photos of you. Watch your email for the day and place."],
    signed: ["Signed", "You're with BoomModed now. When we submit you to an agency, it's added below."],
    declined: ["Not a fit right now", "Thank you for applying. Keep going with other agencies."]
  };
  var FOLLOW_UP = 21, APPLY_AGAIN = 90, DAY = 86400000;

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
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function iso(d) { return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
  /** "2026-12-23" is a day on the calendar, so read it in local time. Full timestamps convert normally. */
  function day(s) { var p = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ""); return p ? new Date(+p[1], p[2] - 1, +p[3]) : s ? new Date(s) : null; }
  function nice(d) { return d ? d.toLocaleDateString("en-US", d.getFullYear() === new Date().getFullYear() ? { month: "short", day: "numeric" } : { month: "short", day: "numeric", year: "numeric" }) : ""; }
  function plus(d, n) { return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n); }
  function today() { var d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }

  function next(r) {
    if (r.status === "signed") return "Done";
    if (r.status === "passed") return "Apply again in 6 months with new photos";
    if (r.status === "meeting") return "Get ready for the meeting";
    var sent = day(r.sent);
    if (!sent) return "Send your application";
    if (r.status === "followed_up") return today() < plus(sent, APPLY_AGAIN) ? "Wait for a reply" : "Apply again with new photos";
    var due = plus(sent, FOLLOW_UP);
    return today() < due ? "Wait, then follow up " + nice(due) : "Follow up once";
  }
  /** Only real web or email addresses become links; anything else is shown as typed. */
  function where(text) {
    if (!text) return null;
    var href = /^[^\s@\/]+@[^\s@\/]+\.[^\s@\/]+$/.test(text) ? "mailto:" + text : /^https?:\/\//i.test(text) ? text : /^[a-z0-9-]+(\.[a-z0-9-]+)+(\/\S*)?$/i.test(text) ? "https://" + text : null;
    try { if (href) new URL(href); } catch (e) { href = null; }
    return el("span", { class: "note" }, href ? el("a", { href: href, target: "_blank", rel: "noopener noreferrer" }, text.replace(/^https?:\/\/(www\.)?/i, "")) : text);
  }
  function row(cls, cells) {
    return el("tr", { role: "row", class: cls }, cells.map(function (c, i) {
      return el(i ? "td" : "th", i ? { role: "cell", class: c[0] } : { role: "rowheader", scope: "row", class: c[0] }, c[1]);
    }));
  }
  function pill(status, text) { return el("span", { class: "pill s-" + status }, text || LABEL[status]); }

  function draw() {
    var u = US[chart.status] || US.received, list = [];
    $("title").textContent = chart.name + "'s chart"; document.title = chart.name + "'s chart — BoomModed";
    list.push(row("us", [["c-name", "BoomModed"], ["c-status", el("span", { class: "pill" }, u[0])], ["c-sent", nice(day(chart.applied))],
      ["c-next", [u[1], chart.missing.length ? el("ul", null, chart.missing.map(function (m) { return el("li", null, m); })) : null]], ["c-edit", null]]));
    chart.sent.forEach(function (r) {
      list.push(row("", [["c-name", [r.agency, el("span", { class: "note" }, "Sent by BoomModed")]], ["c-status", pill(r.status)], ["c-sent", nice(day(r.sent))],
        ["c-next", r.status === "submitted" ? "Nothing to do. We'll follow up." : r.status === "replied" ? "They wrote back. We'll be in touch about it." : r.status === "signed" ? "Done" : "Nothing to do. We may try them again later."], ["c-edit", null]]));
    });
    chart.mine.forEach(function (r) {
      var pick = el("select", { class: "status s-" + r.status, "aria-label": "Status for " + r.agency }, STATUS.map(function (s) { return el("option", { value: s[0] }, s[1]); }));
      pick.value = r.status;
      pick.addEventListener("change", function () { quick(r, pick); });
      var n = next(r), edit = el("button", { type: "button", class: "edit" }, ["Edit", el("span", { class: "sr" }, " " + r.agency)]);
      edit.addEventListener("click", function () { open(r); });
      list.push(row("mine", [["c-name", [r.agency, where(r.apply_at), r.notes ? el("span", { class: "note" }, r.notes) : null]], ["c-status", pick], ["c-sent", nice(day(r.sent))],
        ["c-next", n === "Follow up once" ? el("span", { class: "due" }, n) : n], ["c-edit", edit]]));
    });
    rows.replaceChildren.apply(rows, list);
  }

  function say(text, bad) { var s = $("say"); s.textContent = text; s.className = bad ? "say bad" : "say"; }
  function show(ids) { ["loading", "problem", "ready", "chart-box", "form-box", "foot"].forEach(function (id) { $(id).hidden = ids.indexOf(id) < 0; }); }
  function problem(offline) {
    if (offline) { $("problem-title").textContent = "Your chart didn't load"; $("problem-text").textContent = "Check your connection, then try again. Nothing you've added is lost."; }
    $("retry").hidden = !offline; show(["problem"]);
  }
  function load(quiet) {
    var k = token();
    if (!k) { problem(false); return Promise.resolve(); }
    if (!quiet) show(["loading"]);
    return call("applicant_chart", { p_key: k }).then(function (c) {
      if (!c) { problem(false); return; }
      chart = c; draw(); show(["ready", "chart-box", "form-box", "foot"]);
    }).catch(function () { if (chart && quiet) say("Saved, but the chart didn't refresh. Reload the page.", true); else problem(true); });
  }

  function open(r) {
    editing = r; say("");
    var e = form.elements;
    e.agency.value = r ? r.agency : ""; e.apply_at.value = (r && r.apply_at) || ""; e.status.value = r ? r.status : "submitted";
    e.sent.value = r ? r.sent || "" : iso(new Date()); e.notes.value = (r && r.notes) || "";
    $("form-title").textContent = r ? "Edit " + r.agency : "Add an agency";
    form.querySelector("[type=submit]").textContent = r ? "Save changes" : "Add to my chart";
    $("cancel").hidden = $("remove").hidden = !r;
    if (r) { $("form-box").scrollIntoView({ block: "start" }); e.agency.focus({ preventScroll: true }); }
  }
  function lock(on) { busy = on; form.querySelectorAll("button").forEach(function (b) { b.disabled = on; }); rows.querySelectorAll("select,button").forEach(function (b) { b.disabled = on; }); }
  function run(work, done) {
    if (busy) return;
    lock(true); say("Saving...");
    return work().then(function () { return load(true); }).then(function () { say(done); lock(false); return true; }).catch(function (err) {
      lock(false);
      say(/chart is full/.test(err.message) ? "Your chart is full at 100 agencies. Remove one first." : /not found/.test(err.message) ? "That row is gone. Reload the page to see your latest chart." : "That didn't save. Check your connection and try again.", true);
      return false;
    });
  }
  function save(r) {
    return call("applicant_chart_save", { p_key: token(), p_id: r.id || null, p_agency: r.agency, p_apply_at: r.apply_at || null, p_status: r.status, p_sent: r.sent || null, p_notes: r.notes || null });
  }
  function quick(r, pick) {
    var was = r.status, n = Object.assign({}, r, { status: pick.value });
    if (was === "not_started" && n.status === "submitted" && !n.sent) n.sent = iso(new Date());
    var p = run(function () { return save(n); }, r.agency + " is now set to \"" + LABEL[n.status] + "\".");
    if (p) p.then(function (ok) { if (!ok) pick.value = was; else if (editing && editing.id === r.id) open(null); });
  }

  form.addEventListener("submit", function (ev) {
    ev.preventDefault();
    var e = form.elements, r = { id: editing && editing.id, agency: e.agency.value.trim(), apply_at: e.apply_at.value.trim(), status: e.status.value, sent: e.sent.value, notes: e.notes.value.trim() };
    if (!r.agency) { say("Type the agency's name first.", true); e.agency.focus(); return; }
    if (!e.sent.checkValidity()) { say("Check the date.", true); e.sent.focus(); return; }
    var p = run(function () { return save(r); }, editing ? "Saved." : r.agency + " is on your chart.");
    if (p) p.then(function (ok) { if (ok) { var t = $("say").textContent; open(null); say(t); $("say").scrollIntoView({ block: "center" }); } });
  });
  $("cancel").addEventListener("click", function () { open(null); });
  $("remove").addEventListener("click", function () {
    var r = editing; if (!r) return;
    var p = run(function () { return call("applicant_chart_remove", { p_key: token(), p_id: r.id }); }, r.agency + " was removed.");
    if (p) p.then(function (ok) {
      if (!ok) return;
      open(null); say(r.agency + " was removed. ");
      var undo = el("button", { type: "button", class: "edit" }, "Undo");
      undo.addEventListener("click", function () { run(function () { return save(Object.assign({}, r, { id: null })); }, r.agency + " is back on your chart."); });
      $("say").append(undo); $("say").scrollIntoView({ block: "center" });
    });
  });
  $("retry").addEventListener("click", function () { load(); });
  window.addEventListener("hashchange", function () { chart = null; load(); });
  STATUS.forEach(function (s) { form.elements.status.append(el("option", { value: s[0] }, s[1])); });
  open(null); load();
})();
