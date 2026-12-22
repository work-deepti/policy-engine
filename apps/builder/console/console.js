// The rule engine as HR would run it: a rule book with every version, a change
// that says who is included and who is excluded, the engine's checks, a maker
// who sends and a checker who approves, and the impact before release. Rules,
// checks and answers are the real engine's (engine.js); the apps are previews
// and the headcounts are made up.
{
  const P = window.PolicyUpload, C = window.COMPANY, KEY = "policy-console-2", OWNER = "HR policy", NONE = { topics: [], words: {} };
  const $ = (s, el = document) => el.querySelector(s);
  const esc = (x) => String(x ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const icon = (n) => `<span class="ms" aria-hidden="true">${n}</span>`;
  const IST = 330 * 60000;
  const today = () => new Date(Date.now() + IST).toISOString().slice(0, 10);
  const plus = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
  const nice = (d) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).replace("Sept", "Sep");
  const clock = (t) => { const d = new Date(Date.parse(t) + IST), h = d.getUTCHours(); return `${nice(d.toISOString().slice(0, 10))}, ${h % 12 || 12}:${String(d.getUTCMinutes()).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`; };
  const num = (n) => n.toLocaleString("en-IN");
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const low = (s) => (/^[A-Z][a-z]/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s);
  const human = (key) => key.replace(/([A-Z])/g, " $1").toLowerCase().trim();
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const say = (text) => { const el = $("#say"); el.textContent = text; clearTimeout(say.t); say.t = setTimeout(() => { el.textContent = ""; }, 4200); };

  const word = (f) => ({ kind: "word", whenMissing: "unknown", sent: true, ...f });
  const FACTS = { ...P.FACTS, order: [...C.order, "level"], facts: { ...P.FACTS.facts, serviceYears: { ...P.FACTS.facts.serviceYears, sent: true }, ...Object.fromEntries(Object.entries(C.facts).map(([k, f]) => [k, word(f)])) } };
  const WHO = [...C.order, "level"];
  const FACT_ICON = { businessUnit: "apartment", vertical: "account_tree", division: "lan", department: "workspaces", locationId: "location_on", level: "workspace_premium" };
  const AREAS = { leave: ["Leave", "beach_access"], extraHours: ["Extra hours", "more_time"], eligibility: ["Eligibility", "how_to_reg"], travel: ["Travel", "flight_takeoff"], transfer: ["Transfer", "moving"] };
  const areaOf = (q) => AREAS[q.split(".")[0]] ?? [cap(human(q.split(".")[0])), "policy"];
  const ROLES = { maker: { name: "Maker", hint: "Writes a change and sends it", icon: "edit_square" }, checker: { name: "Checker", hint: "Approves it or sends it back", icon: "verified_user" } };
  const CHECKS = { "leave.maxDays": "leave.check", "leave.notice": "leave.check", "extraHours.limits": "extraHours.check" };
  const GROUPS = C.places.flatMap((place) => Object.keys(C.facts.level.values).map((level) => ({ place, level, people: C.headcount?.[place.id]?.[level] ?? 0, attributes: { ...place.facts, persona: "employee", level } })));
  const EVERYONE = GROUPS.reduce((n, g) => n + g.people, 0);

  // What is live before anyone changes anything: the prototype's rules, then the sample travel policy as an earlier release.
  const FIRST = { rules: P.RULES, additions: NONE };
  const SEEDS = [{ title: "Leave and extra hours", was: null, now: `${P.RULES.length} sample rules from the One App prototype`, from: "2026-01-01", live: FIRST, trail: [{ who: "files", did: "Loaded from the rule files" }] }];
  try {
    const r = P.takeReading(C.sample.reading);
    r.rules = r.rules.filter((x) => !x.topic.startsWith("leave.") && !/junior/i.test(JSON.stringify(x.who)));
    const out = P.toChange(r, { live: FIRST, facts: FACTS, text: C.sample.text, document: r.title, owner: OWNER, from: "2026-10-01" });
    if (!out.problems.length && out.rules.length) SEEDS.push({ title: `${r.title} (sample)`, was: null, now: `${out.rules.length} rules read from an uploaded document`, from: "2026-10-01", live: { rules: [...FIRST.rules, ...out.rules], additions: P.mergeAdditions(NONE, out.additions) }, trail: [{ who: "files", did: "Read from an uploaded document, then checked line by line" }] });
  } catch { /* the rule book opens with the first release only */ }

  let S = { q: null, asOf: null, role: "maker", releases: [], draft: null, person: null };
  try { const kept = JSON.parse(localStorage.getItem(KEY)); if (kept && Array.isArray(kept.releases)) S = { ...S, ...kept }; } catch { /* nothing kept, or not allowed */ }
  const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { /* the page works without it */ } };
  let tab = S.draft ? "change" : "book", R = null, I = null, memo = { key: "" }, find = "", noting = false, note = "";
  const hist = new Set();
  const live = () => S.releases.at(-1)?.live ?? SEEDS.at(-1).live;
  const engines = new WeakMap();
  const eng = (l) => { if (!engines.has(l)) engines.set(l, P.createEngine(l.rules, { facts: FACTS, additions: l.additions })); return engines.get(l); };
  const asked = (l) => P.questionsWith(l.additions);

  // ---- Controls of our own: a dropdown and a date picker share one floating layer ----
  const ctl = new Map();
  let pop = null;
  function dd(id, o) {
    ctl.set(id, { kind: "list", ...o });
    const chosen = o.options.filter((x) => (o.multi ? o.value.includes(x.value) : x.value === o.value));
    const text = chosen.length ? (chosen.length > 2 ? `${chosen.length} chosen` : chosen.map((x) => x.label).join(", ")) : o.placeholder ?? "Choose";
    return `<button type="button" class="dd ${o.tone ?? ""} ${chosen.length ? "" : "empty"}" id="${id}" data-pop="${id}" aria-haspopup="listbox" aria-expanded="${pop?.id === id}" aria-label="${esc(o.aria)}: ${esc(text)}" ${o.disabled ? "disabled" : ""}>${o.icon ? icon(o.icon) : ""}<span>${esc(text)}</span>${icon("expand_more")}</button>`;
  }
  function datef(id, o) {
    ctl.set(id, { kind: "date", ...o });
    return `<button type="button" class="dd ${o.tone ?? ""}" id="${id}" data-pop="${id}" aria-haspopup="dialog" aria-expanded="${pop?.id === id}" aria-label="${esc(o.aria)}: ${nice(o.value)}" ${o.disabled ? "disabled" : ""}>${icon("calendar_month")}<span>${esc(o.text ?? nice(o.value))}</span>${icon("expand_more")}</button>`;
  }
  function popHTML() {
    const c = ctl.get(pop.id);
    if (c.kind === "date") {
      const m = pop.month, y = Number(m.slice(0, 4)), mo = Number(m.slice(5, 7)), lead = (new Date(Date.UTC(y, mo - 1, 1)).getUTCDay() + 6) % 7, days = new Date(Date.UTC(y, mo, 0)).getUTCDate();
      const cells = Array.from({ length: days }, (_, i) => { const d = `${m}-${String(i + 1).padStart(2, "0")}`; return `<button type="button" data-day="${d}" class="${d === c.value ? "on" : ""} ${d === today() ? "today" : ""}" ${c.min && d < c.min ? "disabled" : ""} tabindex="${d === pop.day ? 0 : -1}" aria-label="${nice(d)}" aria-pressed="${d === c.value}">${i + 1}</button>`; });
      return `<div class="cal" role="dialog" aria-label="${esc(c.aria)}"><div class="cal-h"><b>${new Date(Date.UTC(y, mo - 1, 1)).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" })}</b><button type="button" data-cal="-1" aria-label="Earlier month">${icon("chevron_left")}</button><button type="button" data-cal="1" aria-label="Later month">${icon("chevron_right")}</button></div>
        <div class="cal-g">${["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"].map((x) => `<span>${x}</span>`).join("")}${"<i></i>".repeat(lead)}${cells.join("")}</div>
        ${c.quick?.length ? `<div class="cal-q">${c.quick.map((x) => `<button type="button" data-day="${x.value}" data-quick="1">${esc(x.label)}</button>`).join("")}</div>` : ""}</div>`;
    }
    const q = pop.q.trim().toLowerCase(), list = c.options.filter((o) => !q || `${o.label} ${o.hint ?? ""} ${o.group ?? ""}`.toLowerCase().includes(q));
    pop.list = list; pop.at = Math.min(pop.at, Math.max(0, list.length - 1));
    let group = null;
    return `${c.search ? `<div class="pop-s">${icon("search")}<input id="pop-q" type="text" placeholder="Search" value="${esc(pop.q)}" autocomplete="off" aria-label="Search ${esc(low(c.aria))}" aria-controls="pop-l"></div>` : ""}
      <div class="pop-l" id="pop-l" role="listbox" tabindex="-1" aria-label="${esc(c.aria)}" ${c.multi ? 'aria-multiselectable="true"' : ""} aria-activedescendant="pop-o-${pop.at}">${list.map((o, i) => {
        const on = c.multi ? c.value.includes(o.value) : c.value === o.value, head = o.group && o.group !== group && !q ? `<div class="pop-g">${esc(o.group)}</div>` : "";
        group = o.group ?? null;
        return `${head}<div class="pop-o ${i === pop.at ? "at" : ""}" id="pop-o-${i}" role="option" aria-selected="${on}" data-opt="${i}" ${o.disabled ? 'aria-disabled="true"' : ""}>${c.multi ? `<span class="box">${on ? icon("check") : ""}</span>` : o.icon ? icon(o.icon) : ""}<span class="tx"><b>${esc(o.label)}</b>${o.hint ? `<small>${esc(o.hint)}</small>` : ""}</span>${!c.multi && on ? icon("check") : ""}</div>`;
      }).join("") || '<div class="pop-e">Nothing matches</div>'}</div>${c.multi ? '<div class="pop-f"><button type="button" class="link" data-popdone="1">Done</button></div>' : ""}`;
  }
  function place() {
    const b = document.getElementById(pop.id), el = $("#pop");
    if (!b) { shut(false); return; }
    const r = b.getBoundingClientRect(), w = Math.min(innerWidth - 16, Math.max(r.width, ctl.get(pop.id).kind === "date" ? 316 : 250));
    el.style.width = `${w}px`; el.style.left = `${Math.max(8, Math.min(r.left, innerWidth - w - 8))}px`;
    const list = $(".pop-l", el); if (list) list.style.maxHeight = `${Math.max(160, Math.min(300, Math.max(innerHeight - r.bottom, r.top) - 120))}px`;
    const h = el.offsetHeight, down = r.bottom + 6 + h <= innerHeight - 8 || r.top < h + 14;
    el.style.top = `${down ? r.bottom + 6 : r.top - h - 6}px`; el.dataset.side = down ? "down" : "up";
  }
  function fill(focus = true) {
    const el = $("#pop"), y = $(".pop-l", el)?.scrollTop ?? 0;
    el.innerHTML = popHTML(); place();
    const list = $(".pop-l", el); if (list) list.scrollTop = y;
    if (!focus) return;
    const target = ctl.get(pop.id).kind === "date" ? $(`[data-day="${pop.day}"]:not([data-quick])`, el) ?? $("[data-day]:not(:disabled)", el) : $("#pop-q", el) ?? list;
    target?.focus({ preventScroll: true });
    $(".pop-o.at", el)?.scrollIntoView({ block: "nearest" });
  }
  function open(id) {
    const c = ctl.get(id); if (!c || c.disabled) return;
    pop = c.kind === "date" ? { id, month: c.value.slice(0, 7), day: c.value } : { id, q: "", at: Math.max(0, c.options.findIndex((o) => (c.multi ? c.value.includes(o.value) : o.value === c.value))) };
    const el = $("#pop"); el.hidden = false; el.style.animation = "none"; void el.offsetWidth; el.style.animation = "";
    fill(); document.getElementById(id)?.setAttribute("aria-expanded", "true");
  }
  function shut(back = true) {
    if (!pop) return;
    const id = pop.id; pop = null; $("#pop").hidden = true;
    const b = document.getElementById(id); b?.setAttribute("aria-expanded", "false"); if (back) b?.focus({ preventScroll: true });
  }
  function choose(value) {
    const id = pop.id, c = ctl.get(id);
    if (c.multi) { c.onPick(value); keep(); draw(); fill(); return; }
    shut(false); c.onPick(value); keep();
    if (c.view) swap(draw); else draw();
    document.getElementById(id)?.focus({ preventScroll: true });
  }
  const swap = (fn) => { if (document.startViewTransition && !calm) document.startViewTransition(() => fn(true)); else fn(true); };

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
  /** Who a version is for, as chips: what it is about, who is included, who is excluded. */
  function chipsOf(when, q) {
    const chip = (c) => {
      const f = FACTS.facts[c.fact], label = f?.label ?? cap(human(c.fact)), names = c.op === "range" ? "" : c.values.map((v) => f?.values?.[String(v)] ?? String(v)).join(" or ");
      if (q.context.includes(c.fact)) return `<span class="chip about">${icon("label")}${esc(names)}</span>`;
      if (c.op === "range") return `<span class="chip in">${icon("check")}${esc(label)}: ${c.below === undefined ? `${c.min} or more` : c.min ? `${c.min} to under ${c.below}` : `under ${c.below}`}</span>`;
      return c.op === "in" ? `<span class="chip in">${icon("check")}${esc(label)}: ${esc(names)}</span>` : `<span class="chip out">${icon("block")}${esc(label)}: not ${esc(names)}</span>`;
    };
    const about = when.filter((c) => q.context.includes(c.fact)), people = when.filter((c) => !q.context.includes(c.fact));
    return `${about.map(chip).join("")}${people.length ? people.map(chip).join("") : `<span class="chip">${icon("groups")}Everyone</span>`}`;
  }

  // ---- The draft, through the same code that turns an uploaded policy into a change ----
  function start(line, exception) {
    // It starts on the first of next month unless someone says otherwise.
    const p = pick(live(), line), next = `${plus(`${today().slice(0, 7)}-28`, 5).slice(0, 7)}-01`;
    S.draft = { q: p.rule.question, ruleId: exception ? null : p.rule.id, kind: exception ? "is" : p.kind, when: p.person, base: p.v.when, who: exception ? [{ fact: WHO[0], mode: "in", values: [] }] : [],
      about: Object.fromEntries(p.about.filter((c) => c.op === "in").map((c) => [c.fact, c.values.map(String)])), was: p.values, values: structuredClone(p.values), from: next, why: "", state: "draft", line: { does: line.does }, trail: [{ who: "maker", did: "Drafted", at: new Date().toISOString() }] };
    S.person = null; noting = false;
  }
  const missing = (d) => [same(d.values, d.was) ? "Change a value." : "", d.ruleId || d.who.some((w) => w.values.length) ? "" : "Choose who the exception is for.", d.who.some((w) => !w.values.length) && d.who.some((w) => w.values.length) ? "Finish each condition, or remove it." : "",
    d.why.trim().length >= 10 ? "" : "Say why, in a sentence.", d.from > today() ? "" : "Choose a start date after today, so past answers stay as they were."].filter(Boolean);
  function work() {
    const d = S.draft, l = live(), rows = d.who.filter((w) => w.values.length);
    const who = d.ruleId ? d.when.map((c) => (c.op === "range" ? { fact: c.fact, min: c.min ?? null, below: c.below ?? null } : { fact: c.fact, [c.op]: c.values.map(String) })) : rows.map((w) => ({ fact: w.fact, [w.mode]: w.values }));
    const values = d.ruleId ? d.values : Object.fromEntries(Object.entries(d.values).filter(([k, v]) => !same(v, d.was[k])));
    if (same(d.values, d.was) || (!d.ruleId && !rows.length)) return { problems: [], card: null, after: null, tests: 0 };
    let out;
    try { out = P.toChange({ title: "Change", effectiveFrom: d.from, topics: [], left: [], rules: [{ topic: d.q, who, about: d.about, kind: d.kind, values, reason: d.why.trim().length >= 10 ? d.why.trim() : "Changed by HR policy, with a reason to follow.", quote: "" }] },
      { live: l, facts: FACTS, text: "", document: `HR policy change, ${nice(today())}`, owner: OWNER, from: d.from }); }
    catch (e) { out = { rules: [], additions: NONE, cards: [], left: [], problems: [String(e.message)] }; }
    const ids = new Set(out.rules.map((r) => r.id)), card = out.cards[0] ?? null;
    const title = (id) => { const r = [...l.rules, ...out.rules].find((x) => x.id === id); return r ? `“${r.title}”` : id; };
    const problems = [...out.problems, ...out.left.map((x) => x.why), ...(card?.state === "same" ? ["This is what the rule book says already."] : [])]
      .map((p) => p.replace(/ Make one name the other.*$/, " Narrow one of them so they don't overlap.").replace(/\b\d{4}-\d{2}-\d{2}\b/g, nice).replace(/\b[A-Z][A-Z0-9]*(?:-[A-Z0-9]+)+( v\d+)?/g, (m) => title(m.replace(/ v\d+$/, ""))));
    const after = { rules: [...l.rules.filter((r) => !ids.has(r.id)), ...out.rules], additions: P.mergeAdditions(l.additions, out.additions) };
    return { problems, card, after, tests: after.rules.reduce((n, r) => n + r.tests.length, 0) };
  }
  /** Works the draft out again only when something that matters to the engine changed. */
  function compute() {
    const d = S.draft; R = I = null;
    if (!d) return;
    const key = JSON.stringify([d.q, d.ruleId, d.kind, d.who, d.values, d.from, d.why.trim().length >= 10 ? d.why.trim() : "", S.releases.length]);
    if (key !== memo.key) { const r = work(); memo = { key, R: r, I: r.card && !r.problems.length ? measure(d, r) : null, fresh: true }; }
    R = { ...memo.R, missing: missing(d) }; I = memo.I;
    if (I && !S.person) { const first = (I.rows.find((r) => r.diffs.length) ?? I.rows[0]).g; S.person = { place: first.place.id, level: first.level }; }
  }
  const ready = () => !!R && !R.missing.length && !R.problems.length && !!R.card;
  const covers = (rows) => GROUPS.filter((g) => rows.every((w) => !w.values.length || w.values.includes(String(g.attributes[w.fact])) === (w.mode === "in"))).reduce((n, g) => n + g.people, 0);

  // ---- Who gets a different answer, and what they would be told ----
  function measure(d, r) {
    const q = asked(r.after)[d.q], A = eng(live()), B = eng(r.after);
    const lines = (e, attributes) => new Map((e.overview({ subject: { attributes }, asOf: d.from }).policies.find((p) => p.q === d.q)?.lines ?? []).map((l) => [l.about ?? "", l]));
    const sig = (l) => (l ? [l.parts.map((p) => p.value), l.needs] : null);
    const rows = GROUPS.map((g) => { const a = lines(A, g.attributes), b = lines(B, g.attributes); return { g, diffs: [...new Set([...a.keys(), ...b.keys()])].filter((k) => !same(sig(a.get(k)), sig(b.get(k)))).map((k) => ({ about: k || null, before: a.get(k) ?? null, after: b.get(k) ?? null })) }; });
    const hit = rows.filter((x) => x.diffs.length), sum = (list) => list.reduce((n, x) => n + x.g.people, 0);
    const by = (key, names) => Object.entries(names).map(([id, name]) => ({ name, hit: sum(hit.filter((x) => key(x.g) === id)), all: sum(rows.filter((x) => key(x.g) === id)) })).filter((x) => x.all);
    return { q, A, B, rows, people: sum(hit), first: (hit[0] ?? rows[0]).diffs[0] ?? null, byUnit: by((g) => g.place.facts.businessUnit, C.facts.businessUnit.values), byLevel: by((g) => g.level, C.facts.level.values) };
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
  const headline = () => (I.first ? told(I.q, I.first) : { label: I.q.title, was: R.card.before ?? S.draft.line.does, now: R.card.does });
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

  // ---- Rule book ----
  function plist(pages, l) {
    const f = find.trim().toLowerCase(), areas = new Map();
    for (const p of pages) if (!f || `${p.title} ${areaOf(p.question)[0]}`.toLowerCase().includes(f)) { const a = areaOf(p.question); areas.set(a[0], { icon: a[1], list: [...(areas.get(a[0])?.list ?? []), p] }); }
    return [...areas].map(([a, x]) => `<h3>${icon(x.icon)}${esc(a)}</h3>${x.list.map((p) => { const n = l.rules.filter((r) => r.question === p.question).length, soon = p.lines.some((y) => y.state === "next");
      return `<button id="p-${esc(p.question)}" data-do="open" data-q="${esc(p.question)}" aria-current="${p.question === S.q}"><span>${esc(p.title)}</span>${soon ? '<i class="pip" title="A change is coming"></i>' : "<i></i>"}<small>${n} ${n === 1 ? "rule" : "rules"}</small></button>`; }).join("")}`).join("") || '<p class="note" style="margin:8px">No policy matches.</p>';
  }
  function ruleCard(l, q, id, vs) {
    const cur = vs.find((v) => v.x.state === "now") ?? vs.find((v) => v.x.state === "next") ?? vs.at(-1), next = vs.find((v) => v.x.state === "next" && v !== cur), x = cur.x;
    const v = l.rules.find((r) => r.id === id).versions.find((k) => k.version === x.version), p = S.asOf ? null : pick(l, x), shown = hist.has(id);
    const span = (y) => (y.until ? `${nice(y.from)} to ${nice(y.until)}` : `From ${nice(y.from)}`);
    return `<div class="rule"><div class="rule-t"><div class="chips">${x.kind === "usual" ? "" : `<span class="chip kind">${x.kind === "limit" ? "Always" : "Exception"}</span>`}${chipsOf(v.when, q)}</div><div class="val" ${x.does.length > 44 ? 'style="font-size:17px"' : ""}>${esc(x.does)}<span class="ver">v${x.version}</span></div></div>
      ${next ? `<div class="soon"><i class="pip"></i><span>Changes on ${nice(next.x.from)}: ${esc(next.x.does)}</span></div>` : ""}
      <div class="rule-m"><span class="meta">${x.state === "now" ? `Since ${nice(x.from)}` : x.state === "next" ? `Starts ${nice(x.from)}` : `Ended ${nice(x.until)}`} · ${esc(x.owner)} · ${esc(id)}</span><div class="acts">
        <button class="btn soft sm" id="h-${id}" data-do="hist" data-id="${id}" aria-expanded="${shown}">${icon("history")}${vs.length > 1 ? `${vs.length} versions` : "History"}</button>
        ${p ? `<button class="btn soft sm" id="c-${cur.i}" data-do="change" data-i="${cur.i}">${icon("edit")}Change</button>${!p.person.length && p.kind === "is" ? `<button class="btn soft sm" id="x-${cur.i}" data-do="except" data-i="${cur.i}">${icon("call_split")}Add an exception</button>` : ""}` : ""}</div></div>
      ${shown ? `<ol class="tl">${[...vs].sort((a, b) => b.x.version - a.x.version).map(({ x: y }) => `<li class="${y.state}"><i></i><b>v${y.version} · ${esc(y.does)}</b><span>${span(y)}${y.state === "now" ? " · in force" : y.state === "next" ? " · not started" : ""} · approved by ${esc(l.rules.find((r) => r.id === id).versions.find((k) => k.version === y.version).approvedBy)}</span><span>“${esc(y.reason)}”${y.source ? ` · ${esc(y.source.document)}` : ""}</span></li>`).join("")}</ol>` : ""}</div>`;
  }
  function bookView() {
    const l = live(), day = S.asOf ?? today(), e = eng(l), pages = e.pages(day).pages;
    if (!pages.some((p) => p.question === S.q)) S.q = pages[0].question;
    const page = pages.find((p) => p.question === S.q), q = asked(l)[S.q], area = areaOf(S.q), rules = new Map();
    page.lines.forEach((x, i) => rules.set(x.ruleId, [...(rules.get(x.ruleId) ?? []), { x, i }]));
    const soon = [...new Set(l.rules.flatMap((r) => r.versions.map((v) => v.from)).filter((d) => d > today()))].sort().slice(0, 3);
    return `<section class="hero"><div><p class="k">${icon("menu_book")}Rule book</p><h2>Every policy, in one place</h2><p class="sub">Apps hold none of this. They ask the engine, so one change here reaches all of them. The values are samples, not real company policy.</p>
        <div class="tools"><span class="stat"><b>${pages.length}</b>policies</span><span class="stat"><b>${l.rules.length}</b>rules</span><span class="stat">${icon("fingerprint")}Rule set ${esc(e.rulesetHash.slice(0, 8))}</span>
        ${datef("asof", { view: true, value: day, tone: "dark", aria: "See the rule book as of", text: S.asOf ? `As of ${nice(day)}` : "As of today", quick: [{ label: "Today", value: today() }, ...soon.map((d) => ({ label: nice(d), value: d }))], onPick: (v) => { S.asOf = v === today() ? null : v; } })}</div></div></section>
      <div class="wrap"><div class="pickq rise">${dd("q-dd", { view: true, value: S.q, aria: "Policy", search: true, icon: area[1], options: pages.map((p) => ({ value: p.question, label: p.title, group: areaOf(p.question)[0] })), onPick: (v) => { S.q = v; } })}</div>
      <div class="book"><nav class="side glass rise" aria-label="Policies"><div class="find">${icon("search")}<input id="find" type="text" placeholder="Find a policy" value="${esc(find)}" autocomplete="off" aria-label="Find a policy"></div><div class="plist" id="plist">${plist(pages, l)}</div></nav>
      <div><section class="pol glass rise">${S.asOf ? `<div class="viewing">${icon("history")}<span>You are seeing the rule book as it ${day < today() ? "was" : "will be"} on ${nice(day)}.</span><button class="btn soft sm" id="now" data-do="today" style="margin-left:auto">Back to today</button></div>` : ""}
        <div class="pol-h"><span class="badge">${icon(area[1])}</span><div><p class="k">${esc(area[0])}</p><h3>${esc(page.title)}</h3></div></div>
        <div class="asks"><span>${icon("smartphone")}One App</span><span>${icon("support_agent")}Ask HR</span><span>${icon("chat")}WhatsApp</span><span>${icon("desktop_windows")}Plant kiosk</span>${CHECKS[S.q] ? `<span>${icon("fact_check")}One App forms check it</span>` : ""}</div>
        <div style="margin-top:14px">${[...rules].map(([id, vs]) => ruleCard(l, q, id, vs)).join("")}</div></section>
      <p class="note">A working model in your browser, running the real engine. No app is connected to it yet; the apps named above are where each policy would show once they are.</p></div></div></div>`;
  }

  // ---- A change ----
  const editable = () => S.role === "maker" && S.draft.state !== "review";
  function field(f, value, ed) {
    const d = S.draft, lab = cap(f.label), off = ed ? "" : "disabled";
    if (f.type === "yesNo") return `<div class="f"><span class="k">${esc(lab)}</span><div class="seg" role="group" aria-label="${esc(lab)}">${[["true", "Yes"], ["false", "No"]].map(([v, n]) => `<button type="button" id="v-${esc(f.name)}-${v}" data-do="setv" data-field="${esc(f.name)}" data-v="${v}" aria-pressed="${String(value) === v}" ${off}>${n}</button>`).join("")}</div></div>`;
    if (f.type === "choice") return `<div class="f"><span class="k">${esc(lab)}</span>${dd(`v-${f.name}`, { value: value ?? "", aria: lab, disabled: !ed, options: [{ value: "", label: "Not stated" }, ...Object.entries(f.choices).map(([v, label]) => ({ value: v, label }))], onPick: (v) => { d.values[f.name] = v === "" ? null : v; S.person = null; } })}</div>`;
    if (f.type === "number" || f.type === "money") return `<div class="f"><label class="k" for="v-${esc(f.name)}">${esc(lab)}</label><div class="numf">${f.type === "money" ? '<span class="pre">₹</span>' : ""}<button type="button" class="st" id="dn-${esc(f.name)}" data-do="bump" data-field="${esc(f.name)}" data-by="${f.type === "money" ? -500 : -1}" aria-label="Less" ${off}>${icon("remove")}</button>
      <input id="v-${esc(f.name)}" data-field="${esc(f.name)}" data-type="${f.type}" type="text" inputmode="decimal" autocomplete="off" value="${esc(value ?? "")}" placeholder="None" ${ed ? "" : "readonly"}><button type="button" class="st" id="up-${esc(f.name)}" data-do="bump" data-field="${esc(f.name)}" data-by="${f.type === "money" ? 500 : 1}" aria-label="More" ${off}>${icon("add")}</button>${f.unit ? `<span class="unit">${esc(f.unit)}</span>` : ""}</div></div>`;
    return `<div class="f"><label class="k" for="v-${esc(f.name)}">${esc(lab)}${f.type === "steps" ? ", in order, with commas" : f.type === "time" ? ", as 09:30" : ""}</label><input class="txt" id="v-${esc(f.name)}" data-field="${esc(f.name)}" data-type="${f.type}" type="text" autocomplete="off" value="${esc(Array.isArray(value) ? value.join(", ") : value ?? "")}" ${ed ? "" : "readonly"}></div>`;
  }
  function audience(d, ed) {
    const used = d.who.map((w) => w.fact), off = ed ? "" : "disabled", n = covers(d.who), any = d.who.some((w) => w.values.length);
    return `<div class="f"><h3>${icon("groups")}Who is it for?</h3><p class="k">Include the people it covers. Exclude the ones it must skip. Everyone else keeps the usual answer.</p>
      <div class="conds">${d.who.map((w, i) => `<div class="cond"><div class="seg" role="group" aria-label="Include or exclude">
          <button type="button" class="i" id="m-${i}-in" data-do="mode" data-i="${i}" data-m="in" aria-pressed="${w.mode === "in"}" ${off}>${icon("check")}Include</button><button type="button" class="x" id="m-${i}-out" data-do="mode" data-i="${i}" data-m="notIn" aria-pressed="${w.mode === "notIn"}" ${off}>${icon("block")}Exclude</button></div>
        ${dd(`wf-${i}`, { value: w.fact, aria: "Condition on", icon: FACT_ICON[w.fact], disabled: !ed, options: WHO.map((f) => ({ value: f, label: FACTS.facts[f].label, icon: FACT_ICON[f], disabled: f !== w.fact && used.includes(f) })), onPick: (v) => { w.fact = v; w.values = []; S.person = null; } })}
        ${dd(`wv-${i}`, { value: w.values, multi: true, search: Object.keys(FACTS.facts[w.fact].values).length > 6, aria: FACTS.facts[w.fact].label, placeholder: `Choose ${low(FACTS.facts[w.fact].label)}`, disabled: !ed, options: Object.entries(FACTS.facts[w.fact].values).map(([value, label]) => ({ value, label })), onPick: (v) => { w.values = w.values.includes(v) ? w.values.filter((x) => x !== v) : [...w.values, v]; S.person = null; } })}
        <button type="button" class="icb" id="rm-${i}" data-do="uncond" data-i="${i}" aria-label="Remove this condition" ${d.who.length < 2 ? "disabled" : off}>${icon("close")}</button></div>`).join('<span class="and">and</span>')}</div>
      <div style="display:flex;gap:10px 18px;flex-wrap:wrap;align-items:center"><button type="button" class="btn soft sm" id="addc" data-do="cond" ${used.length >= WHO.length ? "disabled" : off}>${icon("add")}Add a condition</button>
        <span class="covers">${icon("group")}${any ? `Covers ${num(n)} of ${num(EVERYONE)} people` : "Nobody chosen yet"}</span></div></div>`;
  }
  function liveHTML() {
    const d = S.draft, tick = (list, cls, ic) => `<ul class="checks ${cls}">${list.map((x) => `<li>${icon(ic)}<span>${esc(x)}</span></li>`).join("")}</ul>`;
    const checks = R.problems.length ? tick(R.problems.slice(0, 5), "bad", "error") : R.missing.length ? tick(R.missing, "wait", "radio_button_unchecked")
      : tick(["No two rules can give the same person different answers.", "Nobody is left without an answer.", `All ${R.tests} tests pass, with a new one for this change.`, `Answers before ${nice(d.from)} stay exactly as they were.`], memo.fresh ? "ok" : "", "check_circle");
    const back = d.state === "back" ? d.trail.findLast((t) => t.did === "Sent back") : null;
    return `${back ? `<div class="backnote">${icon("undo")}<div><b>The checker sent this back.</b><br>“${esc(back.note)}”</div></div>` : ""}
      <h3>${icon(R.problems.length ? "gpp_bad" : "verified")}${R.problems.length ? "The engine refuses this" : "What the engine checks"}</h3>
      ${R.card ? `<div class="move"><div><small>${d.ruleId ? "Today" : "Usual answer"}</small><b>${esc(R.card.before ?? d.line.does)}</b></div>${icon("arrow_forward")}<div><small>From ${nice(d.from)}</small><b>${esc(R.card.does)}</b></div></div>` : ""}${checks}
      <ul class="trail">${d.trail.map((t) => `<li>${icon(ROLES[t.who]?.icon ?? "description")}${esc(ROLES[t.who]?.name ?? "Engine")}: ${esc(low(t.did))} · ${clock(t.at)}</li>`).join("")}</ul>`;
  }
  function impactHTML() {
    if (!I) return "";
    const d = S.draft, q = I.q, g = GROUPS.find((x) => x.place.id === S.person.place && x.level === S.person.level), diff = I.rows.find((r) => r.g === g).diffs[0] ?? null;
    const t = diff ? told(q, diff) : null, form = diff && CHECKS[d.q] ? formCase(g, diff) : null, then = `From ${nice(d.from)}`;
    const table = (head, list) => `<div class="tbl glass"><table><thead><tr><th>${head}</th><th class="n">People affected</th><th class="n">Out of</th></tr></thead><tbody>${list.map((x) => `<tr class="${x.hit ? "" : "none"}"><th scope="row">${esc(x.name)}</th><td class="n"><b>${x.hit === 0 ? "None" : x.hit < 5 ? "Fewer than 5" : num(x.hit)}</b></td><td class="n">${num(x.all)}</td></tr>`).join("")}</tbody></table></div>`;
    const tag = "<em>No code change</em>", res = (r) => `<div class="res ${r.ok ? "ok" : "no"}">${icon(r.ok ? "check_circle" : "block")}<span>${esc(r.reason)}</span></div>`;
    const tiles = !t ? '<p class="note" style="margin-top:0">Nothing changes for this person. Pick someone the change covers.</p>' : `<div class="tiles">
      <div class="tile glass"><h4>${icon("smartphone")}One App${tag}</h4><div><div class="lab">${esc(q.title)}</div><div>${esc(t.label)}</div></div><div><div class="lab">Today</div><div class="old">${esc(t.was)}</div></div><div><div class="lab">${then}</div><div class="new">${esc(t.now)}</div></div></div>
      <div class="tile glass"><h4>${icon("support_agent")}Ask HR${tag}</h4><div class="q">What does the policy say about ${esc(low(q.title))}?</div><div class="a"><b>${esc(t.line)}</b><br>${esc(t.reason)}</div><div class="lab">Today it answers: ${esc(t.was)}</div></div>
      <div class="tile glass"><h4>${icon("chat")}WhatsApp${tag}</h4><div class="q">${esc(t.label)}?</div><div class="a">${esc(t.line)}, from ${nice(d.from)}.</div><div class="lab">Today it replies: ${esc(t.was)}</div></div>
      <div class="tile glass kiosk"><h4>${icon("desktop_windows")}Plant kiosk${tag}</h4><div class="lab">${esc(t.label)}</div><div class="new">${esc(t.now)}</div><div class="old">Today: ${esc(t.was)}</div></div>
      ${form ? `<div class="tile glass"><h4>${icon("fact_check")}One App form${tag}</h4><div>${esc(form.words)}</div><div><div class="lab">Today</div>${res(form.was)}</div><div><div class="lab">${then}</div>${res(form.now)}</div></div>` : ""}</div>`;
    return `<h3>${icon("insights")}Impact, before anything is released</h3><p>The engine answered every group twice: with today’s rules, and with this change. Headcounts are made up.</p>
      <div class="nums"><div class="num glass night"><b ${I.people >= 5 ? `data-n="${I.people}"` : ""}>${I.people < 5 && I.people > 0 ? "Fewer than 5" : num(I.people)}</b><span>people get a different answer, out of ${num(EVERYONE)}</span></div><div class="num glass"><b>${nice(d.from)}</b><span>the day it starts, in every app at once</span></div><div class="num glass"><b>${4 + (CHECKS[d.q] ? 1 : 0)}</b><span>places it shows, with no change to their code</span></div></div>
      <div class="two"><div>${table("Business unit", I.byUnit)}${table("Level", I.byLevel)}</div>
      <div><div class="who2"><div class="f"><span class="k">What the apps say to someone in</span>${dd("place", { value: g.place.id, aria: "Works in", icon: "location_on", search: C.places.length > 6, options: C.places.map((p) => ({ value: p.id, label: p.name })), onPick: (v) => { S.person = { ...S.person, place: v }; } })}</div>
        <div class="f"><span class="k">at level</span>${dd("level", { value: g.level, aria: "Level", icon: "workspace_premium", options: Object.entries(C.facts.level.values).map(([value, label]) => ({ value, label })), onPick: (v) => { S.person = { ...S.person, level: v }; } })}</div></div>${tiles}</div></div>`;
  }
  function flowHTML() {
    const d = S.draft, at = d.state === "review" ? 2 : 0;
    return [["edit_square", "Maker writes it"], ["verified", "Engine checks it"], ["verified_user", "Checker approves"], ["rocket_launch", `Live on ${nice(d.from)}`]]
      .map(([ic, name], n) => `<li class="${n < at || (n < 2 && ready()) ? "done" : n === at ? "at" : ""}">${icon(ic)}${esc(name)}</li>`).join("");
  }
  function changeView() {
    const d = S.draft;
    if (!d) return `<section class="hero"><div><p class="k">${icon("edit_square")}Changes</p><h2>No change in progress</h2><p class="sub">A change starts from a rule. The maker writes it, the engine checks it, and a checker approves it before anything goes live.</p></div></section>
      <div class="wrap"><div class="glass blank rise"><span class="badge">${icon("edit_square")}</span><h3>Pick a rule to change</h3><p>Open the rule book, choose a policy, then use Change or Add an exception on one of its rules.</p><button class="btn main" id="tobook" data-do="tab" data-tab="book">${icon("menu_book")}Open the rule book</button></div></div>`;
    const l = live(), q = asked(l)[d.q], ed = editable(), fields = q.topic && !d.ruleId ? q.topic.fields : fieldsOf(q, d.values);
    const state = { draft: ["draft", "edit", "Draft"], review: ["review", "hourglass_top", "Waiting for the checker"], back: ["back", "undo", "Sent back by the checker"] }[d.state];
    const quick = [{ label: "First of next month", value: `${plus(`${today().slice(0, 7)}-28`, 5).slice(0, 7)}-01` }, { label: `1 Apr ${today().slice(5) < "04-01" ? today().slice(0, 4) : Number(today().slice(0, 4)) + 1}`, value: `${today().slice(5) < "04-01" ? today().slice(0, 4) : Number(today().slice(0, 4)) + 1}-04-01` }];
    return `<section class="hero"><div><p class="k"><span class="status ${state[0]}">${icon(state[1])}${state[2]}</span>${d.ruleId ? "Change to a rule" : "New exception"}</p><h2>${esc(q.title)}</h2>
        <ol class="flow" id="flow" aria-label="Where this change is">${flowHTML()}</ol></div></section>
      <div class="wrap"><div class="work"><section class="panel glass rise">${ed ? "" : `<p class="lock">${icon("lock")}${d.state === "review" ? "Sent for approval, so it can’t be edited. The maker can take it back." : "Only the maker edits a change."}</p>`}
        <div class="was"><span class="k">${d.ruleId ? "Today" : "The usual answer"}</span><div class="chips">${chipsOf(d.base, q)}</div><b>${esc(d.line.does)}</b></div>
        ${d.ruleId ? "" : audience(d, ed)}
        <div class="f"><h3>${icon("tune")}${d.ruleId ? "New value" : "What they get"}</h3><div class="fields">${fields.map((f) => field(f, d.values[f.name] ?? null, ed)).join("")}</div></div>
        <div class="fields"><div class="f"><span class="k">Starts on</span>${datef("from", { value: d.from, min: plus(today(), 1), aria: "Starts on", disabled: !ed, quick, onPick: (v) => { d.from = v; } })}</div></div>
        <div class="f"><label class="k" for="why">Why, in a sentence employees can read</label><textarea class="txt" id="why" maxlength="280" placeholder="For example: Agreed in the 2027 policy review." ${ed ? "" : "readonly"}>${esc(d.why)}</textarea></div></section>
      <section class="panel glass sticky rise" id="live" aria-live="polite">${liveHTML()}</section></div>
      <section class="sec rise" id="impact">${impactHTML()}</section></div>`;
  }
  function dockHTML() {
    const d = S.draft;
    if (tab !== "change" || !d) return "";
    const wait = R.problems.length ? "Fix what the engine refuses first." : R.missing[0] ?? "";
    if (S.role === "maker" && d.state !== "review") return `<div class="dock"><p>${icon(wait ? "info" : "task_alt")}<span id="dock-p">${esc(wait || "Ready. Nothing changes until a checker approves.")}</span></p><div class="acts"><button class="btn ghost" id="drop" data-do="discard">Discard</button><button class="btn light" id="send" data-do="send" ${ready() ? "" : "disabled"}>${icon("send")}Send to the checker</button></div></div>`;
    if (S.role === "maker") return `<div class="dock"><p>${icon("hourglass_top")}<span>Waiting for the checker. You wrote this change, so you can’t approve it.</span></p><div class="acts"><button class="btn ghost" id="take" data-do="take">Take it back</button><button class="btn light" id="swap" data-do="role" data-r="checker">${icon("verified_user")}Switch to the checker</button></div></div>`;
    if (d.state !== "review") return `<div class="dock"><p>${icon("info")}<span>The maker hasn’t sent this yet. A checker only approves or sends back.</span></p><div class="acts"><button class="btn light" id="swap" data-do="role" data-r="maker">${icon("edit_square")}Switch to the maker</button></div></div>`;
    if (noting) return `<div class="dock"><input id="note" type="text" maxlength="200" placeholder="Tell the maker what to fix" value="${esc(note)}" aria-label="Note to the maker"><div class="acts"><button class="btn ghost" id="nonote" data-do="nonote">Cancel</button><button class="btn light" id="back" data-do="back">${icon("undo")}Send back</button></div></div>`;
    return `<div class="dock"><p>${icon("fact_check")}<span>Sent by the maker. Check the impact, then decide.</span></p><div class="acts"><button class="btn ghost" id="tonote" data-do="tonote">${icon("undo")}Send back</button><button class="btn light" id="approve" data-do="approve" ${ready() ? "" : "disabled"}>${icon("verified_user")}Approve and release</button></div></div>`;
  }

  // ---- Releases ----
  function relView() {
    const all = [...SEEDS, ...S.releases];
    return `<section class="hero"><div><p class="k">${icon("layers")}Releases</p><h2>Every version of the rule book</h2><p class="sub">A release never changes. Each one names who wrote it and who approved it, and rolling back makes a new release with the earlier rules.</p></div></section>
      <div class="wrap"><ol class="rels">${all.map((r, n) => ({ r, n })).reverse().map(({ r, n }) => `<li class="rel glass rise ${n === all.length - 1 ? "live" : ""}"><span class="n">v${n + 1}</span><h3>${esc(r.title)}</h3>
        <p class="chg">${r.was ? `<s>${esc(r.was)}</s> ${icon("arrow_forward")} ` : ""}${esc(r.now)}</p>
        <div><span class="chips"><span class="chip">${icon("event")}Starts ${nice(r.from)}</span><span class="chip">${icon("fingerprint")}Rule set ${esc(eng(r.live).rulesetHash.slice(0, 8))}</span>${n === all.length - 1 ? `<span class="chip in">${icon("check")}Live now</span>` : ""}</span>
          ${r.why ? `<p class="k" style="margin-top:8px">“${esc(r.why)}”</p>` : ""}
          <ul class="trail">${r.trail.map((t) => `<li>${icon(ROLES[t.who]?.icon ?? "description")}${ROLES[t.who] ? `${ROLES[t.who].name}: ${esc(low(t.did))}` : esc(t.did)}${t.at ? ` · ${clock(t.at)}` : ""}${t.note ? ` · “${esc(t.note)}”` : ""}</li>`).join("")}</ul>
          <div class="acts"><button class="btn soft sm" id="see-${n}" data-do="asof" data-day="${r.from}" ${r.q ? `data-q="${esc(r.q)}"` : ""}>${icon("history")}See the rule book on ${nice(r.from)}</button>${n === all.length - 1 && n >= SEEDS.length ? `<button class="btn soft sm" id="roll" data-do="roll">${icon("undo")}Roll back</button>` : ""}</div></div></li>`).join("")}</ol></div>`;
  }

  // ---- Drawing ----
  const TABS = [["book", "Rule book", "menu_book"], ["change", "Changes", "edit_square"], ["rel", "Releases", "layers"]];
  $("#tabs").insertAdjacentHTML("beforeend", TABS.map(([id, n, ic]) => `<button type="button" id="t-${id}" data-do="tab" data-tab="${id}">${icon(ic)}<span>${n}</span></button>`).join(""));
  function chrome() {
    for (const [id] of TABS) { const b = $(`#t-${id}`); if (id === tab) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current"); }
    const badge = $("#t-change b"); if (S.draft && !badge) $("#t-change").insertAdjacentHTML("beforeend", "<b>1</b>"); else if (!S.draft) badge?.remove();
    const b = $(`#t-${tab}`), thumb = $("#thumb"); thumb.style.width = `${b.offsetWidth}px`; thumb.style.transform = `translateX(${b.offsetLeft}px)`;
    $("#who").innerHTML = dd("role", { view: true, tone: "dark", value: S.role, icon: ROLES[S.role].icon, aria: "Signed in as", options: Object.entries(ROLES).map(([value, r]) => ({ value, label: r.name, hint: r.hint, icon: r.icon })), onPick: (v) => { S.role = v; noting = false; } });
  }
  function countUp() {
    for (const el of document.querySelectorAll("[data-n]")) { const to = Number(el.dataset.n), t0 = performance.now();
      if (calm) continue;
      const step = (t) => { const k = Math.min(1, (t - t0) / 650); el.textContent = num(Math.round(to * (1 - (1 - k) ** 3))); if (k < 1) requestAnimationFrame(step); };
      requestAnimationFrame(step); }
  }
  function draw(view = false) {
    const at = document.activeElement?.id, main = $("#main");
    ctl.clear();
    let failed = "";
    try { compute(); } catch (e) { failed = String(e.message); R = { problems: [failed], missing: [], card: null, after: null, tests: 0 }; I = null; }
    main.classList.toggle("enter", view);
    main.innerHTML = tab === "book" ? bookView() : tab === "change" ? changeView() : relView();
    $("#dock").innerHTML = dockHTML();
    chrome();
    if (pop && !ctl.has(pop.id)) shut(false);
    if (at && !$("#pop").contains(document.activeElement)) document.getElementById(at)?.focus({ preventScroll: true });
    if (memo.fresh && I && tab === "change") countUp();
    memo.fresh = false;
  }
  const go = (to) => { tab = to; noting = false; swap(draw); scrollTo(0, 0); $("#main").focus({ preventScroll: true }); };
  const lineAt = (i) => eng(live()).pages(today()).pages.find((p) => p.question === S.q).lines[i];
  const log = (who, did, more = {}) => S.draft.trail.push({ who, did, at: new Date().toISOString(), ...more });
  const begin = (b, exception) => {
    if (S.role !== "maker") { say("Only the maker writes changes. Switch role in the top bar."); return; }
    if (S.draft) { say("Finish or discard the change in progress first."); go("change"); return; }
    start(lineAt(b.dataset.i), exception); keep(); go("change");
  };

  const DO = {
    tab: (b) => go(b.dataset.tab),
    open: (b) => { S.q = b.dataset.q; keep(); swap(draw); },
    hist: (b) => { if (hist.has(b.dataset.id)) hist.delete(b.dataset.id); else hist.add(b.dataset.id); draw(); },
    today: () => { S.asOf = null; keep(); swap(draw); },
    asof: (b) => { S.asOf = b.dataset.day === today() ? null : b.dataset.day; if (b.dataset.q) S.q = b.dataset.q; keep(); go("book"); },
    change: (b) => begin(b, false),
    except: (b) => begin(b, true),
    mode: (b) => { S.draft.who[b.dataset.i].mode = b.dataset.m; S.person = null; keep(); draw(); },
    cond: () => { const d = S.draft, free = WHO.find((f) => !d.who.some((w) => w.fact === f)); d.who.push({ fact: free, mode: "in", values: [] }); keep(); draw(); },
    uncond: (b) => { S.draft.who.splice(b.dataset.i, 1); S.person = null; keep(); draw(); },
    setv: (b) => { S.draft.values[b.dataset.field] = b.dataset.v === "true"; S.person = null; keep(); draw(); },
    bump: (b) => { const d = S.draft, f = b.dataset.field, now = Number($(`#v-${CSS.escape(f)}`).value.replace(/,/g, "")) || 0; d.values[f] = Math.max(0, now + Number(b.dataset.by)); S.person = null; keep(); draw(); },
    discard: () => { S.draft = null; keep(); go("book"); say("Change discarded"); },
    role: (b) => { S.role = b.dataset.r; noting = false; keep(); swap(draw); },
    send: () => { compute(); if (!ready()) { draw(); return; } S.draft.state = "review"; log("maker", "Sent to the checker"); keep(); swap(draw); say("Sent. It waits for a checker."); },
    take: () => { S.draft.state = "draft"; log("maker", "Took it back"); keep(); swap(draw); },
    tonote: () => { noting = true; draw(); $("#note")?.focus(); },
    nonote: () => { noting = false; draw(); },
    back: () => { if (note.trim().length < 5) { say("Write a short note for the maker first."); $("#note")?.focus(); return; } S.draft.state = "back"; log("checker", "Sent back", { note: note.trim() }); note = ""; noting = false; keep(); swap(draw); say("Sent back to the maker."); },
    approve: () => {
      compute(); if (!ready()) { draw(); return; }
      const d = S.draft, t = headline(); log("checker", "Approved and released");
      S.releases.push({ title: `${I.q.title}${d.ruleId ? "" : `, for ${low(R.card.who)}`}`, was: `${t.label}: ${t.was}`, now: t.now, from: d.from, why: d.why.trim(), q: d.q, live: R.after, trail: d.trail });
      S.q = d.q; S.draft = null; hist.add(R.card.ruleId); keep(); go("book"); say(`Released. Every app says “${t.now}” from ${nice(d.from)}.`);
    },
    roll: () => {
      if (S.role !== "checker") { say("Only the checker can roll back. Switch role in the top bar."); return; }
      const last = S.releases.at(-1), before = S.releases.at(-2)?.live ?? SEEDS.at(-1).live;
      S.releases.push({ title: `Rolled back: ${last.title}`, was: last.now, now: last.was ?? "As it was before", from: today(), why: "", q: last.q, live: before, trail: [{ who: "checker", did: "Rolled back", at: new Date().toISOString() }] });
      keep(); swap(draw); say("Rolled back. The earlier rules are live again.");
    },
  };

  // A field that changes when focus leaves it must not swallow the click that took the focus away.
  let down = false, dirty = false, typing = 0;
  const settle = () => { if (dirty) { dirty = false; draw(); } };
  addEventListener("pointerdown", (e) => { down = true; if (pop && !$("#pop").contains(e.target) && !e.target.closest(`[data-pop="${pop.id}"]`)) shut(false); }, true);
  addEventListener("pointerup", () => { setTimeout(() => { down = false; settle(); }, 0); });
  addEventListener("click", (e) => {
    const t = e.target;
    if ($("#pop").contains(t)) {
      const o = t.closest("[data-opt]"), day = t.closest("[data-day]"), cal = t.closest("[data-cal]");
      if (o && o.getAttribute("aria-disabled") !== "true") choose(pop.list[o.dataset.opt].value);
      else if (day && !day.disabled) choose(day.dataset.day);
      else if (cal) { const [y, m] = pop.month.split("-").map(Number), d = new Date(Date.UTC(y, m - 1 + Number(cal.dataset.cal), 1)); pop.month = d.toISOString().slice(0, 7); pop.day = `${pop.month}-01`; fill(); $(`[data-cal="${cal.dataset.cal}"]`)?.focus(); }
      else if (t.closest("[data-popdone]")) shut();
      return;
    }
    const p = t.closest("[data-pop]");
    if (p && !p.disabled) { if (pop?.id === p.dataset.pop) shut(); else { shut(false); open(p.dataset.pop); } return; }
    const b = t.closest("[data-do]");
    if (b && !b.disabled) { dirty = false; DO[b.dataset.do](b); }
  });
  addEventListener("keydown", (e) => {
    if (!pop) {
      if (e.key === "Enter" && e.target.id === "note") DO.back();
      else if (e.key === "Enter" && e.target.matches?.(".numf input, input.txt")) e.target.blur();
      else if ((e.key === "ArrowDown" || e.key === "ArrowUp") && e.target.matches?.("[data-pop]")) { e.preventDefault(); open(e.target.dataset.pop); }
      return;
    }
    const c = ctl.get(pop.id);
    if (e.key === "Escape") { e.preventDefault(); shut(); return; }
    if (e.key === "Tab") { shut(); return; }
    if (c.kind === "date") {
      const by = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7, PageUp: -30, PageDown: 30 }[e.key];
      if (!by || !e.target.matches?.("[data-day]")) return;
      e.preventDefault(); const next = plus(e.target.dataset.day, by);
      if (c.min && next < c.min) return;
      pop.day = next; if (next.slice(0, 7) !== pop.month) pop.month = next.slice(0, 7); fill();
      return;
    }
    const move = (to) => { e.preventDefault(); const n = pop.list.length; if (!n) return; let i = to; for (let k = 0; k < n && pop.list[(i + n) % n].disabled; k++) i += to >= pop.at ? 1 : -1; pop.at = (i + n) % n; fill(false); $(".pop-o.at")?.scrollIntoView({ block: "nearest" }); };
    if (e.key === "ArrowDown") move(pop.at + 1);
    else if (e.key === "ArrowUp") move(pop.at - 1);
    else if (e.key === "Home") move(0);
    else if (e.key === "End") move(pop.list.length - 1);
    else if (e.key === "Enter" || (e.key === " " && e.target.id !== "pop-q")) { e.preventDefault(); const o = pop.list[pop.at]; if (o && !o.disabled) choose(o.value); }
    else if (e.key.length === 1 && e.target.id !== "pop-q") { const i = pop.list.findIndex((o) => o.label.toLowerCase().startsWith(e.key.toLowerCase())); if (i >= 0) move(i); }
  });
  addEventListener("input", (e) => {
    const t = e.target;
    if (t.id === "pop-q") { pop.q = t.value; pop.at = 0; const at = t.selectionStart; fill(); $("#pop-q").setSelectionRange(at, at); }
    else if (t.id === "find") { find = t.value; const l = live(); $("#plist").innerHTML = plist(eng(l).pages(S.asOf ?? today()).pages, l); }
    else if (t.id === "note") note = t.value;
    else if (t.id === "why" && S.draft) {
      S.draft.why = t.value; keep(); clearTimeout(typing);
      // Only what depends on the reason is redrawn, so typing is never interrupted.
      typing = setTimeout(() => { if (down || !S.draft) return; ctl.delete("place"); ctl.delete("level"); compute(); $("#live").innerHTML = liveHTML(); $("#impact").innerHTML = impactHTML(); $("#flow").innerHTML = flowHTML(); const send = $("#send"); if (send) { send.disabled = !ready(); $("#dock-p").textContent = R.problems.length ? "Fix what the engine refuses first." : R.missing[0] ?? "Ready. Nothing changes until a checker approves."; } memo.fresh = false; }, 280);
    }
  });
  addEventListener("change", (e) => {
    const t = e.target, d = S.draft;
    if (!d || !t.dataset.field) return;
    const type = t.dataset.type, raw = t.value.trim().replace(type === "number" || type === "money" ? /,/g : /^$/, "");
    const value = raw === "" ? null : type === "number" || type === "money" ? (Number.isFinite(Number(raw)) ? Math.max(0, Number(raw)) : d.values[t.dataset.field]) : type === "steps" ? raw.split(",").map((x) => x.trim()).filter(Boolean) : raw;
    d.values[t.dataset.field] = value; S.person = null; keep();
    if (down) dirty = true; else draw();
  });
  addEventListener("scroll", () => { if (pop) place(); }, true);
  addEventListener("resize", () => { if (pop) shut(false); chrome(); });
  document.fonts?.ready.then(chrome);
  draw(true);
}
