// The practice page's own small version of the engine: one policy (extra
// hours) at a made-up company. check.ts compares it with the real engine.
const Practice = (() => {
  const TODAY = "2026-12-22";
  const PLACES = { North: "North plant", Hill: "Hill plant", South: "South plant", West: "West office" };
  const TYPES = { permanent: "Permanent staff", workman: "Workmen", trainee: "Trainees" };
  const VALUES = { cap: "Hours a quarter", warn: "Warn from", day: "Hours a day" };
  // `where`: every, a place, or A (State A: North and Hill). `type`: everyone, one type, or nt (all but trainees).
  const WHERE = { every: "Every site", ...PLACES, A: "State A (North and Hill plants)" };
  const TYPE = { everyone: "Everyone", ...TYPES, nt: "Everyone except trainees" };
  const START = [
    { id: "usual", v: 1, kind: "usual", name: "Everyone", where: "every", type: "everyone", from: "2026-01-01", until: null, vals: { cap: 50, warn: 42, day: 16 }, beats: [] },
    { id: "trainees", v: 1, kind: "exception", name: "Trainees", where: "every", type: "trainee", from: "2026-01-01", until: null, vals: { cap: 24, warn: 20, day: 10 }, beats: ["north"] },
    { id: "north", v: 1, kind: "exception", name: "North plant, while it ramps up", where: "North", type: "everyone", from: "2027-01-01", until: "2027-03-31", vals: { cap: 60, warn: 52 }, beats: [] },
    { id: "law", v: 1, kind: "limit", name: "State A law", where: "A", type: "everyone", from: "2027-02-01", until: null, vals: { cap: 48, warn: 40 }, beats: [] },
  ];

  const PEOPLE = Object.keys(PLACES).flatMap((site) => Object.keys(TYPES).map((type) => ({ site, type })));
  const inA = (site) => site === "North" || site === "Hill";
  const covers = (l, p) => (l.where === "every" || l.where === p.site || (l.where === "A" && inA(p.site))) && (l.type === "everyone" || l.type === p.type || (l.type === "nt" && p.type !== "trainee"));
  const on = (l, d) => l.from <= d && (l.until === null || d <= l.until);
  const shift = (d, n) => { const x = new Date(d + "T00:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
  const later = (a, b) => (a > b ? a : b);

  /** `a` covers only people `b` covers, by its conditions. A site isn't "narrower" than a state: they are different facts. */
  const within = (a, b) => (b.where === "every" || a.where === b.where) && (b.type === "everyone" || a.type === b.type || (b.type === "nt" && (a.type === "permanent" || a.type === "workman")));
  const narrower = (a, b) => within(a, b) && !within(b, a);

  function pick(lines) {
    const beaten = new Set(lines.flatMap((l) => l.beats));
    return lines.filter((l) => !beaten.has(l.id)).sort((a, b) => (narrower(a, b) ? -1 : narrower(b, a) ? 1 : 0))[0];
  }
  /** The answer for one person on one day: values, which line set each, and what a limit changed. */
  function answer(lines, p, d) {
    const mine = lines.filter((l) => on(l, d) && covers(l, p)), vals = {}, by = {}, held = {};
    for (const k of Object.keys(VALUES)) {
      const l = pick(mine.filter((x) => x.kind !== "limit" && x.vals[k] !== undefined));
      if (!l) return null;
      vals[k] = l.vals[k]; by[k] = l;
      const m = mine.filter((x) => x.kind === "limit" && x.vals[k] !== undefined).sort((a, b) => a.vals[k] - b.vals[k])[0];
      if (m && vals[k] > m.vals[k]) { held[k] = { was: vals[k], line: l }; vals[k] = m.vals[k]; by[k] = m; }
    }
    return { vals, by, held };
  }
  /** Days an answer can change on. */
  const daysOf = (...sets) => [...new Set([TODAY, ...sets.flat().flatMap((l) => [l.from, ...(l.until ? [shift(l.until, 1)] : [])])])].filter((d) => d >= TODAY).sort();

  /** Two lines that set the same value for the same people on the same days, with nothing to say who wins. */
  function clash(lines) {
    const set = lines.filter((l) => l.kind !== "limit");
    for (const [i, a] of set.entries()) for (const b of set.slice(i + 1)) {
      if (a.id === b.id || a.beats.includes(b.id) || b.beats.includes(a.id) || narrower(a, b) || narrower(b, a)) continue;
      const who = PEOPLE.filter((p) => covers(a, p) && covers(b, p)), from = later(later(a.from, b.from), TODAY);
      if (!who.length || !on(a, from) || !on(b, from)) continue;
      const parts = Object.keys(VALUES).filter((k) => a.vals[k] !== undefined && b.vals[k] !== undefined);
      if (parts.length) return { a, b, who, from, part: parts[0] };
    }
    return null;
  }
  /** Someone who would be warned only after reaching the limit. */
  function warnsLate(lines) {
    for (const d of daysOf(lines)) for (const p of PEOPLE) { const got = answer(lines, p, d); if (got && got.vals.warn > got.vals.cap) return { p, d, vals: got.vals }; }
    return null;
  }

  /** A new version of a line from a day: the one before it ends the day before. */
  function change(lines, id, next) {
    const last = lines.filter((l) => l.id === id).at(-1);
    const out = lines.map((l) => (l === last ? { ...l, until: shift(next.from, -1) } : l));
    out.splice(out.findIndex((l) => l.id === id && l.v === last.v) + 1, 0, { ...last, ...next, v: last.v + 1, isNew: true });
    return out;
  }
  const add = (lines, l) => [...lines, { v: 1, beats: [], ...l, isNew: true }];
  /** `win` beats `lose` from now on, in every version. */
  const settle = (lines, win, lose) => lines.map((l) => (l.id === win ? { ...l, beats: [...new Set([...l.beats, lose])] } : l));

  // One right way to make each change. Any page that gives everyone the same answers is right too.
  const TASKS = [
    { id: "daily", title: "A lower daily limit", ask: "From 1 Jan 2027, people may do at most 12 extra hours in a day, down from 16. Trainees stay at 10.",
      right: (s) => change(s, "usual", { from: "2027-01-01", vals: { cap: 50, warn: 42, day: 12 } }),
      how: "Change the usual answer to 12 a day from 1 Jan 2027. North plant and State A follow by themselves, because their lines don't mention the daily limit. Trainees have their own." },
    { id: "both", title: "More hours for some trainees", ask: "From 1 Apr 2027, trainees at North plant may do 30 extra hours a quarter, with a warning from 26. Nothing else changes for them.",
      right: (s) => add(s, { id: "x", kind: "exception", name: "Trainees at North plant", where: "North", type: "trainee", from: "2027-04-01", until: null, vals: { cap: 30, warn: 26 } }),
      how: "Add an exception for trainees at North plant from 1 Apr 2027, with 30 and 26. Leave hours a day blank, so it stays at 10." },
    { id: "hill", title: "A site with a lower limit", ask: "From 1 Jan 2027, Hill plant allows only 40 extra hours a quarter, with a warning from 34. Trainees at Hill keep the limits they have today.",
      right: (s) => add(s, { id: "x", kind: "exception", name: "Hill plant", where: "Hill", type: "nt", from: "2027-01-01", until: null, vals: { cap: 40, warn: 34 } }),
      how: "Add an exception for Hill plant from 1 Jan 2027, with 40 and 34, that leaves trainees out. If you chose everyone, the page asks who wins, and the answer is trainees. The law's 48 stays above it and changes nothing." },
    { id: "law", title: "A stricter law", ask: "State A lowers its legal maximum from 48 to 45 extra hours a quarter from 1 Jul 2027. People should be warned by 37.",
      right: (s) => change(s, "law", { from: "2027-07-01", vals: { cap: 45, warn: 37 } }),
      how: "Change the State A law line to 45 and 37 from 1 Jul 2027. It is a limit, so it holds for everyone in the state, whatever their other lines say." },
  ];
  /** Who gets the wrong answer, and when. Empty means the change is right. */
  function judge(lines, task) {
    const good = task.right(START), days = daysOf(lines, good), out = [];
    for (const p of PEOPLE) for (const k of Object.keys(VALUES)) for (const d of days) {
      const got = answer(lines, p, d).vals[k], want = answer(good, p, d).vals[k];
      if (got !== want) { out.push({ ...p, part: k, from: d, got, want }); break; }
    }
    return out;
  }
  const READS = [
    { id: "r1", ask: "Someone is a trainee at North plant on 15 Jan 2027. How many extra hours can they do in the quarter?", p: { site: "North", type: "trainee" }, d: "2027-01-15", part: "cap", options: [24, 48, 50, 60], how: "24. Trainees have their own line, and it says it wins over North plant's." },
    { id: "r2", ask: "Someone is permanent staff at North plant on 15 Feb 2027. How many extra hours can they do in the quarter?", p: { site: "North", type: "permanent" }, d: "2027-02-15", part: "cap", options: [48, 50, 60, 108], how: "48. North plant's line says 60, but State A law has started by then and nobody there may go over 48." },
    { id: "r3", ask: "Someone is permanent staff at North plant on 15 Jan 2027. How many extra hours can they do in a day?", p: { site: "North", type: "permanent" }, d: "2027-01-15", part: "day", options: [10, 16, 60, "The page doesn't say"], how: "16. North plant's line doesn't mention hours a day, so the usual answer still applies." },
  ];
  return { TODAY, PLACES, TYPES, VALUES, WHERE, TYPE, START, PEOPLE, TASKS, READS, covers, on, shift, answer, daysOf, clash, warnsLate, change, add, settle, judge };
})();
if (typeof module !== "undefined") module.exports = Practice;
