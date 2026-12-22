// The rule engine as HR would run it: every policy in one rule book, a change
// with a start date, the engine's checks and a second approver, and the impact
// before release. Rules, checks and answers are the real engine's (engine.js);
// the apps are previews, and the headcounts are made up.
{
  const P = window.PolicyUpload, C = window.COMPANY, KEY = "policy-console-1", OWNER = "HR policy", NONE = { topics: [], words: {} };
  const $ = (s, el = document) => el.querySelector(s);
  const esc = (x) => String(x ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const icon = (n) => `<span class="ms" aria-hidden="true">${n}</span>`;
  const iso = (ms) => new Date(ms + 330 * 60000).toISOString().slice(0, 10);
  const today = () => iso(Date.now());
  const plus = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
  const nice = (d) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).replace("Sept", "Sep");
  const num = (n) => n.toLocaleString("en-IN");
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const low = (s) => (/^[A-Z][a-z]/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s);
  const human = (key) => key.replace(/([A-Z])/g, " $1").toLowerCase().trim();
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const say = (text) => { const el = $("#say"); el.textContent = text; clearTimeout(say.t); say.t = setTimeout(() => { el.textContent = ""; }, 4000); };

  const word = (f) => ({ kind: "word", whenMissing: "unknown", sent: true, ...f });
  const FACTS = { ...P.FACTS, order: [...C.order, "level"], facts: { ...P.FACTS.facts, serviceYears: { ...P.FACTS.facts.serviceYears, sent: true }, ...Object.fromEntries(Object.entries(C.facts).map(([k, f]) => [k, word(f)])) } };
  const WHO = [...C.order, "level"];
  const AREAS = { leave: "Leave", extraHours: "Extra hours", eligibility: "Eligibility", travel: "Travel", transfer: "Transfer", workday: "Working day", calendar: "Calendar", approvals: "Approvals" };
  const CHECKS = { "leave.maxDays": "leave.check", "leave.notice": "leave.check", "extraHours.limits": "extraHours.check" };
  const GROUPS = C.places.flatMap((place) => Object.keys(C.facts.level.values).map((level) => ({ place, level, people: C.headcount?.[place.id]?.[level] ?? 0, attributes: { ...place.facts, persona: "employee", level } })));

  // What is live before anyone changes anything: the prototype's rules, then the sample travel policy as an earlier release.
  const FIRST = { rules: P.RULES, additions: NONE };
  const SEEDS = [{ title: "Leave and extra hours", was: null, now: `${P.RULES.length} sample rules from the One App prototype`, from: "2026-01-01", live: FIRST }];
  try {
    const r = P.takeReading(C.sample.reading);
    r.rules = r.rules.filter((x) => !x.topic.startsWith("leave.") && !/junior/i.test(JSON.stringify(x.who)));
    const out = P.toChange(r, { live: FIRST, facts: FACTS, text: C.sample.text, document: r.title, owner: OWNER, from: "2026-10-01" });
    if (!out.problems.length && out.rules.length) SEEDS.push({ title: `${r.title} (sample)`, was: null, now: `${out.rules.length} rules read from an uploaded document`, from: "2026-10-01", live: { rules: [...FIRST.rules, ...out.rules], additions: P.mergeAdditions(NONE, out.additions) } });
  } catch { /* the rule book opens with the first release only */ }

  let S = { q: null, releases: [], draft: null, person: null };
  try { const kept = JSON.parse(localStorage.getItem(KEY)); if (kept && Array.isArray(kept.releases)) S = { ...S, ...kept }; } catch { /* nothing kept, or not allowed */ }
  const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { /* the page works without it */ } };
  let step = S.draft ? "change" : "book", R = null, I = null, sure = false;
  const live = () => S.releases.at(-1)?.live ?? SEEDS.at(-1).live;
  const engines = new WeakMap();
  const eng = (l) => { if (!engines.has(l)) engines.set(l, P.createEngine(l.rules, { facts: FACTS, additions: l.additions })); return engines.get(l); };
  const asked = (l) => P.questionsWith(l.additions);

  // ---- A line of the rule book, as something that can be changed ----
  function pick(l, line) {
    const rule = l.rules.find((r) => r.id === line.ruleId), v = rule?.versions.find((x) => x.version === line.version);
    if (!v || line.state !== "now" || v.until !== null || v.changes?.add || v.changes?.remove) return null;
    const q = asked(l)[rule.question], kind = v.changes?.atMost ? "atMost" : v.changes?.atLeast ? "atLeast" : "is";
    const raw = kind === "is" ? (v.changes ? v.changes.set : v.gives) : v.changes[kind];
    const values = raw !== null && typeof raw === "object" && !Array.isArray(raw) ? raw : typeof raw === "boolean" ? { value: raw } : null;
    if (!values || Object.values(values).some((x) => x !== null && typeof x === "object" && !(q.topic && Array.isArray(x)))) return null;
    return { rule, v, q, kind, values, person: v.when.filter((c) => !q.context.includes(c.fact)), about: v.when.filter((c) => q.context.includes(c.fact)) };
  }
  const fieldsOf = (q, values) => (q.topic ? q.topic.fields.filter((f) => Object.hasOwn(values, f.name))
    : Object.keys(values).map((name) => ({ name, label: name === "value" ? q.title : q.fields[name] ?? human(name), type: typeof values[name] === "boolean" ? "yesNo" : typeof values[name] === "string" ? "text" : "number", unit: null, choices: null })));
  function input(f, value) {
    const at = `id="v-${esc(f.name)}" data-field="${esc(f.name)}" data-type="${f.type}"`, pickOne = (list) => `<select ${at}>${f.type === "yesNo" ? "" : '<option value="">Not stated</option>'}${list.map(([v, l]) => `<option value="${esc(v)}" ${String(value) === v ? "selected" : ""}>${esc(l)}</option>`).join("")}</select>`;
    const box = f.type === "yesNo" ? pickOne([["true", "Yes"], ["false", "No"]]) : f.type === "choice" ? pickOne(Object.entries(f.choices)) : f.type === "steps" ? `<input type="text" ${at} value="${esc((value ?? []).join(", "))}">`
      : `<input ${at} ${f.type === "time" ? 'type="time"' : f.type === "text" ? 'type="text"' : 'type="number" min="0" step="any" inputmode="decimal" placeholder="None"'} value="${esc(value ?? "")}">`;
    return `<label class="f">${esc(cap(f.label))}${f.type === "money" ? ", ₹" : ""}${f.unit ? ` ${esc(f.unit)}` : ""}${f.type === "steps" ? ", in order, with commas" : ""}${box}</label>`;
  }

  // ---- The draft, through the same code that turns an uploaded policy into a change ----
  function start(line, exception) {
    // It starts on the first of next month unless someone says otherwise.
    const p = pick(live(), line), next = `${plus(`${today().slice(0, 7)}-28`, 5).slice(0, 7)}-01`;
    S.draft = { q: p.rule.question, ruleId: exception ? null : p.rule.id, kind: exception ? "is" : p.kind, when: p.person, who: {}, about: Object.fromEntries(p.about.filter((c) => c.op === "in").map((c) => [c.fact, c.values.map(String)])),
      was: p.values, values: structuredClone(p.values), from: next, why: "", state: "draft", line: { who: line.who, does: line.does } };
    step = "change"; R = I = null; S.person = null;
  }
  function work() {
    const d = S.draft; R = null;
    if (!d) return;
    const l = live(), who = d.ruleId ? d.when.map((c) => (c.op === "range" ? { fact: c.fact, min: c.min ?? null, below: c.below ?? null } : { fact: c.fact, [c.op]: c.values.map(String) })) : Object.entries(d.who).filter(([, v]) => v.length).map(([fact, v]) => ({ fact, in: v }));
    const values = d.ruleId ? d.values : Object.fromEntries(Object.entries(d.values).filter(([k, v]) => !same(v, d.was[k])));
    const moved = !same(d.values, d.was), missing = [moved ? "" : "Change a value.", d.ruleId || who.length ? "" : "Choose who the exception is for.", d.why.trim().length >= 10 ? "" : "Say why, in a sentence.", d.from > today() ? "" : "Choose a start date after today, so past answers stay as they were."].filter(Boolean);
    if (!moved || (!d.ruleId && !who.length)) { R = { missing, problems: [], card: null, after: null }; return; }
    let out;
    try { out = P.toChange({ title: "Change", effectiveFrom: d.from, topics: [], left: [], rules: [{ topic: d.q, who, about: d.about, kind: d.kind, values, reason: d.why.trim().length >= 10 ? d.why.trim() : "Changed by HR policy, with a reason to follow.", quote: "" }] },
      { live: l, facts: FACTS, text: "", document: `HR policy change, ${nice(today())}`, owner: OWNER, from: d.from }); }
    catch (e) { out = { rules: [], additions: NONE, cards: [], left: [], problems: [String(e.message)] }; }
    const ids = new Set(out.rules.map((r) => r.id)), card = out.cards[0] ?? null;
    const title = (id) => { const r = [...l.rules, ...out.rules].find((x) => x.id === id); return r ? `“${r.title}”` : id; };
    const problems = [...out.problems, ...out.left.map((x) => x.why), ...(card?.state === "same" ? ["This is what the rule book says already."] : [])]
      .map((p) => p.replace(/ Make one name the other.*$/, " Narrow one of them so they don't overlap.").replace(/\b\d{4}-\d{2}-\d{2}\b/g, nice).replace(/\b[A-Z][A-Z0-9]*(?:-[A-Z0-9]+)+( v\d+)?/g, (m) => title(m.replace(/ v\d+$/, ""))));
    R = { missing, problems, card, tests: 0, after: { rules: [...l.rules.filter((r) => !ids.has(r.id)), ...out.rules], additions: P.mergeAdditions(l.additions, out.additions) } };
    R.tests = R.after.rules.reduce((n, r) => n + r.tests.length, 0);
  }
  const ready = () => !!R && !R.missing.length && !R.problems.length && !!R.card;

  // ---- Who gets a different answer, and what they would be told ----
  function measure() {
    const d = S.draft, q = asked(R.after)[d.q], A = eng(live()), B = eng(R.after);
    const lines = (e, attributes) => new Map((e.overview({ subject: { attributes }, asOf: d.from }).policies.find((p) => p.q === d.q)?.lines ?? []).map((l) => [l.about ?? "", l]));
    const sig = (l) => (l ? [l.parts.map((p) => p.value), l.needs] : null);
    const rows = GROUPS.map((g) => { const a = lines(A, g.attributes), b = lines(B, g.attributes); return { g, diffs: [...new Set([...a.keys(), ...b.keys()])].filter((k) => !same(sig(a.get(k)), sig(b.get(k)))).map((k) => ({ about: k || null, before: a.get(k) ?? null, after: b.get(k) ?? null })) }; });
    const hit = rows.filter((r) => r.diffs.length), sum = (list) => list.reduce((n, r) => n + r.g.people, 0);
    const by = (key, names) => Object.entries(names).map(([id, name]) => ({ name, hit: sum(hit.filter((r) => key(r.g) === id)), all: sum(rows.filter((r) => key(r.g) === id)) })).filter((x) => x.all);
    I = { q, A, B, rows, people: sum(hit), all: sum(rows), byUnit: by((g) => g.place.facts.businessUnit, C.facts.businessUnit.values), byLevel: by((g) => g.level, C.facts.level.values) };
    I.first = (hit[0] ?? rows[0]).diffs[0] ?? null;
    if (!S.person) { const first = (hit[0] ?? rows[0]).g; S.person = { place: first.place.id, level: first.level }; }
  }
  /** One changed line as a label and two values: "Privilege leave", "12 days a year", "15 days a year". */
  function told(q, diff) {
    const names = new Set([...(diff.before?.parts ?? []), ...(diff.after?.parts ?? [])].filter((p) => !same(diff.before?.parts.find((x) => x.name === p.name)?.value, diff.after?.parts.find((x) => x.name === p.name)?.value)).map((p) => p.name));
    const one = (line) => { const parts = line?.parts.filter((p) => names.has(p.name)) ?? [];
      if (line?.needs.length) return "Can’t say yet";
      if (!parts.length) return "Not stated";
      if (parts.length > 1) return parts.map((p) => `${p.label}: ${p.words}`).join(" · ");
      // "15 days a year" reads as a value; "most days at a time" needs its label first.
      return !diff.about || q.topic || typeof parts[0].value !== "number" ? parts[0].words : /^(days|hours)\b/i.test(parts[0].label) ? `${parts[0].words} ${low(parts[0].label)}` : `${parts[0].label}: ${parts[0].words}`; };
    const only = names.size === 1 ? [...(diff.after?.parts ?? []), ...(diff.before?.parts ?? [])].find((p) => names.has(p.name)) : null;
    const label = diff.about ?? (only ? only.label : q.title), now = one(diff.after);
    return { label, was: one(diff.before), now, line: now.includes(": ") ? `${label}, ${low(now)}` : `${label}: ${now}`, reason: diff.after?.reason ?? "" };
  }
  /** A request an app's form would check, sized so that the change decides it. */
  function formCase(g, diff) {
    const d = S.draft, check = CHECKS[d.q], v = (line, name) => line?.parts.find((p) => p.name === name)?.value ?? null, pair = (name) => [v(diff.before, name), v(diff.after, name)];
    let context = null, words = "";
    if (d.q === "leave.maxDays" || d.q === "leave.notice") {
      const types = FACTS.facts.leaveType.values, leaveType = Object.keys(types).find((k) => types[k] === diff.about);
      if (!leaveType) return null;
      if (d.q === "leave.maxDays") { const [a, b] = pair("days"), days = a === null || b === null ? (a ?? b ?? 0) + 1 : Math.max(a, b);
        context = { leaveType, leaveLabel: diff.about, from: plus(d.from, 14), days, hoursUntilStart: 336, today: d.from }; words = `A request for ${days} ${days === 1 ? "day" : "days"} of ${low(diff.about)}`; }
      else { const [a, b] = pair("hours"), h = Math.max(a ?? 0, b ?? 0), days = v(diff.after, "fromDays") ?? v(diff.before, "fromDays") ?? 1;
        if (!h || a === b) return null;
        context = { leaveType, leaveLabel: diff.about, from: plus(d.from, Math.ceil(h / 24)), days, hoursUntilStart: h - 1, today: d.from }; words = `A request for ${days} ${days === 1 ? "day" : "days"} of ${low(diff.about)}, ${h - 1} hours ahead`; }
    } else if (d.q === "extraHours.limits") {
      const [a, b] = pair("maxPerDay"), [x, y] = pair("quarterCap");
      if (a !== b && a !== null && b !== null) { context = { usedHours: 0, hours: Math.max(a, b) }; words = `A claim for ${Math.max(a, b)} extra hours in one day`; }
      else if (x !== y && x !== null && y !== null) { context = { usedHours: Math.min(x, y) - 1, hours: 2 }; words = `A claim for 2 extra hours, with ${Math.min(x, y) - 1} already approved this quarter`; }
    }
    if (!context) return null;
    const run = (e) => { const a = e.decide({ subject: { attributes: g.attributes }, asOf: d.from, questions: [{ q: check, context }] }).answers[0], ok = a.value ? a.value.ok ?? a.value.within : null; return { ok, reason: a.reason ?? "" }; };
    return { words, was: run(I.A), now: run(I.B) };
  }

  // ---- Views ----
  function bookView() {
    const l = live(), pages = eng(l).pages(today()).pages;
    if (!pages.some((p) => p.question === S.q)) S.q = pages[0].question;
    const page = pages.find((p) => p.question === S.q), q = asked(l)[S.q];
    const areas = new Map();
    for (const p of pages) { const a = AREAS[p.question.split(".")[0]] ?? cap(human(p.question.split(".")[0])); areas.set(a, [...(areas.get(a) ?? []), p]); }
    const line = (x, i) => {
      const p = pick(l, x), tag = x.kind === "usual" ? "" : `<small>${x.kind === "limit" ? "Always" : "Exception"}</small>`;
      return `<div class="ln ${x.state === "next" ? "next" : ""}"><div><div class="who">${tag}${esc(x.who)}</div><div class="does">${esc(x.does)}</div>
        <div class="meta">${x.state === "next" ? `${'<i class="pip"></i> '}Starts ${nice(x.from)}` : x.state === "past" ? `${nice(x.from)} to ${nice(x.until)}` : `Since ${nice(x.from)}${x.until ? `, until ${nice(x.until)}` : ""}`} · ${esc(x.owner)} · ${esc(x.ruleId)} v${x.version}${x.source ? ` · ${esc(x.source.document)}` : ""}</div></div>
        <div class="btns">${p ? `<button class="quiet" id="c-${i}" data-do="change" data-i="${i}">Change</button>${!p.person.length && p.kind === "is" ? `<button class="quiet" id="x-${i}" data-do="except" data-i="${i}">Add an exception</button>` : ""}` : ""}</div></div>`;
    };
    const shown = page.lines.map((x, i) => ({ x, i })), nowNext = shown.filter(({ x }) => x.state !== "past"), past = shown.filter(({ x }) => x.state === "past");
    const releases = [...SEEDS, ...S.releases], rules = l.rules.length;
    return `<div class="top"><h2>Every policy, in one place</h2><p>${pages.length} policies and ${rules} rules, all dated, owned and tested. Apps hold none of this: they ask the engine. Values here are samples, not real company policy.</p></div>
      <label class="f pick">Policy<select id="q">${[...areas].map(([a, list]) => `<optgroup label="${esc(a)}">${list.map((p) => `<option value="${esc(p.question)}" ${p.question === S.q ? "selected" : ""}>${esc(p.title)}</option>`).join("")}</optgroup>`).join("")}</select></label>
      <div class="book"><nav class="areas" aria-label="Policies">${[...areas].map(([a, list]) => `<h3>${esc(a)}</h3>${list.map((p) => `<button id="p-${esc(p.question)}" data-do="open" data-q="${esc(p.question)}" aria-current="${p.question === S.q}">${esc(p.title)}</button>`).join("")}`).join("")}</nav>
      <div><section class="page"><h3>${esc(page.title)}</h3>
        <div class="apps"><span>${icon("smartphone")}One App</span><span>${icon("support_agent")}Ask HR</span><span>${icon("chat")}WhatsApp</span><span>${icon("desktop_windows")}Plant kiosk</span>${CHECKS[S.q] ? `<span>${icon("fact_check")}One App forms check it</span>` : ""}</div>
        ${nowNext.map(({ x, i }) => line(x, i)).join("")}
        ${past.length ? `<details id="past"><summary>${icon("chevron_right")}Earlier versions (${past.length})</summary>${past.map(({ x, i }) => line(x, i)).join("")}</details>` : ""}</section>
      <section class="rel"><h3>Releases</h3><ol>${releases.map((r, n) => ({ r, n })).reverse().map(({ r, n }) => `<li><span class="n">${n + 1}</span><div><b>${esc(r.title)}</b><small>${r.was ? `${esc(r.was)} → ` : ""}${esc(r.now)} · from ${nice(r.from)}${r.why ? ` · “${esc(r.why)}”` : ""}</small></div>
        ${n === releases.length - 1 && n >= SEEDS.length ? `<button class="link" id="back" data-do="back">${sure ? "Really roll back?" : "Roll back"}</button>` : ""}</li>`).join("")}</ol></section>
      <p class="note">This is a working model in your browser, running the real engine. No app is connected to it yet, and the apps named above are where each policy would show once they are.</p></div></div>`;
  }

  function sideView() {
    const d = S.draft, tick = (list, cls, ic) => `<ul class="checks ${cls}">${list.map((x) => `<li>${icon(ic)}<span>${esc(x)}</span></li>`).join("")}</ul>`;
    const checks = !R ? "" : R.problems.length ? tick(R.problems.slice(0, 5), "bad", "error") : R.missing.length ? tick(R.missing, "wait", "radio_button_unchecked")
      : tick(["No two rules can give the same person different answers.", "Nobody is left without an answer.", `All ${R.tests} tests pass, with a new one for this change.`, `Answers before ${nice(d.from)} stay exactly as they were.`], "", "check_circle");
    const move = R?.card ? `<div class="move"><div><small>${d.ruleId ? "Today" : "Usual answer"}</small><b>${esc(R.card.before ?? d.line.does)}</b></div>${icon("arrow_forward")}<div><small>From ${nice(d.from)}${d.ruleId ? "" : `, where ${esc(low(R.card.who))}`}</small><b>${esc(R.card.does)}</b></div></div>` : "";
    return `<h3>${R?.problems.length ? "The engine refuses this" : "What the engine checks"}</h3>${move}${checks}`;
  }
  function changeView() {
    const d = S.draft, l = live(), q = asked(l)[d.q], about = Object.entries(d.about).map(([f, v]) => v.map((x) => FACTS.facts[f]?.values?.[x] ?? x).join(", ")).join(" · ");
    const fields = q.topic && !d.ruleId ? q.topic.fields : fieldsOf(q, d.values);
    return `<div class="top"><p class="k">${d.ruleId ? "Change a rule" : "Add an exception"}</p><h2>${esc(q.title)}${about ? `: ${esc(low(about))}` : ""}</h2></div>
      <div class="change"><section class="card"><div class="was"><span class="k">${d.ruleId ? "Today" : "Usual answer"} · ${esc(d.line.who)}</span><b>${esc(d.line.does)}</b></div>
        ${d.ruleId ? "" : `<div><h3>Who is it for?</h3><p class="k" style="margin:4px 0 12px">Pick one or more. Everyone else keeps the usual answer.</p>${WHO.map((f) => `<div class="whofact" style="margin-bottom:12px"><span class="k">${esc(FACTS.facts[f].label)}</span><div class="chips">${Object.entries(FACTS.facts[f].values).map(([v, name]) => `<button class="chip" id="w-${f}-${esc(v)}" data-do="who" data-f="${f}" data-v="${esc(v)}" aria-pressed="${(d.who[f] ?? []).includes(v)}">${esc(name)}</button>`).join("")}</div></div>`).join("")}</div>`}
        <div><h3 style="margin-bottom:10px">${d.ruleId ? "New value" : "What they get"}</h3><div class="fields">${fields.map((f) => input(f, d.values[f.name] ?? null)).join("")}</div></div>
        <div class="fields"><label class="f">Starts on<input type="date" id="from" value="${d.from}" min="${plus(today(), 1)}"></label></div>
        <label class="f">Why, in a sentence employees can read<textarea id="why" maxlength="280" placeholder="For example: Agreed in the 2027 policy review.">${esc(d.why)}</textarea></label></section>
      <section class="card" id="side" aria-live="polite">${sideView()}</section></div>
      <div class="foot"><p>Nothing changes until a second person approves.</p><button class="quiet" id="drop" data-do="discard">Discard</button><button class="main" id="go" data-do="step" data-step="impact" ${ready() ? "" : "disabled"}>See the impact</button></div>`;
  }

  function impactView() {
    const d = S.draft, q = I.q, g = GROUPS.find((x) => x.place.id === S.person.place && x.level === S.person.level), row = I.rows.find((r) => r.g === g), diff = row.diffs[0] ?? null;
    const head = I.first ? told(q, I.first) : { label: q.title, was: R.card.before ?? d.line.does, now: R.card.does };
    const t = diff ? told(q, diff) : null, form = diff && CHECKS[d.q] ? formCase(g, diff) : null, when = `From ${nice(d.from)}`;
    const table = (head, list) => `<table><thead><tr><th>${head}</th><th class="n">People affected</th><th class="n">Out of</th></tr></thead><tbody>${list.map((x) => `<tr><th scope="row">${esc(x.name)}</th><td class="n"><b>${x.hit === 0 ? "None" : x.hit < 5 ? "Fewer than 5" : num(x.hit)}</b></td><td class="n">${num(x.all)}</td></tr>`).join("")}</tbody></table>`;
    const tag = "<em>No code change</em>", res = (r) => `<div class="res ${r.ok ? "ok" : "no"}">${icon(r.ok ? "check_circle" : "block")}<span>${esc(r.reason)}</span></div>`;
    const tiles = !t ? `<p class="note" style="margin-top:0">Nothing changes for this person. Pick someone the change covers.</p>` : `<div class="tiles">
      <div class="tile"><h4>${icon("smartphone")}One App${tag}</h4><div><div class="lab">${esc(q.title)}</div><div>${esc(t.label)}</div></div><div><div class="lab">Today</div><div class="old">${esc(t.was)}</div></div><div><div class="lab">${when}</div><div class="new">${esc(t.now)}</div></div></div>
      <div class="tile"><h4>${icon("support_agent")}Ask HR${tag}</h4><div class="q">What does the policy say about ${esc(low(q.title))}?</div><div class="a"><b>${esc(t.line)}</b><br>${esc(t.reason)}</div><div class="lab">Today it answers: ${esc(t.was)}</div></div>
      <div class="tile"><h4>${icon("chat")}WhatsApp${tag}</h4><div class="q">${esc(t.label)}?</div><div class="a">${esc(t.line)}, from ${nice(d.from)}.</div><div class="lab">Today it replies: ${esc(t.was)}</div></div>
      <div class="tile kiosk"><h4>${icon("desktop_windows")}Plant kiosk${tag}</h4><div class="lab">${esc(t.label)}</div><div class="new">${esc(t.now)}</div><div class="old">Today: ${esc(t.was)}</div></div>
      ${form ? `<div class="tile"><h4>${icon("fact_check")}One App form${tag}</h4><div>${esc(form.words)}</div><div><div class="lab">Today</div>${res(form.was)}</div><div><div class="lab">${when}</div>${res(form.now)}</div></div>` : ""}</div>`;
    const steps = [["Draft", true], ["Checked by the engine", true], ["Approved by a second person", false], [`Live on ${nice(d.from)}`, false]];
    return `<div class="top"><p class="k">Impact, before anything is released</p><h2>${esc(head.label)}: ${esc(head.was)} → ${esc(head.now)}</h2><p>${esc(q.title)}. Who: ${esc(low(R.card.who))}. “${esc(d.why.trim())}”</p></div>
      <div class="nums"><div class="num night"><b>${I.people < 5 && I.people > 0 ? "Fewer than 5" : num(I.people)}</b><span>people get a different answer, out of ${num(I.all)}</span></div><div class="num"><b>${nice(d.from)}</b><span>the day it starts, in every app at once</span></div><div class="num"><b>${4 + (CHECKS[d.q] ? 1 : 0)}</b><span>places it shows, with no change to their code</span></div></div>
      <div class="two"><section class="sec"><h3>Who it reaches</h3><p>Headcounts are made up.</p>${table("Business unit", I.byUnit)}${table("Level", I.byLevel)}</section>
      <section class="sec"><h3>What each app says</h3><p>For one person. The apps are previews of what they would show.</p>
        <div class="who2"><label class="f">Works in<select id="place">${C.places.map((p) => `<option value="${esc(p.id)}" ${p.id === g.place.id ? "selected" : ""}>${esc(p.name)}</option>`).join("")}</select></label><label class="f">Level<select id="level">${Object.entries(C.facts.level.values).map(([v, n]) => `<option value="${esc(v)}" ${v === g.level ? "selected" : ""}>${esc(n)}</option>`).join("")}</select></label></div>${tiles}</section></div>
      <ol class="stepper" aria-label="Where this change is">${steps.map(([name, done], n) => { const at = d.state === "review" ? n === 2 : false, ok = done || (d.state === "review" && n < 2); return `<li class="${at ? "at" : ok ? "done" : ""}">${icon(ok && !at ? "check_circle" : at ? "pending" : "radio_button_unchecked")}${esc(name)}</li>`; }).join("")}</ol>
      <div class="foot"><p>${d.state === "review" ? "Here you play both people. In the real service the approver must be someone else." : "Sending it changes nothing yet. A second person has to approve."}</p><button class="quiet" id="edit" data-do="step" data-step="change">Back to the change</button>
        ${d.state === "review" ? '<button class="main" id="release" data-do="release">Approve as the second person</button>' : '<button class="main" id="send" data-do="send">Send for approval</button>'}</div>`;
  }

  function draw() {
    const at = document.activeElement?.id, opened = [...document.querySelectorAll("details[open]")].map((x) => x.id);
    if (!S.draft && step !== "book") step = "book";
    let failed = "";
    try { if (S.draft) work(); if (step === "impact") { if (ready()) measure(); else step = "change"; } }
    catch (e) { failed = String(e.message); step = S.draft ? "change" : "book"; }
    $("#steps").innerHTML = [["book", "Rule book"], ["change", "Change"], ["impact", "Impact"]].map(([id, n]) => `<button id="s-${id}" data-do="step" data-step="${id}" ${id === step ? 'aria-current="step"' : ""} ${(id === "change" && !S.draft) || (id === "impact" && !(S.draft && ready())) ? "disabled" : ""}>${n}</button>`).join("");
    $("#main").innerHTML = (failed ? `<div class="box" role="alert"><h3>Something went wrong</h3><ul><li>${esc(failed)}</li></ul></div>` : "") + (step === "book" ? bookView() : step === "change" ? changeView() : impactView());
    for (const id of opened) document.getElementById(id)?.setAttribute("open", "");
    if (at) document.getElementById(at)?.focus({ preventScroll: true });
  }
  const go = (to) => { step = to; sure = false; draw(); scrollTo(0, 0); $("#main").focus({ preventScroll: true }); };
  const lineAt = (i) => eng(live()).pages(today()).pages.find((p) => p.question === S.q).lines[i];

  const DO = {
    step: (b) => go(b.dataset.step),
    open: (b) => { S.q = b.dataset.q; sure = false; keep(); draw(); },
    change: (b) => { start(lineAt(b.dataset.i), false); keep(); go("change"); },
    except: (b) => { start(lineAt(b.dataset.i), true); keep(); go("change"); },
    who: (b) => { const d = S.draft, f = b.dataset.f, v = b.dataset.v, now = d.who[f] ?? []; d.who[f] = now.includes(v) ? now.filter((x) => x !== v) : [...now, v]; d.state = "draft"; S.person = null; keep(); draw(); },
    discard: () => { S.draft = null; keep(); go("book"); },
    send: () => { S.draft.state = "review"; keep(); draw(); say("Sent. It is waiting for a second person."); },
    release: () => {
      const d = S.draft, t = I.first ? told(I.q, I.first) : { label: I.q.title, was: R.card.before ?? d.line.does, now: R.card.does };
      S.releases.push({ title: `${I.q.title}${d.ruleId ? "" : `, for ${low(R.card.who)}`}`, was: `${t.label}: ${t.was}`, now: t.now, from: d.from, why: d.why.trim(), live: R.after });
      S.q = d.q; S.draft = null; keep(); go("book"); say(`Released. Every app says “${t.now}” from ${nice(d.from)}.`);
    },
    back: () => { if (!sure) { sure = true; draw(); return; } const r = S.releases.pop(); sure = false; keep(); draw(); say(`Rolled back: ${r.title}`); },
  };
  addEventListener("click", (e) => { const b = e.target.closest("[data-do]"); if (b && !b.disabled) DO[b.dataset.do](b); });
  addEventListener("input", (e) => {
    if (e.target.id !== "why" || !S.draft) return;
    S.draft.why = e.target.value; S.draft.state = "draft"; keep(); work();
    $("#side").innerHTML = sideView(); $("#go").disabled = !ready(); $("#s-impact").disabled = !ready();
  });
  addEventListener("change", (e) => {
    const t = e.target, d = S.draft;
    if (t.id === "q") S.q = t.value;
    else if (t.id === "place" || t.id === "level") S.person = { ...S.person, [t.id]: t.value };
    else if (!d) return;
    else if (t.dataset.field) { const type = t.dataset.type, raw = t.value.trim(); d.values[t.dataset.field] = raw === "" ? null : type === "number" || type === "money" ? Number(raw) : type === "yesNo" ? raw === "true" : type === "steps" ? raw.split(",").map((x) => x.trim()).filter(Boolean) : raw; d.state = "draft"; }
    else if (t.id === "from") { if (!t.value) return; d.from = t.value; d.state = "draft"; }
    else return;
    keep(); draw();
  });
  draw();
}
