// One screen of One App, seen by different people. The page asks the real
// policy engine (engine.js) what each may open; the rules on the right are
// turned into engine rules, so changing one changes the screen.
{
  const E = window.PolicyAccess, D = window.ACCESS_DEMO, KEY = "policy-access-1", Q = "access.rights", FROM = "2026-01-01";
  const $ = (s, el = document) => el.querySelector(s);
  const esc = (x) => String(x ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const icon = (n) => `<span class="ms" aria-hidden="true">${n}</span>`;
  const today = () => new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
  const nice = (iso) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).replace("Sept", "Sep");
  const and = (xs) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);
  const low = (s) => (/^[A-Z][a-z]/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s);
  const a = (s) => `${/^([aeiou]|[AEFHILMNORSX][A-Z])/.test(s) ? "An" : "A"} ${s}`;

  // The kinds of data on the screen. The values are made up.
  const KINDS = [
    { id: "request", label: "Leave request waiting", of: "the leave request", icon: "event_available", rows: [["Privilege leave", "3 days"], ["Dates", "4 to 6 Jan 2027"], ["Reason", "Family function"]] },
    { id: "profile", label: "Profile", of: "the profile", icon: "badge", rows: [["Designation", D.person.title], ["Works in", D.person.where], ["Joined", "3 Jul 2019"]] },
    { id: "contact", label: "Contact details", of: "the contact details", icon: "call", rows: [["Mobile", "Ends in 10"], ["Emergency contact", "On file"]] },
    { id: "leave", label: "Leave balance and history", of: "the leave balance and history", icon: "beach_access", rows: [["Privilege leave left", "9 days"], ["Casual leave left", "4 days"], ["Last leave", "12 to 13 Nov 2026"]] },
    { id: "attendance", label: "Attendance", of: "the attendance", icon: "schedule", rows: [["This month", "17 days present"], ["Late", "1 day"]] },
    { id: "pay", label: "Pay", of: "the pay", icon: "payments", rows: [["Monthly gross", "₹86,400"], ["Last payslip", "Nov 2026"]] },
    { id: "medical", label: "Medical records", of: "the medical records", icon: "medical_information", rows: [["Annual health check", "Fit"], ["Checked on", "12 Aug 2026"]] },
    { id: "records", label: "Records and movements", of: "the records and movements", icon: "folder_shared", rows: [["Last promotion", "1 Apr 2024"], ["Transfers", "None"]] },
    { id: "log", label: "Access log", of: "the access log", icon: "policy", noPerson: true },
  ];
  const kind = (id) => KINDS.find((k) => k.id === id);
  const ACTIONS = [["view", "See", "see"], ["edit", "Change", "change"], ["approve", "Approve", "approve"], ["start", "Start", "start"]];
  const does = (acts) => and(ACTIONS.filter(([x]) => acts.includes(x)).map(([, , w]) => w));

  // Access rules as people say them. `same`: only for people in the asker's own.
  const GRANTS = [
    { id: "OWN", role: "employee", link: "self", same: [], opens: { profile: ["view"], contact: ["view", "edit"], request: ["view"], leave: ["view"], attendance: ["view"], pay: ["view"], medical: ["view"], records: ["view"] } },
    { id: "APPROVE", role: "manager", link: "reports", same: [], opens: { request: ["view", "approve"] } },
    { id: "TEAM", role: "manager", link: "reports", same: [D.scope[0]], opens: { profile: ["view"], leave: ["view"], attendance: ["view"] } },
    { id: "PARTNER", role: "partner", link: "any", same: [...D.scope], opens: { profile: ["view", "edit"], contact: ["view"], request: ["view"], leave: ["view"], attendance: ["view"], records: ["view", "edit", "start"] } },
    { id: "AUDIT", role: "auditor", link: "any", same: [], opens: { log: ["view"] } },
  ];
  const ONLY = ["pay", "medical"];
  const fresh = () => ({ viewer: "manager", grants: structuredClone(GRANTS), only: [...ONLY], hidden: true, pick: "request" });
  let S = fresh();
  try { const kept = JSON.parse(localStorage.getItem(KEY)); if (kept && Array.isArray(kept.grants) && kept.grants.length === GRANTS.length) S = { ...S, ...kept }; } catch { /* nothing kept, or not allowed */ }
  const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { /* the page works without it */ } };
  let open = null, engine = null, problems = [], log = [];

  const FACTS = E.FactList.parse({ coversFrom: FROM, order: D.scope, facts: {
    ...D.facts, role: { label: "Role", values: D.roles }, data: { label: "Kind of data", values: Object.fromEntries(KINDS.map((k) => [k.id, k.label])) },
  } });
  const label = (f) => low(D.facts[f].label);
  const role = (g) => D.roles[g.role];
  const whose = (g) => (g.link === "self" ? "Their own records" : `${g.link === "reports" ? "People who report to them" : g.same.length ? "People" : "Anyone"}${g.same.length ? ` in their ${and(g.same.map(label))}` : g.link === "reports" ? `, in any ${label(D.scope[0])}` : ""}`);
  function reasonOf(g, k) {
    if (g.link === "self") return `${a(low(role(g)))} can ${does(g.opens[k.id])} their own ${k.of.replace(/^the /, "")}.`;
    if (k.noPerson) return `${a(low(role(g)))} can ${does(g.opens[k.id])} ${k.of}.`;
    const where = g.same.length ? ` in their ${and(g.same.map(label))}` : "";
    return `${a(low(role(g)))} can ${does(g.opens[k.id])} ${k.of} of ${g.link === "reports" ? `people who report to them${where || ", wherever they sit"}` : where ? `people${where}` : "anyone"}.`;
  }

  /** The grants as dated engine rules, each with a test worked out here, not by the engine. */
  function toRules() {
    const yes = (fact) => ({ fact, op: "in", values: ["yes"] }), is = (fact, v) => ({ fact, op: "in", values: [v] });
    const v = (when, rest, reason) => ({ version: 1, from: FROM, until: null, when, reason, approvedBy: "HR policy", ...rest });
    const lines = S.grants.flatMap((g) => Object.entries(g.opens).filter(([, acts]) => acts.length).map(([data, acts]) => ({ g, data, acts, id: `ACC-${g.id}-${data.toUpperCase()}` })));
    const meets = (l, f) => f.role === l.g.role && f.data === l.data && (l.g.link !== "self" || f.self === "yes") && (l.g.link !== "reports" || f.reports === "yes") && l.g.same.every((s) => f[`in.${s}`] === "yes");
    const expect = (f) => [...lines].sort((x, y) => (x.id < y.id ? -1 : 1)).filter((l) => meets(l, f)).flatMap((l) => l.acts).filter(() => !(S.only.includes(f.data) && f.self === "no"));
    const rule = (id, title, version, tests = []) => ({ id, question: Q, title, owner: "HR policy", priority: 0, versions: [version], tests });
    return [
      rule("ACC-CLOSED", "Closed unless a rule opens it", v([], { gives: [] }, "Nothing is open unless an access rule opens it.")),
      ...lines.map((l) => {
        const f = { role: l.g.role, data: l.data, self: l.g.link === "self" ? "yes" : "no", reports: l.g.link === "reports" ? "yes" : "no", ...Object.fromEntries(D.scope.map((s) => [`in.${s}`, l.g.same.includes(s) || l.g.link === "self" ? "yes" : "no"])) };
        return rule(l.id, `${role(l.g)}: ${kind(l.data).label.toLowerCase()}`, v([is("role", l.g.role), ...(l.g.link === "self" ? [yes("self")] : l.g.link === "reports" ? [yes("reports")] : []), ...l.g.same.map((s) => yes(`in.${s}`)), is("data", l.data)], { changes: { add: l.acts } }, reasonOf(l.g, kind(l.data))),
          [{ name: `${role(l.g)}, ${kind(l.data).label.toLowerCase()}`, asOf: FROM, facts: f, expect: expect(f) }]);
      }),
      ...S.only.map((data) => rule(`ACC-ONLY-${data.toUpperCase()}`, `${kind(data).label}: only the person themself`, v([is("data", data), is("self", "no")], { changes: { remove: ACTIONS.map(([x]) => x) } }, `${kind(data).label} ${data === "pay" ? "is" : "are"} only for the person ${data === "pay" ? "it is" : "they are"} about, whatever other rules say.`))),
    ];
  }
  function build() {
    try { const next = E.createEngine(toRules(), { facts: FACTS }); problems = next.runTests(); if (!problems.length) engine = next; }
    catch (e) { problems = e.problems ?? [String(e.message)]; }
  }
  const viewer = () => D.viewers.find((w) => w.id === S.viewer) ?? D.viewers[0];
  const rightsOf = (w) => Object.fromEntries(engine.access({ actor: { roles: w.roles, attributes: w.facts, covers: w.covers ?? {} }, target: { attributes: D.person.facts }, self: !!w.self, reports: !!w.reports, data: KINDS.map((k) => k.id), asOf: today() }).rights.map((r) => [r.data, r]));
  /** What the engine's decision log would hold: the rule and the outcome, never who. */
  function note(w, rights) {
    const at = new Date().toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", hour12: true }).toLowerCase();
    log = [...Object.values(rights).filter((r) => r.data !== "log").map((r) => ({ at, role: D.roles[w.roles.at(-1)], data: kind(r.data).label, open: r.can.length > 0, rule: r.rules[0] ? `${r.rules[0].id} v${r.rules[0].version}` : "No rule" })), ...log].slice(0, 60);
  }
  const say = (text) => { const el = $("#say"); el.textContent = text; clearTimeout(say.t); say.t = setTimeout(() => { el.textContent = ""; }, 3500); };

  function card(k, r) {
    const can = r.can, on = S.pick === k.id ? "on" : "";
    if (!can.includes("view")) return S.hidden ? `<article class="dc shut ${on}"><button class="t" id="k-${k.id}" data-do="pick" data-k="${k.id}" aria-pressed="${!!on}">${icon("lock")}${esc(k.label)}<em>Hidden</em></button></article>` : "";
    const rows = k.id === "log" ? log.filter((l) => l.open).slice(0, 5).map((l) => [`${l.at} · ${l.role}`, l.data]) : k.rows;
    const acts = [can.includes("approve") ? `<button class="main" id="a-${k.id}" data-do="act" data-k="${k.id}" data-a="Approve">Approve</button><button class="quiet" id="b-${k.id}" data-do="act" data-k="${k.id}" data-a="Send back">Send back</button>` : "",
      can.includes("edit") ? `<button class="quiet" id="e-${k.id}" data-do="act" data-k="${k.id}" data-a="Change">Change</button>` : "", can.includes("start") ? `<button class="quiet" id="s-${k.id}" data-do="act" data-k="${k.id}" data-a="Start a transfer">Start a transfer</button>` : ""].join("");
    return `<article class="dc ${on}"><button class="t" id="k-${k.id}" data-do="pick" data-k="${k.id}" aria-pressed="${!!on}">${icon(k.icon)}${esc(k.label)}</button>
      ${rows.map(([x, y]) => `<div class="r"><span>${esc(x)}</span><b>${esc(y)}</b></div>`).join("") || '<div class="r"><span>Nothing opened yet</span><b></b></div>'}${acts ? `<div class="acts">${acts}</div>` : ""}</article>`;
  }
  function why(k, r) {
    const state = r.can.length ? ["open", "check_circle", `Open: can ${does(r.can)}`] : r.needs.length ? ["wait", "help", "Closed for now"] : ["shut", "lock", "Hidden"];
    const took = r.can.length && r.refused.length ? `<p>A rule that always holds took away: ${esc(does(r.refused.map((x) => x.action)))}. ${esc(r.refused[0].reason)}</p>` : "";
    return `<section class="why" aria-live="polite"><p class="k">Why, for ${esc(low(viewer().name))}</p><h3>${esc(k.label)}</h3><p class="state ${state[0]}">${icon(state[1])}${esc(state[2])}</p>
      <p class="because">${esc(r.reason)}</p>${took}
      ${r.rules.length ? `<ul class="refs">${r.rules.map((x) => `<li><b>${esc(x.id)}</b>, version ${x.version}, from ${nice(x.from)}</li>`).join("")}</ul>` : ""}</section>`;
  }
  function grant(g, i) {
    const on = open === i, was = GRANTS[i], changed = JSON.stringify(g) !== JSON.stringify(was);
    const opens = Object.entries(g.opens).filter(([, x]) => x.length).map(([d, x]) => `${kind(d).label}: ${does(x)}`);
    const edit = !on ? "" : `<div class="edit">
      ${g.link === "self" || g.role === "auditor" ? "" : `<div><p class="q">Only for people in their</p><div class="chips">${D.scope.map((s) => `<button class="chip" id="c-${i}-${s}" data-do="same" data-i="${i}" data-s="${s}" aria-pressed="${g.same.includes(s)}">${esc(D.facts[s].label)}</button>`).join("")}</div><small>“Their” is their own, or the ones they are assigned to cover.</small></div>`}
      <div><p class="q">What they can do</p><div class="grid">${KINDS.filter((k) => (g.role === "auditor") === !!k.noPerson).map((k) => `<div class="row"><span>${esc(k.label)}</span><div class="chips">${ACTIONS.filter(([x]) => !k.noPerson || x === "view").map(([x, name]) => `<button class="chip" id="o-${i}-${k.id}-${x}" data-do="can" data-i="${i}" data-k="${k.id}" data-a="${x}" aria-pressed="${(g.opens[k.id] ?? []).includes(x)}" aria-label="${name} ${esc(k.label.toLowerCase())}">${name}</button>`).join("")}</div></div>`).join("")}</div></div>
      ${changed ? `<div><button class="link" id="u-${i}" data-do="undo" data-i="${i}">Put this rule back</button></div>` : ""}</div>`;
    return `<div class="grant ${on ? "open" : ""}"><button class="face" id="g-${i}" data-do="grant" data-i="${i}" aria-expanded="${on}"><span class="role">${changed ? '<i class="pip" title="Changed"></i>' : ""}${esc(role(g))}</span><span class="whose">${esc(whose(g))}</span>
      <span class="opens">${esc(opens.slice(0, 3).join(" · ") + (opens.length > 3 ? ` · and ${opens.length - 3} more` : "") || "Opens nothing")}</span>${icon("expand_more")}</button>${edit}</div>`;
  }
  function only() {
    const on = open === "only", changed = JSON.stringify(S.only) !== JSON.stringify(ONLY);
    return `<div class="grant ${on ? "open" : ""}"><button class="face" id="g-only" data-do="grant" data-i="only" aria-expanded="${on}"><span class="role">${changed ? '<i class="pip" title="Changed"></i>' : ""}Always</span><span class="whose">Only the person themself</span>
      <span class="opens">${esc(S.only.map((d) => kind(d).label).join(" · ") || "Nothing is held back")}</span>${icon("expand_more")}</button>
      ${on ? `<div class="edit"><div><p class="q">Held back from everyone else, whatever other rules say</p><div class="chips">${KINDS.filter((k) => !k.noPerson).map((k) => `<button class="chip" id="n-${k.id}" data-do="only" data-k="${k.id}" aria-pressed="${S.only.includes(k.id)}">${esc(k.label)}</button>`).join("")}</div></div></div>` : ""}</div>`;
  }

  let noted = "";
  function draw() {
    const at = document.activeElement?.id, y = $(".list")?.scrollTop ?? 0;
    build();
    const w = viewer(), all = Object.fromEntries(D.viewers.map((x) => [x.id, rightsOf(x)])), mine = all[w.id];
    const stamp = JSON.stringify([w.id, S.grants, S.only]);
    if (stamp !== noted && !problems.length) { noted = stamp; note(w, mine); }
    const shown = KINDS.map((k) => card(k, mine[k.id])).join("");
    const changed = JSON.stringify([S.grants, S.only]) !== JSON.stringify([GRANTS, ONLY]);
    $("#main").innerHTML = `<div class="top"><h2>One screen, five people</h2><p>This is one employee’s page in One App. Before it shows anything, the app asks the policy engine what the person signed in may open. Nothing in the app says who sees what.</p></div>
      <p class="lbl" id="vl">Signed in as</p><div class="viewers" role="group" aria-labelledby="vl">${D.viewers.map((x) => `<button class="who" id="w-${x.id}" data-do="viewer" data-w="${x.id}" aria-pressed="${x.id === w.id}"><b>${esc(x.name)}</b><span>${esc(x.line)}</span><i>Sees ${KINDS.filter((k) => all[x.id][k.id].can.includes("view")).length} of ${KINDS.length}</i></button>`).join("")}</div>
      <div class="stage"><div><section class="phone" aria-label="One App, preview"><div class="bar2">${icon("arrow_back")}<b>${w.self ? "My profile" : "Employee"}</b><small>One App, preview</small></div>
        <div class="list" tabindex="0"><div class="head">${icon("person")}<div><b>${esc(D.person.title)}</b><span>${esc(D.person.where)} · ${esc(D.person.unit)}</span></div></div>${shown || '<p class="none">Nothing on this page is open to this person.</p>'}</div></section>
        <label class="switch"><input type="checkbox" id="hidden" ${S.hidden ? "checked" : ""}>Show what is hidden, as locked cards</label></div>
      <div>${problems.length ? `<div class="box" role="alert"><h3>The engine refused this change</h3><ul>${problems.slice(0, 4).map((p) => `<li>${esc(p)}</li>`).join("")}</ul></div>` : ""}
        ${why(kind(S.pick), mine[S.pick])}
        <section class="rules"><h3>Access rules</h3><p>Change one and watch the screen. The app stays the same.</p>${S.grants.map(grant).join("")}${only()}
        ${changed ? '<button class="link" id="reset" data-do="reset">Put all rules back</button>' : ""}
        <p class="note">This is a model in your browser, running the real engine. In the real service a second person approves a rule change, it starts on a date, and every decision is logged without names.</p></section></div></div>`;
    if ($(".list")) $(".list").scrollTop = y;
    if (at) document.getElementById(at)?.focus({ preventScroll: true });
  }

  const DO = {
    viewer: (b) => { S.viewer = b.dataset.w; },
    pick: (b) => { S.pick = b.dataset.k; },
    act: (b) => { S.pick = b.dataset.k; say(`${b.dataset.a}: allowed. In One App this would open the next step.`); },
    grant: (b) => { const i = b.dataset.i === "only" ? "only" : Number(b.dataset.i); open = open === i ? null : i; },
    same: (b) => { const g = S.grants[b.dataset.i], s = b.dataset.s; g.same = D.scope.filter((x) => (x === s ? !g.same.includes(x) : g.same.includes(x))); },
    can: (b) => { const g = S.grants[b.dataset.i], k = b.dataset.k, x = b.dataset.a, now = g.opens[k] ?? []; g.opens[k] = ACTIONS.map(([n]) => n).filter((n) => (n === x ? !now.includes(n) : now.includes(n))); if (!g.opens[k].length) delete g.opens[k]; },
    only: (b) => { const k = b.dataset.k; S.only = KINDS.map((x) => x.id).filter((x) => (x === k ? !S.only.includes(x) : S.only.includes(x))); },
    undo: (b) => { S.grants[b.dataset.i] = structuredClone(GRANTS[b.dataset.i]); },
    reset: () => { S.grants = structuredClone(GRANTS); S.only = [...ONLY]; open = null; say("All rules are back as they were"); },
  };
  addEventListener("click", (e) => { const b = e.target.closest("[data-do]"); if (!b) return; DO[b.dataset.do](b); keep(); draw(); });
  addEventListener("change", (e) => { if (e.target.id !== "hidden") return; S.hidden = e.target.checked; keep(); draw(); });
  draw();
}
