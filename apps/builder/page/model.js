// The builder's logic, without a page: cards in, engine rules and answers out.
// A card is "these people get these settings". It becomes one rule for each
// question its settings belong to. The engine decides everything else.
(function (root, make) {
  if (typeof module === "object" && module.exports) module.exports = make;
  else root.PolicyModel = make;
})(typeof self === "undefined" ? globalThis : self, function (E, S) {
  const START = "2026-01-01";
  const topics = new Map(S.topics.map((t) => [t.id, t]));
  const settings = new Map(S.topics.flatMap((t) => t.settings.map((s) => [s.id, { ...s, topic: t.id }])));
  // The company's shape: business unit, vertical, division, department; then site and level.
  const LISTS = { businessUnit: S.units, vertical: S.verticals, division: S.divisions, department: S.departments, locationId: S.sites, level: S.levels };
  const LABELS = { businessUnit: "Business unit", vertical: "Vertical", division: "Division", department: "Department", locationId: "Site", level: "Level" };
  const FACTS = Object.keys(LISTS);
  const names = (list) => Object.fromEntries(list.map((x) => [x.id, x.name]));
  const steps = new Map((S.steps ?? []).map((s) => [s.id, s]));
  const factList = (order) => E.FactList.parse({
    coversFrom: START, order,
    facts: {
      ...Object.fromEntries(FACTS.map((f) => [f, { label: LABELS[f], values: names(LISTS[f]) }])),
      leaveType: { label: "Leave type", values: S.leaveTypes }, request: { label: "Request", values: S.requests }, amountInr: { label: "Amount in ₹", kind: "number" },
    },
  });
  const factsOf = (at) => { const p = S.places.find((x) => x.id === at.place); return { businessUnit: p.unit, vertical: p.vertical, division: p.division, department: p.department, locationId: p.site, level: at.level }; };
  const matches = (who, facts) => FACTS.every((f) => !who[f]?.length || who[f].includes(facts[f]));
  const sameWho = (a, b) => FACTS.every((f) => [...(a[f] ?? [])].sort().join() === [...(b[f] ?? [])].sort().join());
  const everyone = (who) => FACTS.every((f) => !who[f]?.length);
  const cells = S.levels.flatMap((l) => S.places.map((p) => ({ place: p.id, level: l.id })));

  // --- Words ---
  const and = (xs, word = "and") => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} ${word} ${xs.at(-1)}`);
  const levelWords = (ids) => {
    const at = S.levels.map((l, i) => (ids.includes(l.id) ? i : -1)).filter((i) => i >= 0);
    if (at.length > 1 && at.length < S.levels.length && at[0] === 0 && at.at(-1) === at.length - 1) return `${S.levels[at.at(-1)].plural} and above`;
    return and(at.map((i) => S.levels[i].plural));
  };
  const unitName = (id) => S.units.find((u) => u.id === id).name;
  const nameIn = (fact, id) => LISTS[fact].find((x) => x.id === id).name;
  function whoWords(who) {
    const places = [
      ...["locationId", "department", "division", "vertical", "businessUnit"].filter((f) => who[f]?.length).map((f) => `${f === "locationId" ? "at" : "in"} ${and(who[f].map((x) => nameIn(f, x)), "or")}`),
    ];
    return [who.level?.length ? levelWords(who.level) : "Everyone", ...places].join(" ");
  }
  const rupees = (n) => `₹${Number(n).toLocaleString("en-IN")}`;
  function words(s, v, short = false) {
    if (v === null || v === undefined) return "No answer";
    if (s.type === "money") return rupees(v);
    if (s.type === "number") return short ? String(v) : `${v} ${v === 1 ? s.unit[0] : s.unit[1]}`;
    if (s.type === "choice") { const c = s.choices.find((x) => x.id === v); return short ? c.short ?? c.name : c.name; }
    return short ? v.map((x) => steps.get(x).short).join(" › ") : v.map((x) => steps.get(x).name).join(", then ");
  }
  const HOW = { set: "", atMost: "never more than ", atLeast: "never less than " };

  // --- Cards to rules ---
  const groupOf = (s) => `${s.q}|${JSON.stringify(s.ctx ?? {})}`;
  const toEngine = (s, v) => (s.type === "steps" ? v.map((id) => ({ role: id, label: steps.get(id).name })) : v);
  const fromEngine = (s, v) => (s.type === "steps" ? v.map((x) => x.role) : v);
  const ruleId = (card, s) => (s.tag ? `${card.id}-${s.tag}` : card.id);
  const cardId = (id, cards) => cards.find((c) => id === c.id || id.startsWith(`${c.id}-`))?.id ?? null;

  /** What a card says for one question, without its dates. */
  function bodies(card, cards) {
    const out = new Map();
    for (const [sid, x] of Object.entries(card.set)) {
      const s = settings.get(sid), key = groupOf(s), id = ruleId(card, s);
      if (!out.has(key)) {
        const over = (card.beats ?? []).filter((b) => cards.some((c) => c.id === b && Object.keys(c.set).some((k) => groupOf(settings.get(k)) === key))).map((b) => ruleId({ id: b }, s));
        out.set(key, { id, question: s.q, title: s.group ?? topics.get(s.topic).name, body: {
          when: [
            ...Object.entries(s.ctx ?? {}).filter(([k]) => k !== "amountInr").map(([fact, v]) => ({ fact, op: "in", values: [v] })),
            ...FACTS.filter((f) => card.who[f]?.length).map((fact) => ({ fact, op: "in", values: [...card.who[fact]] })),
          ],
          reason: card.reason?.trim().length >= 10 ? card.reason.trim() : `${whoWords(card.who)}: ${topics.get(s.topic).name.toLowerCase()} rules.`,
          ...(over.length ? { overrides: over } : {}),
        } });
      }
      const { body } = out.get(key), v = toEngine(s, x.value);
      if (!s.part) body.gives = v;
      else if (card.base) (body.gives ??= {})[s.part] = v;
      else ((body.changes ??= {})[x.how] ??= {})[s.part] = v;
    }
    return out;
  }

  /** Dated rules: what is live, and from `day` what the draft says instead. */
  function compile(live, draft, day) {
    const rules = [], before = E.shiftDay(day, -1);
    const all = (cards) => new Map(cards.flatMap((c) => [...bodies(c, cards).values()].map((b) => [b.id, b])));
    const L = all(live), D = all(draft);
    for (const id of new Set([...L.keys(), ...D.keys()])) {
      const a = L.get(id), b = D.get(id), meta = b ?? a;
      const v = (version, from, until, body) => ({ version, from, until, ...body, approvedBy: "Not approved yet" });
      const same = a && b && JSON.stringify(a.body) === JSON.stringify(b.body);
      rules.push({ id, question: meta.question, title: meta.title, owner: S.owner, priority: 0, tests: [], versions: same ? [v(1, START, null, a.body)] : [...(a ? [v(1, START, before, a.body)] : []), ...(b ? [v(a ? 2 : 1, day, null, b.body)] : [])] });
    }
    return rules;
  }

  /** One person's (or one kind of person's) answer for every setting of a topic on a day, and the card behind each. */
  function answers(topic, rules, cards, at, day, order) {
    const facts = factsOf(at), seen = new Map();
    return Object.fromEntries(topics.get(topic).settings.map((s) => {
      const key = groupOf(s);
      if (!seen.has(key)) seen.set(key, E.workOut(E.QUESTIONS[s.q], rules.filter((r) => r.question === s.q), { ...facts, ...s.ctx }, day, order));
      const got = seen.get(key);
      if (!got || typeof got === "string") return [s.id, { value: null, card: null }];
      const by = got.by[s.part ?? "*"];
      return [s.id, { value: fromEngine(s, s.part ? got.value[s.part] : got.value), card: cardId(by.rule.id, cards), held: got.held.some((h) => h.part === s.part) }];
    }));
  }

  /** Every card that covers this person and speaks about this setting, the winner first; limits apart. */
  function stack(s, rules, cards, at, day, order) {
    let lines = E.covering(rules.filter((r) => r.question === s.q), { ...factsOf(at), ...s.ctx }, day);
    const limits = lines.filter((l) => s.part && ["atMost", "atLeast"].some((k) => l.version.changes?.[k]?.[s.part] !== undefined)).map((l) => cardId(l.rule.id, cards));
    lines = lines.filter((l) => E.sets(l.version, s.part ?? "*"));
    const out = [];
    while (lines.length) { const w = E.winner(lines, order); out.push(cardId(w.rule.id, cards)); lines = lines.filter((l) => l !== w); }
    return { lines: out, limits };
  }

  /** Pairs of cards that clash, with the settings they fight over. */
  function clashes(rules, cards, order, day) {
    const seen = new Map();
    for (const t of E.tiesBetween(rules, order)) {
      if (t.from < day) continue;
      const a = cardId(t.a.id, cards), b = cardId(t.b.id, cards), A = cards.find((c) => c.id === a), B = cards.find((c) => c.id === b);
      if (!A || !B) continue;
      // Real people only: a site is in one business unit, so some clashes on paper never meet.
      const people = cells.filter((c) => matches(A.who, factsOf(c)) && matches(B.who, factsOf(c)));
      const over = Object.keys(A.set).filter((k) => B.set[k] && A.set[k].how === "set" && B.set[k].how === "set");
      if (over.length) seen.set(`${a}|${b}`, { a, b, over, people });
    }
    return [...seen.values()];
  }

  /** The most specific first, for reading. */
  const rank = (card, order) => order.map((f, i) => (card.who[f]?.length ? 2 ** i : 0)).reduce((a, b) => a + b, 0);
  const size = (card) => cells.filter((c) => matches(card.who, factsOf(c))).length;
  const sorted = (cards, order) => [...cards].sort((a, b) => (a.base ? 1 : 0) - (b.base ? 1 : 0) || rank(b, order) - rank(a, order) || size(a) - size(b) || (a.id < b.id ? -1 : 1));

  /** The rules file: rules with dates, words, and the people's answers as tests, ready for the engine's folder. */
  function rulesFile(live, draft, day, order, people) {
    const rules = compile(live, draft, day);
    for (const r of rules) for (const p of people) {
      const s = [...settings.values()].find((x) => x.q === r.question && (!x.tag || r.id.endsWith(`-${x.tag}`)));
      const last = r.versions.at(-1), on = last.until ? last.from : day;
      const facts = { ...factsOf(p), ...s.ctx }, got = E.workOut(E.QUESTIONS[r.question], rules.filter((x) => x.question === r.question), facts, on, order);
      if (got && typeof got !== "string") r.tests.push({ name: p.name, asOf: on, facts, expect: got.value, by: got.lead.rule.id });
    }
    return { "_facts.json": factList(order), "rules.json": rules };
  }

  return { S, START, FACTS, LISTS, LABELS, nameIn, topics, settings, steps, cells, factList, factsOf, matches, sameWho, everyone, whoWords, words, HOW, and, compile, answers, stack, clashes, sorted, size, rulesFile, unitName,
    problems: (rules, order) => E.checkRules(rules, factList(order)) };
});
