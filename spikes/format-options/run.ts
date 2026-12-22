// npx tsx spikes/format-options/run.ts [--json file]
// Runs every format through the same cases, the same seven changes and the same
// careless mistakes, and counts. Nothing here is scored by opinion.
import { writeFileSync } from "node:fs";
import { at, CASES, CHANGES, type Facts, type Value } from "../../packages/policy/test/fixtures/page-cases.ts";
import { Clash, FORMATS, key, type Format, type FormatId, type Line, type Range } from "./formats.ts";

const same = (a: unknown, b: unknown) => { const c = (v: unknown) => JSON.stringify(v, (_k, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort()) : x)); return c(a) === c(b); };
type Got = { value: Value | null; by: string[]; needs?: string; clash?: string };

/** One answer. A fact that isn't known is tried as every value the lines tell apart; if the answer changes, we can't say. */
function decide(fmt: Format, lines: Line[], q: string, f: Facts, asOf: string, levels = fmt.levels ?? [], guess = false): Got {
  const gone = guess ? undefined : Object.keys(f).find((k) => f[k] === null && k !== "state");
  if (gone) {
    const seen = new Set<string | number>(["?"]);
    for (const l of lines) if (l.q === q) for (const [k, w] of Object.entries(l.who ?? {})) if (k === gone) {
      if (Array.isArray(w)) w.forEach((x) => seen.add(x)); else if ("not" in w) (w as { not: string[] }).not.forEach((x) => seen.add(x));
      else for (const x of [(w as Range).min, (w as Range).below]) if (x !== undefined) { seen.add(x); seen.add(x - 1); }
    }
    if (gone === "service") seen.delete("?"), seen.add(0);
    const tries = [...seen].map((x) => (gone === "site" ? { ...f, ...pick(at(String(x) === "?" ? "West" : String(x)), "site", "state") } : { ...f, [gone]: x }));
    const got = tries.map((t) => decide(fmt, lines, q, t as Facts, asOf, levels));
    return got.every((g) => same(g.value, got[0]!.value)) ? got[0]! : { value: null, by: [], needs: gone };
  }
  try { const a = fmt.answer(lines, q, f, asOf, levels); return a ?? { value: null, by: [] }; } catch (e) { if (e instanceof Clash) return { value: null, by: [], clash: e.message }; throw e; }
}
const pick = (f: Facts, ...ks: string[]) => Object.fromEntries(ks.map((k) => [k, f[k]!]));

// Everyone the policy can meet, on every day an answer could change in 2026 to 2029.
const PEOPLE = ["North", "South", "West", "East", "Hill"].flatMap((s) => ["permanent", "trainee", "workman"].flatMap((e) => [2, 7, 12].map((y) => at(s, e, y))));
const who = (f: Facts) => `${f.site} ${f.employment}`;
const DAYS = ["2026-12-31", "2027-01-01", "2027-02-01", "2027-04-01", "2027-05-01", "2027-07-01", "2028-01-01", "2029-01-01"];
const CONTEXT: Record<string, Facts[]> = { extraHours: [{}], entitlement: [{ leaveType: "PL" }, { leaveType: "CL" }], notice: [{ leaveType: "PL" }, { leaveType: "CL" }], reasons: [{ leaveType: "CL" }], approvers: [{ amount: 100 }, { amount: 50_000 }, { amount: 200_000 }], holidays: [{}] };
const everyone = (q: string) => DAYS.flatMap((asOf) => PEOPLE.flatMap((p) => CONTEXT[q]!.map((c) => ({ asOf, f: { ...p, ...c } as Facts, p }))));

/** What any format's loader could refuse: a clash, someone with no answer, or an answer that contradicts itself. */
function refusals(fmt: Format, lines: Line[], levels = fmt.levels ?? []): string[] {
  const out = new Set<string>();
  for (const q of Object.keys(CONTEXT)) for (const { asOf, f } of everyone(q)) {
    const g = decide(fmt, lines, q, f, asOf, levels);
    if (g.clash) out.add(g.clash);
    else if (!g.value) out.add(`${q}: no answer for ${who(f)}`);
    else if (q === "extraHours" && (g.value.warn as number) >= (g.value.cap as number)) out.add(`${q}: warns after the cap for ${who(f)}`);
  }
  return [...out];
}

// ---- The seven changes, as each format's owner would make them ----
type Edit = { lines: Line[]; levels?: string[] };
const end = (ls: Line[], id: string, until: string, v = 1) => { ls.find((l) => l.id === id && (l.v ?? 1) === v)!.until = until; };
const like = (ls: Line[], id: string, more: Partial<Line>, v = 1): Line => { const { until: _u, ...l } = structuredClone(ls.find((x) => x.id === id && (x.v ?? 1) === v)!); return { ...l, ...more }; };
const before = (ls: Line[], id: string, l: Line) => { ls.splice(ls.findIndex((x) => x.id === id), 0, l); };
const hrs = (cap: number, warn: number, maxDay = 16) => ({ cap, warn, maxDay });
const PLw = { leaveType: ["PL"] }, R = ["Personal", "Family", "Festival", "Bank", "Wedding"], NT = { employment: { not: ["trainee"] } };
const J = "2027-01-01", D31 = "2026-12-31";

const cardLike = (c: "cards" | "tables"): Record<string, (ls: Line[]) => Edit> => {
  const place = (ls: Line[], nextTo: string, l: Line) => (c === "cards" ? void ls.push(l) : before(ls, nextTo, l));
  return {
    daily(ls) {
      place(ls, "EXH", like(ls, "EXH", { v: 2, from: J, set: hrs(50, 42, 12) })); end(ls, "EXH", D31);
      for (const id of ["EXH-NORTH", "EXH-LAW-A"]) ls.find((l) => l.id === id)!.set!.maxDay = 12; // not in force yet, so edited in place
      return { lines: ls };
    },
    reason(ls) { for (const [id, list] of [["RSN", R], ["RSN-NORTH", [...R, "Shift change"]]] as const) { place(ls, id, like(ls, id, { v: 2, from: J, set: { list } })); end(ls, id, D31); } return { lines: ls }; },
    both(ls) { place(ls, "EXH-TRAINEE", { id: "EXH-NORTH-TRAINEE", q: "extraHours", who: { site: ["North"], employment: ["trainee"] }, from: "2027-04-01", set: hrs(30, 26, 10), ...(c === "cards" ? { beats: ["EXH-LAW-A"] } : {}) }); return { lines: ls }; },
    law(ls) { place(ls, "EXH-LAW-A", like(ls, "EXH-LAW-A", { v: 2, from: "2027-07-01", set: hrs(45, 37) })); end(ls, "EXH-LAW-A", "2027-06-30"); return { lines: ls }; },
    site(ls) { place(ls, "NOT-PL", { id: "NOT-EAST", q: "notice", who: { ...PLw, site: ["East"] }, from: J, set: { fromDays: 3, hours: 24 } }); return { lines: ls }; },
    extend(ls) { end(ls, "PL-SOUTH", "2028-12-31"); return { lines: ls }; },
    below(ls) {
      place(ls, "EXH-LAW-A", { id: "EXH-HILL", q: "extraHours", who: { site: ["Hill"] }, from: J, set: hrs(40, 34), ...(c === "cards" ? { beats: ["EXH-LAW-A"] } : {}) });
      if (c === "cards") ls.find((l) => l.id === "EXH-TRAINEE")!.beats!.push("EXH-HILL");
      return { lines: ls };
    },
  };
};
const partial = (id: "layers" | "pages"): Record<string, (ls: Line[]) => Edit> => ({
  daily(ls) { ls.push(like(ls, "EXH", { v: 2, from: J, set: hrs(50, 42, 12) })); end(ls, "EXH", D31); return { lines: ls }; },
  reason(ls) { before(ls, "RSN", like(ls, "RSN", { v: 2, from: J, set: { list: R } })); end(ls, "RSN", D31); return { lines: ls }; },
  both(ls) {
    ls.push({ id: "EXH-NORTH-TRAINEE", q: "extraHours", who: { site: ["North"], employment: ["trainee"] }, from: "2027-04-01", set: { cap: 30, warn: 26 }, ...(id === "layers" ? { level: "site and employment" } : {}) });
    return { lines: ls, ...(id === "layers" ? { levels: [...FORMATS.layers.levels!, "site and employment"] } : {}) };
  },
  law(ls) { ls.push(like(ls, "EXH-LAW-A", { v: 2, from: "2027-07-01", ...(id === "layers" ? { set: { cap: 45, warn: 37 } } : { atMost: { cap: 45, warn: 37 } }) })); end(ls, "EXH-LAW-A", "2027-06-30"); return { lines: ls }; },
  site(ls) { ls.push({ id: "NOT-EAST", q: "notice", who: { ...PLw, site: ["East"] }, from: J, set: { hours: 24 }, ...(id === "layers" ? { level: "site" } : {}) }); return { lines: ls }; },
  extend(ls) { end(ls, "PL-SOUTH", "2028-12-31"); return { lines: ls }; },
  below(ls) {
    ls.push({ id: "EXH-HILL", q: "extraHours", who: { site: ["Hill"] }, from: J, set: { cap: 40, warn: 34 }, ...(id === "layers" ? { level: "site" } : {}) });
    if (id === "pages") ls.find((l) => l.id === "EXH-TRAINEE")!.beats!.push("EXH-HILL");
    return { lines: ls };
  },
});
const EDITS: Record<FormatId, Record<string, (ls: Line[]) => Edit>> = {
  cards: cardLike("cards"), tables: cardLike("tables"), layers: partial("layers"), pages: partial("pages"),
  plans: {
    daily(ls) {
      ls.push(like(ls, "EXH-REST", { v: 2, from: J, set: hrs(50, 42, 12) })); end(ls, "EXH-REST", D31);
      ls.push(like(ls, "EXH-A", { v: 3, from: J, until: "2027-01-31", set: hrs(50, 42, 12) })); end(ls, "EXH-A", D31);
      for (const l of ls) if ((l.id === "EXH-NORTH" && l.v! >= 2) || (l.id === "EXH-A" && l.v === 2)) l.set!.maxDay = 12;
      return { lines: ls };
    },
    reason(ls) { for (const [id, list] of [["RSN-REST", R], ["RSN-NORTH", [...R, "Shift change"]]] as const) { ls.push(like(ls, id, { v: 2, from: J, set: { list } })); end(ls, id, D31); } return { lines: ls }; },
    both(ls) {
      ls.push(like(ls, "EXH-TRAINEE", { v: 2, from: "2027-04-01", who: { employment: ["trainee"], site: { not: ["North"] } } })); end(ls, "EXH-TRAINEE", "2027-03-31");
      ls.push({ id: "EXH-TRAINEE-NORTH", q: "extraHours", who: { employment: ["trainee"], site: ["North"] }, from: "2027-04-01", set: hrs(30, 26, 10) });
      return { lines: ls };
    },
    law(ls) { for (const [id, v] of [["EXH-NORTH", 3], ["EXH-A", 2]] as const) { ls.push(like(ls, id, { v: v + 1, from: "2027-07-01", set: hrs(45, 37) }, v)); end(ls, id, "2027-06-30", v); } return { lines: ls }; },
    site(ls) {
      ls.push(like(ls, "NOT-REST", { v: 2, from: J, who: { ...PLw, site: { not: ["South", "East"] } } })); end(ls, "NOT-REST", D31);
      ls.push({ id: "NOT-EAST", q: "notice", who: { ...PLw, site: ["East"] }, from: J, set: { fromDays: 3, hours: 24 } }); return { lines: ls };
    },
    below(ls) {
      const others = { ...NT, state: ["A"], site: { not: ["North", "Hill"] } };
      ls.push(like(ls, "EXH-A", { v: 3, from: J, until: "2027-01-31", who: others })); end(ls, "EXH-A", D31); ls.find((l) => l.id === "EXH-A" && l.v === 2)!.who = others;
      ls.push({ id: "EXH-HILL", q: "extraHours", who: { ...NT, site: ["Hill"] }, from: J, set: hrs(40, 34) }); return { lines: ls };
    },
    extend(ls) { end(ls, "PL-0-SOUTH-W", "2028-12-31"); ls.find((l) => l.id === "PL-0-SOUTH-W" && l.v === 2)!.from = "2029-01-01"; return { lines: ls }; },
  },
};

// ---- Careless mistakes ----
const newLine = (id: FormatId, l: Line, level: string): Line => (id === "layers" ? { ...l, level } : l);
const partialOnly = (id: FormatId, v: Value & { maxDay: number }) => { const { maxDay: _m, ...rest } = v; return id === "layers" || id === "pages" ? rest : v; };
function addTop(id: FormatId, line: Line): Line[] { const ls = structuredClone(FORMATS[id].lines); if (id === "tables") ls.unshift(line); else ls.push(line); return ls; }
/** People whose answer is wrong on some day, as "North trainee". */
const wrong = (fmt: Format, lines: Line[], q: string, right: (f: Facts, asOf: string) => boolean) =>
  [...new Set(everyone(q).filter(({ f, asOf }) => !right(f, asOf)).map(({ f }) => who(f)))].filter(() => lines.length > 0 && !!fmt);

function careless(id: FormatId) {
  const fmt = FORMATS[id], out: Record<string, { caught: boolean; wrong: string[]; note: string }> = {};
  const judge = (name: string, lines: Line[], q: string, ok: (g: Got, f: Facts, asOf: string) => boolean) => {
    const r = refusals(fmt, lines);
    out[name] = { caught: r.length > 0, wrong: r.length ? [] : wrong(fmt, lines, q, (f, asOf) => ok(decide(fmt, lines, q, f, asOf), f, asOf)), note: r[0] ?? "" };
  };
  // The daily limit changes and only the main line is updated.
  const main = structuredClone(fmt.lines), base = id === "plans" ? "EXH-REST" : "EXH";
  before(main, base, like(main, base, { v: 2, from: J, set: hrs(50, 42, 12) })); main.filter((l) => l.id === base)[1]!.until = D31;
  judge("Update the main line only", main, "extraHours", (g, f, asOf) => asOf < J || g.value?.maxDay === (f.employment === "trainee" ? 10 : 12));
  // A new South exception, without a thought for trainees there. Trainees must keep theirs unless someone says otherwise.
  const south: Line = { id: "EXH-SOUTH", q: "extraHours", who: { site: ["South"] }, from: J, set: partialOnly(id, hrs(55, 47)) };
  judge("Forget who else it touches", addTop(id, newLine(id, south, "site")), "extraHours", (g, f) => f.site !== "South" || f.employment !== "trainee" || g.value?.cap === 24);
  // North wants 70 hours for the summer. The law says 48.
  const summer: Line = { id: "EXH-SUMMER", q: "extraHours", who: { site: ["North"], employment: { not: ["trainee"] } }, from: "2027-05-01", until: "2027-06-30", set: partialOnly(id, hrs(70, 62)) };
  judge("Break the law", addTop(id, newLine(id, summer, "site")), "extraHours", (g, f, asOf) => f.state !== "A" || asOf < "2027-02-01" || (g.value!.cap as number) <= 48);
  // Someone sorts the lines by name.
  const right = (q: string, f: Facts, asOf: string) => decide(fmt, fmt.lines, q, f, asOf).value;
  const sorted = [...fmt.lines].sort((a, b) => (key(a) < key(b) ? -1 : 1)), r = refusals(fmt, sorted);
  out["Sort the lines"] = { caught: r.length > 0, note: r[0] ?? "", wrong: r.length ? [] : [...new Set(Object.keys(CONTEXT).flatMap((q) => wrong(fmt, sorted, q, (f, asOf) => same(right(q, f, asOf), decide(fmt, sorted, q, f, asOf).value))))] };
  return out;
}

const leaves = (v: unknown): number => (Array.isArray(v) ? v.length : v && typeof v === "object" ? Object.values(v).reduce<number>((n, x) => n + leaves(x), 0) : 1);
const typed = (l: Line) => leaves(l.set ?? {}) + leaves(l.add ?? []) + leaves(l.atMost ?? {}) + leaves(l.atLeast ?? {});

const report = Object.fromEntries((Object.keys(FORMATS) as FormatId[]).map((id) => {
  const fmt = FORMATS[id];
  const right = (g: Got, c: (typeof CASES)[number]) => !g.clash && same(g.value, c.expect) && (g.needs ?? null) === (c.needs ?? null);
  const cases = CASES.map((c) => { const g = decide(fmt, fmt.lines, c.q, c.facts, c.asOf); return { n: c.n, pass: right(g, c), got: g }; });
  const guessed = CASES.filter((c) => !right(decide(fmt, fmt.lines, c.q, c.facts, c.asOf, fmt.levels, true), c)).map((c) => c.n);
  const changes = CHANGES.map((ch) => {
    const e = EDITS[id][ch.id]!(structuredClone(fmt.lines)), was = new Map(fmt.lines.map((l) => [key(l), l]));
    const touched = e.lines.filter((l) => !same(was.get(key(l)), l));
    const fails = ch.expect.filter(([q, d, f, v]) => !same(decide(fmt, e.lines, q, f, d, e.levels).value, v));
    return { id: ch.id, places: touched.length, values: touched.reduce((n, l) => n + (was.has(key(l)) ? Math.max(1, leaves(l.set ?? {}) - [...Object.entries(l.set ?? {})].filter(([k, x]) => same(was.get(key(l))!.set?.[k], x)).reduce((m, [, x]) => m + leaves(x), 0)) : typed(l)), 0), structure: !!e.levels, ok: !fails.length && !refusals(fmt, e.lines, e.levels).length, fails, refused: refusals(fmt, e.lines, e.levels) };
  });
  return [id, { name: fmt.name, lines: fmt.lines.length, values: fmt.lines.reduce((n, l) => n + typed(l), 0), beats: fmt.lines.reduce((n, l) => n + (l.beats?.length ?? 0), 0), refusals: refusals(fmt, fmt.lines), cases, guessed, changes, careless: careless(id) }];
}));

for (const [id, r] of Object.entries(report)) {
  console.log(`\n${r.name}: ${r.cases.filter((c) => c.pass).length}/${CASES.length} cases · ${r.lines} lines, ${r.values} values, ${r.beats} "beats" · guesses without "can't say": ${r.guessed.join(", ")}`);
  for (const c of r.cases.filter((x) => !x.pass)) console.log("  WRONG", c.n, CASES[c.n - 1]!.name, JSON.stringify(c.got));
  if (r.refusals.length) console.log("  REFUSED", r.refusals);
  console.log("  changes:", r.changes.map((c) => `${c.id} ${c.places}/${c.values}${c.structure ? "*" : ""}${c.ok ? "" : ` FAIL ${JSON.stringify(c.fails)} ${c.refused}`}`).join(" · "), "| total", r.changes.reduce((n, c) => n + c.places, 0), "places,", r.changes.reduce((n, c) => n + c.values, 0), "values");
  for (const [k, c] of Object.entries(r.careless)) console.log(`  ${k}: ${c.caught ? `refused (${c.note})` : c.wrong.length ? `WRONG for ${c.wrong.join(", ")}` : "still right"}`);
}
const i = process.argv.indexOf("--json");
if (i > 0) writeFileSync(process.argv[i + 1]!, JSON.stringify(report));
