/* BoomModed site forms -> Supabase (insert-only, same tables and columns as the Baygency app's own site).
   The publishable key is public by design: visitors can only insert whitelisted columns and can read nothing. */
(function () {
  var S = window.SITE || {};
  function v(f, n) { var e = f.elements[n]; if (!e) return ""; return e.type === "checkbox" ? e.checked : String(e.value).trim(); }
  function n(x) { var i = parseInt(x, 10); return isNaN(i) ? null : i; }
  function z(x) { return x === "" ? null : x; }

  var build = {
    site_inquiries: function (f) {
      var sel = f.elements.talent, talentName = sel && sel.value ? sel.options[sel.selectedIndex].text : "";
      var msg = v(f, "message");
      return {
        tenant_id: S.tenant, name: v(f, "name"), company: z(v(f, "company")), email: v(f, "email"), phone: z(v(f, "phone")),
        talent_slug: z(v(f, "talent")), job_type: z(v(f, "job_type")), job_date: z(v(f, "job_date")),
        usage: z(v(f, "usage")), budget: z(v(f, "budget")),
        message: (talentName ? "Talent: " + talentName + "\n\n" : "") + msg
      };
    },
    talent_applications: function (f) {
      var ft = n(v(f, "height_ft")), inch = n(v(f, "height_in")) || 0, m = {};
      ["chest", "waist", "hips", "inseam", "shoe"].forEach(function (k) { var x = v(f, k); if (x) m[k] = x; });
      return {
        tenant_id: S.tenant, name: v(f, "name"), email: v(f, "email"),
        ig_handle: z(String(v(f, "ig")).replace(/^@/, "")), age: n(v(f, "age")),
        height_in: ft === null ? null : ft * 12 + inch, city: z(v(f, "city")), measurements: m,
        photo_links: String(v(f, "photos")).split(/\s+/).filter(function (u) { return /^https?:\/\//.test(u); }).slice(0, 12),
        message: z(v(f, "message")), guardian_confirmed: false, consent: !!v(f, "consent")
      };
    }
  };

  // "Request his digitals" style links pre-pick the talent in the booking form
  var picks = document.querySelectorAll("a[data-talent]");
  for (var j = 0; j < picks.length; j++) picks[j].addEventListener("click", function () {
    var sel = document.querySelector("#book-form select[name=talent]");
    if (sel) sel.value = this.getAttribute("data-talent");
  });

  var forms = document.querySelectorAll("form[data-table]");
  for (var i = 0; i < forms.length; i++) (function (f) {
    f.addEventListener("submit", function (e) {
      e.preventDefault();
      var out = f.querySelector("[data-status]"), b = f.querySelector("button[type=submit]");
      if (v(f, "website")) return; // honeypot: bots fill hidden fields
      var table = f.getAttribute("data-table"), body = build[table](f);
      if (table === "talent_applications" && body.photo_links.length < 1) {
        out.textContent = "Please add at least one photo link that starts with https://";
        return;
      }
      b.disabled = true; out.textContent = "Sending...";
      fetch(S.endpoint + "/rest/v1/" + table, {
        method: "POST",
        headers: { "apikey": S.key, "Content-Type": "application/json", "Prefer": "return=minimal" },
        body: JSON.stringify(body)
      })
        .then(function (r) { if (!r.ok) throw new Error(String(r.status)); f.reset(); out.textContent = f.getAttribute("data-ok"); })
        .catch(function () { out.textContent = "Something went wrong. Please email us at " + S.email + "."; })
        .then(function () { b.disabled = false; });
    });
  })(forms[i]);
})();
