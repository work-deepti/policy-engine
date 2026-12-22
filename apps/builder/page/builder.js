// The page: draws the board, the people and the cards from one state, and
// turns drags, taps and keys into changes to the draft. All policy logic is
// in model.js and the engine.
{
  const S = window.SCENARIO, M = window.PolicyModel(window.PolicyEngine, S);
  const $ = (s) => document.querySelector(s);
  const esc = (x) => String(x).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const copy = (x) => JSON.parse(JSON.stringify(x));
  const pad = (n) => String(n).padStart(2, "0"), iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const nice = (day) => { const [y, m, d] = day.split("-").map(Number); return `${d} ${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][m - 1]} ${y}`; };
  const now = new Date(), TODAY = iso(now), NEXT = iso(new Date(now.getFullYear(), now.getMonth() + 1, 1));
  const X = '<span class="ms" aria-hidden="true">close</span>', TICK = '<span class="ms" aria-hidden="true">check_circle</span>', BANG = '<span class="ms" aria-hidden="true">error</span>';
  // Rule colours on the Night board. Marigold is left out: Orbit keeps it for the logo dot and "now".
  const TINTS = ["#8FD0FA", "#F4B3CB", "#8EDDD0", "#9AA5FF", "#FFFFFF", "#D3B0F7", "#E8D9B8"].map((c) => [c, "#01044B"]);
  const icon = (name) => `<span class="ms" aria-hidden="true">${name}</span>`;

  // --- State ---
  const fresh = () => ({ draft: copy(S.draft), people: copy(S.people), order: [...S.order], from: NEXT });
  const KEY = "policy-builder-1";
  let D = fresh(), ui = { topic: S.topics[0].id, setting: S.topics[0].settings[0].id, after: true, pick: null, open: null, held: null };
  const past = [], future = [];
  const usable = (d) => d && Array.isArray(d.draft) && d.draft.every((c) => c.id && c.who && c.set) && d.people?.length === S.people.length && Array.isArray(d.order) && d.from > TODAY;
  /** Drafts saved before verticals and departments: what was called a division was a vertical. */
  function modern(d) {
    if (!d || !Array.isArray(d.draft) || !Array.isArray(d.order)) return d;
    // Settings that are gone (the first samples had one the company doesn't use), and the rules left empty by it.
    if (d.draft.some((c) => Object.keys(c.set ?? {}).some((k) => !M.settings.has(k)))) {
      for (const c of d.draft) for (const k of Object.keys(c.set ?? {})) if (!M.settings.has(k)) { delete c.set[k]; c.gone = true; }
      d.draft = d.draft.filter((c) => !c.gone || c.base || (Object.keys(c.set).length && c.id !== "WD-4"));
      for (const c of d.draft) delete c.gone;
      d.draft.push(...copy(S.live.filter((c) => c.who.department.length && !d.draft.some((x) => x.id === c.id))));
    }
    if (d.order.includes("vertical")) return d;
    for (const c of d.draft) { const was = c.who?.division ?? []; c.who = { ...Object.fromEntries(M.FACTS.map((f) => [f, []])), ...c.who, vertical: was.map((v) => (v === "OPS" ? "MFG" : v)), division: [] }; }
    d.draft.push(...copy(S.live.filter((c) => (c.who.division.length || c.who.department.length) && !d.draft.some((x) => x.id === c.id))));
    d.order = d.order[0] === "level" ? ["level", ...S.order.filter((f) => f !== "level")] : [...S.order];
    d.people = d.people?.map((p) => (p.place === "DE" ? { ...p, place: S.people.at(-1).place } : p));
    return d;
  }
  const recall = () => { try { const d = modern(JSON.parse(localStorage.getItem(KEY))); if (usable(d)) D = d; } catch { /* start fresh */ } };
  const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(D)); } catch { /* this visit only */ } };
  function change(fn, said) {
    const was = JSON.stringify(D);
    fn();
    if (JSON.stringify(D) !== was) { past.push(was); if (past.length > 80) past.shift(); future.length = 0; keep(); }
    ui.after = true;
    if (said) say(said, true);
    draw();
  }
  function step(from, to) { if (!from.length) return; to.push(JSON.stringify(D)); D = JSON.parse(from.pop()); keep(); ui.pick = null; ui.open = null; draw(); }
  let hush;
  const say = (t, undo = false) => { const el = $("#say"); el.textContent = t; if (undo) el.insertAdjacentHTML("beforeend", '<button data-act="undo" id="toast-undo">Undo</button>'); el.classList.add("on"); clearTimeout(hush); hush = setTimeout(() => el.classList.remove("on"), undo ? 5000 : 2600); };

  const topic = () => M.topics.get(ui.topic), setting = () => M.settings.get(ui.setting);
  const cards = () => D.draft.filter((c) => c.topic === ui.topic), liveCards = () => S.live.filter((c) => c.topic === ui.topic);
  const card = (id) => D.draft.find((c) => c.id === id);
  const place = (id) => S.places.find((p) => p.id === id), level = (id) => S.levels.find((l) => l.id === id);
  const tint = (id) => { const list = [...new Set([...S.live, ...D.draft].filter((c) => c.topic === ui.topic && !c.base).map((c) => c.id))]; const i = list.indexOf(id); return i < 0 ? null : TINTS[i % TINTS.length]; };
  const tintCss = (id) => { const t = tint(id); return t ? `--t:${t[0]};--tk:${t[1]}` : ""; };
  const nameOfPerson = (p) => `${level(p.level).name}, ${place(p.place).name}`;
  const blank = () => Object.fromEntries(M.FACTS.map((f) => [f, []]));
  const factOf = (p) => M.factsOf({ place: p.id })[p.by];
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

  // Everything worked out from the state, once per draw.
  let W;
  function work() {
    const rules = M.compile(liveCards(), cards(), D.from), before = M.compile(liveCards(), liveCards(), D.from);
    const at = (c, after) => (after ? M.answers(ui.topic, rules, cards(), c, D.from, D.order) : M.answers(ui.topic, before, liveCards(), c, TODAY, S.order));
    W = { rules, before, at, clashes: M.clashes(rules, cards(), D.order, D.from), map: M.cells.map((c) => ({ ...c, now: at(c, false), then: at(c, true) })) };
  }
  const clashAt = (c, sid) => W.clashes.find((k) => k.over.includes(sid) && k.people.some((x) => x.place === c.place && x.level === c.level));

  // --- Editing ---
  function nextId(t) { const code = M.topics.get(t).code; return `${code}-${Math.max(0, ...[...S.live, ...D.draft].filter((c) => c.topic === t).map((c) => Number(c.id.split("-")[1]))) + 1}`; }
  /** Puts a setting on the card for exactly these people, making the card if there is none. */
  function put(who, sid, x) {
    const wide = M.everyone(who);
    let c = cards().find((k) => M.sameWho(k.who, who) && !!k.base === (wide && x.how === "set"));
    if (!c) { c = { id: nextId(ui.topic), topic: ui.topic, who: copy(who), set: {}, reason: "" }; D.draft.push(c); }
    c.set[sid] = copy(x);
    return c;
  }
  const usual = (sid) => copy(cards().find((c) => c.base).set[sid].value);
  /** Rows and columns painted on the board, as the fewest sentences that say the same. */
  function whosFrom(places, levels) {
    const L = levels.length === S.levels.length ? [] : S.levels.filter((l) => levels.includes(l.id)).map((l) => l.id);
    if (places.length === S.places.length) return [{ ...blank(), level: L }];
    const out = [], left = new Set(places);
    const units = S.units.filter((u) => S.places.filter((p) => p.unit === u.id).every((p) => left.has(p.id)) && S.places.filter((p) => p.unit === u.id).length > 1).map((u) => u.id);
    if (units.length) { out.push({ ...blank(), businessUnit: units, level: L }); for (const p of S.places) if (units.includes(p.unit)) left.delete(p.id); }
    // A whole vertical already has its departments in it.
    for (const p of S.places) if (p.by === "vertical" && left.has(p.id)) for (const q of S.places) if (q !== p && q.vertical === p.vertical) left.delete(q.id);
    for (const by of ["locationId", "department", "vertical"]) {
      const v = S.places.filter((p) => left.has(p.id) && p.by === by).map(factOf);
      if (v.length) out.push({ ...blank(), [by]: v, level: L });
    }
    return out;
  }
  const picked = (c) => ui.pick?.whos.some((w) => M.matches(w, M.factsOf(c)));
  function pick(whos, person = null, scope = null) {
    const first = M.cells.find((c) => whos.some((w) => M.matches(w, M.factsOf(c))));
    const v = person ? W.at(person, true)[ui.setting].value : W.at(first, true)[ui.setting].value;
    ui.pick = { whos, person: person?.id ?? null, scope, how: "set", value: copy(v ?? usual(ui.setting)) };
    ui.open = null;
  }
  function scopesFor(p) {
    const at = place(p.place), here = { [at.by]: [factOf(at)] }, lv = level(p.level);
    const prep = at.by === "locationId" ? "at" : "in", name = M.nameIn(at.by, factOf(at));
    const wider = at.by === "department" ? ["division", "vertical"] : [];
    return [
      [`Only ${lv.plural} ${prep} ${name}`, { ...blank(), ...here, level: [lv.id] }],
      [`All ${lv.plural}`, { ...blank(), level: [lv.id] }],
      [`Everyone ${prep} ${name}`, { ...blank(), ...here }],
      ...wider.map((f) => [`Everyone in ${M.nameIn(f, at[f])}`, { ...blank(), [f]: [at[f]] }]),
      [`All of ${at.unit}`, { ...blank(), businessUnit: [at.unit] }],
      ["Everyone", blank()],
    ];
  }

  // Values are edited in the composer ("pick") or on a card ("TR-2:hotel").
  const target = (key) => { if (key === "pick") return { s: setting(), x: ui.pick }; const [c, sid] = key.split(":"); return { s: M.settings.get(sid), x: card(c).set[sid] }; };
  function setValue(key, value) { const go = () => { target(key).x.value = value; }; if (key === "pick") { go(); draw(); } else change(go); }
  function editor(key) {
    const { s, x } = target(key), k = esc(key);
    const hows = s.type === "money" || s.type === "number" ? [["set", "Exactly"], ["atMost", "Never more than"], ["atLeast", "Never less than"]] : null;
    const base = key !== "pick" && card(key.split(":")[0]).base;
    const how = hows && !base ? `<div class="seg" role="group" aria-label="How it applies">${hows.map(([h, n]) => `<button data-act="how" data-key="${k}" data-v="${h}" id="how-${k}-${h}" aria-pressed="${x.how === h}">${n}</button>`).join("")}</div>` : "";
    if (hows) return `${how}<div class="num"><button data-act="less" data-key="${k}" id="less-${k}" aria-label="Less">−</button><input id="in-${k}" data-key="${k}" inputmode="numeric" aria-label="${esc(s.name)}" value="${s.type === "money" ? Number(x.value).toLocaleString("en-IN") : x.value}"><button data-act="more" data-key="${k}" id="more-${k}" aria-label="More">+</button><span>${s.type === "money" ? "₹" : esc(s.unit[1])}</span></div>`;
    if (s.type === "choice") return `<div class="seg" role="group" aria-label="${esc(s.name)}">${s.choices.map((c) => `<button data-act="choose" data-key="${k}" data-v="${c.id}" id="ch-${k}-${c.id}" aria-pressed="${x.value === c.id}">${esc(c.name)}</button>`).join("")}</div>`;
    return `<div class="lane zone" data-drop="lane:${k}">${x.value.map((id, i) => `${i ? '<span class="ms to" aria-hidden="true">arrow_forward</span>' : ""}<span class="block" data-drag="lane:${k}:${i}">${esc(M.steps.get(id).name)}<button class="x" data-act="unstep" data-key="${k}" data-v="${i}" aria-label="Remove ${esc(M.steps.get(id).name)}">${X}</button></span>`).join("")}${x.value.length ? "" : "<em>Drop an approver here</em>"}</div>
      <div class="seg" role="group" aria-label="Add an approver">${S.steps.filter((t) => !x.value.includes(t.id)).map((t) => `<button data-act="addstep" data-key="${k}" data-v="${t.id}" id="add-${k}-${t.id}">+ ${esc(t.name)}</button>`).join("")}</div>`;
  }

  // --- Drawing ---
  function drawTop() {
    $("#topics").innerHTML = S.topics.map((t) => `<button id="t-${t.id}" data-act="topic" data-v="${t.id}" aria-current="${t.id === ui.topic}">${icon(t.icon)}<b>${esc(t.name)}</b>${changesIn(t.id).length ? '<i title="Has changes"></i>' : ""}</button>`).join("");
    $("#undo").disabled = !past.length; $("#redo").disabled = !future.length;
    const n = S.topics.reduce((a, t) => a + changesIn(t.id).length, 0);
    $("#review").textContent = n ? `Review ${n} change${n > 1 ? "s" : ""}` : "No changes yet";
    $("#review").disabled = !n;
    $("#settings").innerHTML = topic().settings.map((s) => `<button id="s-${s.id}" data-act="setting" data-v="${s.id}" aria-pressed="${s.id === ui.setting}">${esc(s.name)}</button>`).join("");
    $("#when").innerHTML = `<button id="w-now" data-act="when" data-v="" aria-pressed="${!ui.after}">Today</button><button id="w-then" data-act="when" data-v="1" aria-pressed="${ui.after}">From ${nice(D.from)}</button>`;
  }
  function drawPeople() {
    $("#people").innerHTML = D.people.map((p) => {
      const now = W.at(p, false), then = W.at(p, true), moved = !same(p, S.people.find((x) => x.id === p.id));
      const rows = topic().settings.map((s) => {
        const a = now[s.id].value, b = then[s.id].value, v = ui.after ? b : a, clash = ui.after && clashAt(p, s.id);
        const shown = clash ? "Rules clash" : `${ui.after && !same(a, b) ? `<s>${esc(M.words(s, a))}</s>` : ""}${esc(M.words(s, v))}`;
        const long = s.type === "steps" || M.words(s, v).length > 18;
        return `<button class="line${long ? " long" : ""}" id="pl-${p.id}-${s.id}" data-act="setting" data-v="${s.id}" aria-expanded="${s.id === ui.setting}"><span class="k">${esc(s.name)}</span><span class="v">${shown}</span></button>${s.id === ui.setting ? why(p, s, clash) : ""}`;
      }).join("");
      return `<article class="person paper"><div class="top"><span class="token ${p.id}" data-drag="person:${p.id}" title="Drag onto the board to move">${p.level}</span><div><h2>${esc(nameOfPerson(p))}</h2><p>${p.place && place(p.place).unit}, ${esc(M.unitName(place(p.place).unit))}</p></div></div>
        ${moved ? `<button class="link" data-act="back" data-v="${p.id}" id="back-${p.id}">Move back to ${esc(nameOfPerson(S.people.find((x) => x.id === p.id)))}</button>` : ""}<div style="margin-top:12px">${rows}</div></article>`;
    }).join("");
  }
  function why(p, s, clash) {
    const list = ui.after ? cards() : liveCards(), rules = ui.after ? W.rules : W.before;
    const got = M.stack(s, rules, list, p, ui.after ? D.from : TODAY, ui.after ? D.order : S.order), win = W.at(p, ui.after)[s.id];
    const li = (id, limit) => { const c = list.find((k) => k.id === id), x = c.set[s.id], won = !clash && win.card === id; return `<li class="${won ? "won" : ""}${limit ? " limit" : ""}${limit || s.type !== "money" ? " long" : ""}" style="${won ? tintCss(id) : ""}"><b>${esc(M.whoWords(c.who))}</b><span>${limit ? M.HOW[x.how] : ""}${esc(M.words(s, x.value, s.type === "choice"))}</span></li>`; };
    const n = got.lines.length + got.limits.length;
    return `<div class="why"><h3>${clash ? "Two rules clash. Choose one on the right." : win.held ? "A limit always holds" : n > 1 ? "Most specific wins" : "Only one rule applies"}</h3><ol>${got.limits.map((id) => li(id, true)).join("")}${got.lines.map((id) => li(id, false)).join("")}</ol><button class="main" data-act="from" data-v="${p.id}" id="from-${p.id}">Change this rule</button></div>`;
  }
  function drawMap() {
    const s = setting(), units = S.units.map((u) => ({ ...u, n: S.places.filter((p) => p.unit === u.id).length }));
    $("#map").style.setProperty("--n", S.places.length);
    $("#map").innerHTML = `<span></span>${units.map((u) => `<button class="unit" id="u-${u.id}" style="grid-column:span ${u.n}" data-act="unit" data-v="${u.id}" title="Pick all of ${u.id}, ${esc(u.name)}">${u.id}<small>${esc(u.short ?? u.name)}</small></button>`).join("")}
      <span></span>${S.places.map((p) => `<button class="place" id="p-${p.id}" data-act="place" data-v="${p.id}">${esc(p.short)}</button>`).join("")}
      ${S.levels.map((l) => `<button class="level" id="l-${l.id}" data-act="level" data-v="${l.id}" title="${esc(l.plural)}" aria-label="${esc(l.plural)}">${l.id}</button>${S.places.map((p) => {
        const c = W.map.find((x) => x.place === p.id && x.level === l.id), got = (ui.after ? c.then : c.now)[s.id], clash = ui.after && clashAt(c, s.id), changed = ui.after && !same(c.now[s.id].value, c.then[s.id].value);
        const on = picked(c), who = D.people.filter((x) => x.place === p.id && x.level === l.id);
        const text = clash ? "Clash" : M.words(s, on && ui.pick.how === "set" ? ui.pick.value : got.value, true);
        return `<div role="button" tabindex="0" class="cell${on ? " pick" : ""}${changed && !clash ? " new" : ""}${clash ? " clash" : ""}" id="c-${p.id}-${l.id}" data-cell="${p.id}:${l.id}" data-drop="cell:${p.id}:${l.id}" style="${clash ? "" : tintCss(got.card)};display:grid;place-items:center" aria-label="${esc(`${l.plural}, ${p.name}: ${text}`)}">${esc(text)}${who.map((x) => `<span class="token ${x.id}" data-drag="person:${x.id}" title="${esc(nameOfPerson(x))}">${x.level}</span>`).join("")}</div>`;
      }).join("")}`).join("")}`;
  }
  function drawComposer() {
    const el = $("#composer"), P = ui.pick;
    if (!P) { el.innerHTML = `<div class="hint">${icon("select_all")}<span>Drag across the board to pick people, or click a level, a place or a business unit. Drag a round badge to see what someone gets after a transfer.</span></div>`; return; }
    const s = setting(), person = D.people.find((p) => p.id === P.person);
    el.innerHTML = `<div class="make paper"><h2>${P.whos.map((w) => esc(M.whoWords(w))).join("; and ")}</h2>
      ${person ? `<div class="scopes" role="group" aria-label="How wide">${scopesFor(person).map(([n], i) => `<button id="sc-${i}" data-act="scope" data-v="${i}" aria-pressed="${P.scope === i}">${esc(n)}</button>`).join("")}</div>` : ""}
      <div class="row"><b>${esc(s.name)}</b>${editor("pick")}</div>
      ${P.whos.length > 1 ? `<p class="note">This makes ${P.whos.length} rules, because business units, plants, verticals and departments are different facts.</p>` : ""}
      <div class="row"><button class="link" data-act="cancel" id="cancel">Cancel</button><button class="main" data-act="save" id="save"${s.type === "steps" && !P.value.length ? " disabled" : ""}>${P.whos.some((w) => cards().some((c) => M.sameWho(c.who, w) && c.set[s.id])) ? "Update the rule" : "Add to the draft"}</button></div></div>`;
  }
  function drawTray() {
    const b = (kind, v, name, cls = "") => `<button class="block ${cls}${ui.held === `${kind}:${v}` ? " held" : ""}" id="b-${kind.replace(":", "-")}-${v}" data-drag="${kind}:${v}" data-act="hold" data-v="${kind}:${v}">${esc(name)}</button>`;
    $("#tray").innerHTML = `<div class="kit"><span>Who</span>${S.units.map((u) => b("who:businessUnit", u.id, u.id)).join("")}${S.places.map((p) => b(`who:${p.by}`, factOf(p), p.block ?? p.short)).join("")}${(S.blocks ?? []).map(([f, id]) => b(`who:${f}`, id, M.nameIn(f, id))).join("")}</div>
      <div class="kit"><span>Level</span>${S.levels.map((l) => b("who:level", l.id, l.id)).join("")}</div>
      <div class="kit"><span>What</span>${topic().settings.map((s) => b("set", s.id, s.name, "what")).join("")}</div>`;
  }
  function drawRules() {
    const list = M.sorted(cards(), D.order), levelLast = D.order.at(-1) === "level", h = ui.held;
    const can = (kind) => (h?.startsWith(kind) ? " can" : "");
    $("#rules").innerHTML = `<div class="ruletop"><div><h2>${esc(topic().name)} rules</h2><p>Most specific at the top. The top one that fits wins.</p></div>
        <div class="order" role="group" aria-label="When a place rule and a level rule both fit"><span>If both fit</span><button id="o-l" data-act="order" data-v="level" aria-pressed="${levelLast}">Level wins</button><button id="o-p" data-act="order" data-v="place" aria-pressed="${!levelLast}">Place wins</button></div></div>
      <button class="newrule zone${can("who")}" data-drop="new" id="new">${h?.startsWith("who") ? "Put it here to start a rule" : "Drop a Who or Level block here to start a rule"}</button>
      ${list.map((c) => {
        const was = S.live.find((x) => x.id === c.id), state = !was ? "New" : same(was, c) ? "" : "Changed";
        const hit = M.cells.filter((x) => M.matches(c.who, M.factsOf(x))).length;
        const wins = W.map.some((m) => Object.values(m.then).some((a) => a.card === c.id));
        const mineOpen = ui.open === c.id || ui.open?.startsWith(`${c.id}:`);
        const mine = W.clashes.filter((k) => k.people.length && (k.a === c.id));
        const chips = M.FACTS.flatMap((f) => (c.who[f] ?? []).map((v) => `<span class="chip">${esc(f === "businessUnit" ? v : M.nameIn(f, v))}<button class="x" data-act="unwho" data-key="${c.id}" data-v="${f}:${v}" aria-label="Remove ${esc(v)}">${X}</button></span>`)).join("");
        const tiles = topic().settings.filter((s) => c.set[s.id]).map((s) => { const x = c.set[s.id], key = `${c.id}:${s.id}`, open = ui.open === key; return `<div class="tile${s.type === "steps" || M.words(s, x.value).length + M.HOW[x.how].length > 17 ? " long" : ""}"><span class="k">${esc(s.name)}</span><button class="v" data-act="open" data-v="${key}" id="e-${key}" aria-expanded="${open}">${M.HOW[x.how]}${esc(M.words(s, x.value))}</button>${c.base ? "<span></span>" : `<button class="x" data-act="unset" data-key="${key}" aria-label="Remove ${esc(s.name)}">${X}</button>`}${open ? `<div class="edit">${editor(key)}</div>` : ""}</div>`; }).join("");
        return `<article class="card paper zone${c.base ? can("set") && "" : can("who") || can("set")}" data-card="${c.id}" data-drop="card:${c.id}" style="${tintCss(c.id)}"><div class="cap"><i></i><h3><button data-act="unfold" data-v="${c.id}" id="h-${c.id}" aria-expanded="${!!mineOpen}">${esc(M.whoWords(c.who))}</button></h3>${state ? `<span class="tag">${state}</span>` : ""}${c.base ? "" : `<button class="x" data-act="drop" data-v="${c.id}" id="x-${c.id}" aria-label="Remove this rule">${X}</button>`}</div>
          ${chips && (mineOpen || !tiles) ? `<div class="chips">${chips}</div>` : ""}${tiles || '<p class="quiet">Drop a What block here to say what they get.</p>'}
          ${mineOpen ? `<label>Reason people see<textarea id="why-${c.id}" data-reason="${c.id}" maxlength="200" placeholder="Why this group is different">${esc(c.reason ?? "")}</textarea></label>` : ""}
          ${mine.map((k) => { const o = k.a === c.id ? k.b : k.a; return `<div class="warn">This and “${esc(M.whoWords(card(o).who))}” both set ${esc(M.and(k.over.map((x) => M.settings.get(x).name.toLowerCase())))} for the same people. Which wins?<br><button data-act="beat" data-key="${c.id}" data-v="${o}">${esc(M.whoWords(c.who))}</button><button data-act="beat" data-key="${o}" data-v="${c.id}">${esc(M.whoWords(card(o).who))}</button></div>`; }).join("")}
          ${!hit ? '<p class="quiet">No one matches all of this.</p>' : tiles && !wins && !mine.length ? '<p class="quiet">Never used: a more specific rule always wins.</p>' : ""}</article>`;
      }).join("")}`;
  }
  function draw() {
    const id = document.activeElement?.id, inSheet = $("#sheet").open, x = $(".scroll").scrollLeft;
    work(); drawTop(); drawPeople(); drawMap(); drawComposer(); drawTray(); drawRules();
    $(".scroll").scrollLeft = x;
    if (id && !inSheet) document.getElementById(id)?.focus({ preventScroll: true });
  }

  // --- Review ---
  function changesIn(t) {
    const live = S.live.filter((c) => c.topic === t), draft = D.draft.filter((c) => c.topic === t && Object.keys(c.set).length);
    const list = (c) => M.and(Object.entries(c.set).map(([k, x]) => { const s = M.settings.get(k); return `${s.name.toLowerCase()}${s.type === "steps" ? ":" : ""} ${M.HOW[x.how]}${M.words(s, x.value)}`; }));
    const out = [];
    for (const c of draft) {
      const was = live.find((x) => x.id === c.id);
      if (!was) out.push({ kind: "New", text: `${M.whoWords(c.who)}: ${list(c)}.` });
      else if (!same(was, c)) out.push({ kind: "Changed", text: `${M.whoWords(c.who)}: ${list(c)}.${M.sameWho(was.who, c.who) ? (same(was.set, c.set) ? "" : ` It was ${list(was)}.`) : ` It was for ${M.whoWords(was.who).replace(/^Everyone/, "everyone")}.`}` });
    }
    for (const was of live) if (!draft.some((c) => c.id === was.id)) out.push({ kind: "Removed", text: `${M.whoWords(was.who)}: ${list(was)}.` });
    return out;
  }
  function review() {
    const full = D.draft.filter((c) => Object.keys(c.set).length);
    const rules = M.compile(S.live, full, D.from), before = M.compile(S.live, S.live, D.from);
    const clash = M.clashes(rules, full, D.order, D.from).filter((k) => k.people.length), found = M.problems(rules, D.order);
    const ok = !found.length;
    const words = clash.length ? clash.map((k) => { const t = M.topics.get(card(k.a).topic); return `${t.name}: “${M.whoWords(card(k.a).who)}” and “${M.whoWords(card(k.b).who)}” clash. Open ${t.name} and choose which wins.`; }) : found;
    const each = (c, fn) => S.topics.flatMap((t) => { const a = M.answers(t.id, before, S.live, c, TODAY, S.order), b = M.answers(t.id, rules, full, c, D.from, D.order); return t.settings.filter((s) => !same(a[s.id].value, b[s.id].value)).map((s) => fn(s, a[s.id].value, b[s.id].value)); });
    const touched = M.cells.filter((c) => each(c, () => 1).length).length;
    $("#sheet").innerHTML = `<div class="sheet"><header><h2 id="sheet-title">What will change</h2><button class="icon" data-act="close" aria-label="Close">${X}</button></header>
      <ul style="margin-top:16px">${S.topics.flatMap((t) => changesIn(t.id).map((c) => `<li><b>${c.kind}</b><span>${esc(t.name)}. ${esc(c.text)}</span></li>`)).join("")}</ul>
      <h3>Your two people, from ${nice(D.from)}</h3>
      <div class="two">${D.people.map((p) => `<div><h4>${esc(nameOfPerson(p))}</h4>${each(p, (s, a, b) => `<p>${esc(s.name)}: <s>${esc(M.words(s, a))}</s> <b>${esc(M.words(s, b))}</b></p>`).join("") || "<p>Nothing changes.</p>"}</div>`).join("")}</div>
      <h3>What the engine checked</h3>
      <ul>${ok ? ["Everyone at every level and place gets an answer.", "No two rules clash.", `Answers change for ${touched} of the ${M.cells.length} groups on the board; answers for days before ${nice(D.from)} stay as they were.`].map((t) => `<li>${TICK}<span>${t}</span></li>`).join("") : words.map((t) => `<li class="bad">${BANG}<span>${esc(t)}</span></li>`).join("")}</ul>
      <div class="row"><label>Starts on<input type="date" id="from" min="${nextDay(TODAY)}" value="${D.from}"></label><button class="link" data-act="reset" id="reset">Start over</button><button class="main" data-act="export" id="export"${ok ? "" : " disabled"}>Copy rules file</button></div>
      <p class="note">Nothing goes live from here. The file goes to the policy service, where a second person approves it.</p></div>`;
    if (!$("#sheet").open) $("#sheet").showModal();
  }
  const nextDay = (d) => { const [y, m, n] = d.split("-").map(Number); return iso(new Date(y, m - 1, n + 1)); };

  // --- Blocks: what happens when one lands ---
  function land(block, zone, index = null) {
    const [kind, ...b] = block.split(":"), [where, ...z] = zone.split(":");
    if (kind === "person" && where === "cell") return change(() => { Object.assign(D.people.find((p) => p.id === b[0]), { place: z[0], level: z[1] }); ui.pick = null; }, `Now a ${level(z[1]).name}, ${place(z[0]).name}`);
    if (kind === "who" && (where === "new" || where === "card")) return change(() => {
      let c = where === "card" ? card(z[0]) : null;
      if (!c || c.base) { c = { id: nextId(ui.topic), topic: ui.topic, who: blank(), set: {}, reason: "" }; D.draft.push(c); }
      const list = (c.who[b[0]] ??= []);
      if (!list.includes(b[1])) list.push(b[1]);
      ui.open = c.id; ui.pick = null;
    });
    if (kind === "set" && where === "card") return change(() => { const c = card(z[0]); if (!c.set[b[0]]) c.set[b[0]] = { how: "set", value: usual(b[0]) }; ui.open = `${c.id}:${b[0]}`; ui.setting = b[0]; ui.pick = null; });
    if (kind === "lane" && where === "lane") { const key = z.join(":"), from = Number(b.at(-1)); if (b.slice(0, -1).join(":") !== key) return; const v = [...target(key).x.value], [m] = v.splice(from, 1); v.splice(index > from ? index - 1 : index, 0, m); return setValue(key, v); }
  }
  const accepts = (block, zone) => { const k = block.split(":")[0], z = zone.split(":")[0]; return (k === "person" && z === "cell") || (k === "who" && (z === "new" || z === "card")) || (k === "set" && z === "card") || (k === "lane" && z === "lane" && zone.slice(5) === block.slice(5).replace(/:\d+$/, "")); };

  // --- Pointer: one drag for blocks, badges and approvers; one for painting ---
  let drag = null, paint = null, quiet = 0, anchor = null;
  const cellOf = (el) => el?.closest?.("[data-cell]")?.dataset.cell.split(":") ?? null;
  const box = (list, a, b) => { const i = list.findIndex((x) => x.id === a), j = list.findIndex((x) => x.id === b); return list.slice(Math.min(i, j), Math.max(i, j) + 1).map((x) => x.id); };
  const paintTo = (a, b) => { const P = box(S.places, a[0], b[0]), L = box(S.levels, a[1], b[1]); for (const el of document.querySelectorAll(".cell")) { const [p, l] = el.dataset.cell.split(":"); el.classList.toggle("pick", P.includes(p) && L.includes(l)); } return whosFrom(P, L); };
  addEventListener("pointerdown", (e) => {
    if (e.button) return;
    const d = e.target.closest("[data-drag]"), inner = e.target.closest("[data-act]");
    if (d && (!inner || inner === d)) { drag = { block: d.dataset.drag, el: d, x: e.clientX, y: e.clientY, on: false }; if (e.pointerType === "mouse") e.preventDefault(); return; }
    const c = cellOf(e.target);
    if (c && e.pointerType === "mouse" && !ui.held) { paint = { a: c, whos: paintTo(c, c) }; e.preventDefault(); }
  });
  addEventListener("pointermove", (e) => {
    if (paint) { const c = cellOf(document.elementFromPoint(e.clientX, e.clientY)); if (c) paint.whos = paintTo(paint.a, c); return; }
    if (!drag) return;
    if (!drag.on) {
      if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 6) return;
      drag.on = true; drag.ghost = drag.el.cloneNode(true); drag.ghost.removeAttribute("id"); drag.ghost.classList.add("ghost"); if (drag.el.closest(".lane")) drag.ghost.style.background = "#01044B";
      document.body.append(drag.ghost);
      for (const z of document.querySelectorAll("[data-drop]")) if (accepts(drag.block, z.dataset.drop) && !z.dataset.cell) z.classList.add("can");
    }
    drag.ghost.style.left = `${e.clientX}px`; drag.ghost.style.top = `${e.clientY}px`;
    drag.at = e; if (!drag.roll) roll();
    hover(e);
  });
  // Near the top or bottom edge the page keeps moving, so any rule can be reached.
  function roll() {
    if (!drag?.on) return;
    const y = drag.at.clientY, by = y > innerHeight - 70 ? 12 : y < 70 ? -12 : 0;
    // A block picked up near an edge doesn't move the page until it has left the edge.
    if (!by) drag.free = true;
    if (by && drag.free) { scrollBy(0, by); hover(drag.at); }
    drag.roll = requestAnimationFrame(roll);
  }
  function hover(e) {
    const z = document.elementFromPoint(e.clientX, e.clientY)?.closest("[data-drop]"), next = z && accepts(drag.block, z.dataset.drop) ? z : null;
    if (next !== drag.zone) { drag.zone?.classList.remove("over"); next?.classList.add("over"); drag.zone = next; }
  }
  function drop(e, off) {
    if (paint) { const p = paint; paint = null; quiet = Date.now(); if (off) return draw(); ui.after = true; pick(p.whos); return draw(); }
    if (!drag) return;
    const d = drag; drag = null;
    if (!d.on) return;
    quiet = Date.now(); d.ghost.remove();
    for (const z of document.querySelectorAll(".zone.can,.over")) z.classList.remove("over", ...(ui.held ? [] : ["can"]));
    if (off || !d.zone) return;
    const blocks = [...d.zone.querySelectorAll("[data-drag]")], i = blocks.findIndex((b) => { const r = b.getBoundingClientRect(); return e.clientY < r.top || (e.clientY <= r.bottom && e.clientX < r.left + r.width / 2); });
    land(d.block, d.zone.dataset.drop, i < 0 ? blocks.length : i);
  }
  addEventListener("pointerup", (e) => drop(e, false));
  addEventListener("pointercancel", (e) => drop(e, true));

  // --- Clicks, taps and keys ---
  const toggle = (what, v) => {
    const P = ui.pick?.grid ?? { places: [], levels: [] };
    const add = what === "unit" ? S.places.filter((p) => p.unit === v).map((p) => p.id) : [v], key = what === "level" ? "levels" : "places";
    const has = add.every((x) => P[key].includes(x)), next = { ...P, [key]: has ? P[key].filter((x) => !add.includes(x)) : [...new Set([...P[key], ...add])] };
    if (!next.places.length && !next.levels.length) { ui.pick = null; return; }
    pick(whosFrom(next.places.length ? next.places : S.places.map((p) => p.id), next.levels.length ? next.levels : S.levels.map((l) => l.id)));
    ui.pick.grid = next;
  };
  const acts = {
    topic: (v) => { ui.topic = v; ui.setting = M.topics.get(v).settings[0].id; ui.pick = null; ui.open = null; ui.held = null; draw(); },
    setting: (v) => { ui.setting = v; ui.pick = null; draw(); },
    when: (v) => { ui.after = !!v; ui.pick = null; draw(); },
    unit: (v) => { toggle("unit", v); draw(); }, place: (v) => { toggle("place", v); draw(); }, level: (v) => { toggle("level", v); draw(); },
    from: (v) => { const p = D.people.find((x) => x.id === v); ui.after = true; pick([scopesFor(p)[0][1]], p, 0); draw(); $("#composer").scrollIntoView({ block: "nearest", behavior: matchMedia("(prefers-reduced-motion:reduce)").matches ? "auto" : "smooth" }); },
    scope: (v) => { const p = D.people.find((x) => x.id === ui.pick.person); ui.pick.scope = Number(v); ui.pick.whos = [scopesFor(p)[v][1]]; draw(); },
    cancel: () => { ui.pick = null; draw(); },
    save: () => { const P = ui.pick, sid = ui.setting; ui.pick = null; change(() => { for (const w of P.whos) put(w, sid, { how: P.how, value: P.value }); }, `${M.settings.get(sid).name} set for ${P.whos.length > 1 ? "these people" : M.whoWords(P.whos[0]).replace(/^Everyone/, "everyone")}`); },
    how: (v, key) => { if (key === "pick") { ui.pick.how = v; draw(); } else change(() => { target(key).x.how = v; }); },
    choose: (v, key) => setValue(key, v),
    less: (_, key) => nudge(key, -1), more: (_, key) => nudge(key, 1),
    addstep: (v, key) => setValue(key, [...target(key).x.value, v]),
    unstep: (v, key) => { const list = target(key).x.value; if (list.length === 1 && key !== "pick") return say("Someone has to approve. Add another approver first."); setValue(key, list.filter((_, i) => i !== Number(v))); },
    open: (v) => { ui.open = ui.open === v ? null : v; ui.pick = null; ui.setting = v.split(":")[1]; draw(); },
    unfold: (v) => { ui.open = ui.open === v || ui.open?.startsWith(`${v}:`) ? null : v; ui.pick = null; draw(); },
    unset: (_, key) => change(() => { const [c, s] = key.split(":"); delete card(c).set[s]; if (ui.open === key) ui.open = null; }),
    unwho: (v, key) => { const c = card(key), [f, x] = v.split(":"); if (M.FACTS.reduce((n, k) => n + (c.who[k]?.length ?? 0), 0) === 1) return say("A rule needs at least one group. Remove the rule instead."); change(() => { c.who[f] = c.who[f].filter((y) => y !== x); }); },
    drop: (v) => { ui.open = null; change(() => { D.draft = D.draft.filter((c) => c.id !== v); for (const c of D.draft) if (c.beats) c.beats = c.beats.filter((b) => b !== v); }, "Rule removed from the draft"); },
    beat: (v, key) => change(() => { const c = card(key), o = card(v); c.beats = [...new Set([...(c.beats ?? []), v])]; if (o.beats) o.beats = o.beats.filter((b) => b !== key); }, "Settled"),
    order: (v) => change(() => { D.order = v === "level" ? copy(S.order) : ["level", ...S.order.filter((f) => f !== "level")]; }, v === "level" ? "A level rule now beats a place rule" : "A place rule now beats a level rule"),
    back: (v) => change(() => { Object.assign(D.people.find((p) => p.id === v), S.people.find((p) => p.id === v)); }),
    hold: (v) => { ui.held = ui.held === v ? null : v; draw(); if (ui.held) say(v.startsWith("who") ? "Now choose a rule, or the dashed box" : "Now choose a rule"); },
    undo: () => { step(past, future); $("#say").classList.remove("on"); },
    close: () => $("#sheet").close(),
    reset: () => { $("#sheet").close(); ui.pick = null; ui.open = null; change(() => { const people = D.people; D = { ...fresh(), draft: copy(S.live), people }; }, "Draft cleared."); },
    export: async (_, __, el) => {
      const text = JSON.stringify(M.rulesFile(S.live, D.draft.filter((c) => Object.keys(c.set).length), D.from, D.order, D.people.map((p) => ({ ...p, name: nameOfPerson(p) }))), null, 2);
      try { await navigator.clipboard.writeText(text); el.textContent = "Copied"; } catch { const t = Object.assign(document.createElement("textarea"), { value: text, readOnly: true, rows: 8 }); t.style.cssText = "width:100%;margin-top:12px;font:13px monospace"; el.closest(".sheet").append(t); t.select(); }
    },
  };
  function nudge(key, by) { const { s, x } = target(key), n = Math.max(0, Math.min(s.max ?? 1e7, (by > 0 ? Math.floor(x.value / s.step + 1e-9) : Math.ceil(x.value / s.step - 1e-9)) * s.step + by * s.step)); setValue(key, n); }
  addEventListener("click", (e) => {
    if (Date.now() - quiet < 60) return;
    if (ui.held) { const z = e.target.closest("[data-drop]"); if (z && accepts(ui.held, z.dataset.drop)) { const h = ui.held; ui.held = null; return land(h, z.dataset.drop); } }
    const a = e.target.closest("[data-act]");
    if (a) return acts[a.dataset.act]?.(a.dataset.v, a.dataset.key, a);
    const c = cellOf(e.target);
    if (c) { const was = anchor; anchor = was && ui.pick ? null : c; ui.after = true; pick(was && ui.pick ? whosFrom(box(S.places, was[0], c[0]), box(S.levels, was[1], c[1])) : whosFrom([c[0]], [c[1]])); draw(); }
  });
  addEventListener("keydown", (e) => {
    if (e.key === "Escape") { if (drag?.on) drop(e, true); if (ui.held || ui.pick) { ui.held = null; ui.pick = null; draw(); } }
    if ((e.key === "Enter" || e.key === " ") && e.target.dataset?.cell) { e.preventDefault(); e.target.click(); }
    if (e.key === "Enter" && e.target.dataset?.key && e.target.tagName === "INPUT") e.target.blur();
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z" && !/INPUT|TEXTAREA/.test(e.target.tagName)) { e.preventDefault(); if (e.shiftKey) step(future, past); else step(past, future); }
  });
  addEventListener("change", (e) => {
    const t = e.target;
    if (t.dataset.key) { const { s, x } = target(t.dataset.key), n = Number(t.value.replace(/[₹,\s]/g, "")); if (t.value.trim() === "" || !Number.isFinite(n) || n < 0 || (s.type === "number" && !Number.isInteger(n)) || n > (s.max ?? 1e7)) { say(s.max ? `A number from 0 to ${s.max}` : "A number, 0 or more"); t.value = x.value; } else setValue(t.dataset.key, n); }
    if (t.dataset.reason) change(() => { card(t.dataset.reason).reason = t.value; });
    if (t.id === "from") { if (t.value > TODAY) { change(() => { D.from = t.value; }); review(); } else { t.value = D.from; say("Pick a day after today"); } }
  });
  // Resting on a card shows who it covers.
  const glow = (e) => { const id = e.target.closest?.("[data-card]")?.dataset.card; if (paint || drag?.on) return; const c = id && card(id); for (const el of document.querySelectorAll(".cell")) { const [p, l] = el.dataset.cell.split(":"); el.classList.toggle("dim", !!c && !c.base && !M.matches(c.who, M.factsOf({ place: p, level: l }))); } };
  addEventListener("pointerover", (e) => { if (e.pointerType === "mouse") glow(e); });
  $("#undo").onclick = () => step(past, future); $("#redo").onclick = () => step(future, past); $("#review").onclick = review;
  addEventListener("claude:export", (e) => e.detail.setRows("#map", W.map.map((c) => ({ Level: level(c.level).name, Place: place(c.place).name, ...Object.fromEntries(topic().settings.map((s) => [s.name, M.words(s, c.then[s.id].value)])) }))));

  recall();
  const start = (d) => { modern(d?.D); if (usable(d?.D)) D = d.D; if (M.topics.has(d?.topic)) { ui.topic = d.topic; ui.setting = M.topics.get(d.topic).settings[0].id; } draw(); };
  window.claude?.hot?.snapshot?.(() => ({ D, topic: ui.topic }));
  if (window.claude?.hot?.ready) window.claude.hot.ready(start); else start(window.claude?.hot?.data);
}
