// The same policy in five formats, and a small evaluator for each. All get the
// same help (dates, ranges such as "5 years or more", "can't say" when an
// unknown fact would change the answer), so what differs is the format.
import type { Facts, Value } from "../../packages/policy/test/fixtures/page-cases.ts";

export type Range = { min?: number; below?: number };
export type Who = Record<string, string[] | { not: string[] } | Range>;
/** One line someone writes and looks after. `id` + `v`: versions of the same line. */
export type Line = {
  id: string; v?: number; q: string; who?: Who; from: string; until?: string;
  set?: Value; add?: string[]; atMost?: Record<string, number>; atLeast?: Record<string, number>;
  beats?: string[]; level?: string;
};
export class Clash extends Error {}
export type Format = { name: string; lines: Line[]; levels?: string[]; answer: (lines: Line[], q: string, f: Facts, asOf: string, levels: string[]) => { value: Value; by: string[] } | null };

const START = "2026-01-01";
export const key = (l: Line) => `${l.id} v${l.v ?? 1}`;
const holds = (w: Who[string], x: string | number | null | undefined) =>
  Array.isArray(w) ? w.includes(String(x)) : "not" in w ? !(w as { not: string[] }).not.includes(String(x))
    : typeof x === "number" && x >= ((w as Range).min ?? -Infinity) && x < ((w as Range).below ?? Infinity);
const covering = (lines: Line[], q: string, f: Facts, asOf: string) =>
  lines.filter((l) => l.q === q && l.from <= asOf && (!l.until || asOf <= l.until) && Object.entries(l.who ?? {}).every(([k, w]) => holds(w, f[k])));
/** Everyone `a` is about, `b` is about too. */
function narrower(a: Line, b: Line): boolean {
  const A = a.who ?? {}, B = b.who ?? {};
  const inside = Object.entries(B).every(([k, y]) => {
    const x = A[k]; if (!x) return false;
    if (Array.isArray(x)) return x.every((v) => holds(y, v));
    if ("not" in x || "not" in y || Array.isArray(y)) return JSON.stringify(x) === JSON.stringify(y);
    return ((x as Range).min ?? -Infinity) >= ((y as Range).min ?? -Infinity) && ((x as Range).below ?? Infinity) <= ((y as Range).below ?? Infinity);
  });
  return inside && JSON.stringify(A) !== JSON.stringify(B);
}
function winner(ls: Line[], what: string): Line {
  const left = ls.filter((l) => !ls.some((o) => o !== l && (o.beats?.includes(l.id) || (narrower(o, l) && !l.beats?.includes(o.id)))));
  if (left.length !== 1) throw new Clash(`${ls.map(key).join(" and ")}: nothing says which decides ${what}`);
  return left[0]!;
}

const REASONS = ["Personal", "Family", "Festival", "Bank"], NATIONAL = ["26 Jan", "15 Aug", "2 Oct"];
const PL: Who = { leaveType: ["PL"] }, CL: Who = { leaveType: ["CL"] };
const TRAINEE: Who = { employment: ["trainee"] }, NORTH: Who = { site: ["North"] }, SOUTH: Who = { site: ["South"] }, A: Who = { state: ["A"] };
const hrs = (cap: number, warn: number, maxDay = 16) => ({ cap, warn, maxDay });
const bands = (q = "approvers"): Line[] => [
  { id: "TRV-1", q, who: { amount: { below: 25_000 } }, from: START, set: { list: ["Manager"] } },
  { id: "TRV-2", q, who: { amount: { min: 25_000, below: 100_000 } }, from: START, set: { list: ["Manager", "Function head"] } },
  { id: "TRV-3", q, who: { amount: { min: 100_000 } }, from: START, set: { list: ["Manager", "Function head", "Finance"] } },
];

/** 1. Rule cards, what the engine has now: each card is a whole answer; the narrower card wins, or one names the other. */
export const cards: Format = {
  name: "Rule cards",
  answer(lines, q, f, asOf) { const c = covering(lines, q, f, asOf); if (!c.length) return null; const w = winner(c, q); return { value: w.set!, by: [w.id] }; },
  lines: [
    { id: "EXH", q: "extraHours", from: START, set: hrs(50, 42) },
    { id: "EXH-TRAINEE", q: "extraHours", who: TRAINEE, from: START, set: hrs(24, 20, 10), beats: ["EXH-NORTH", "EXH-LAW-A"] },
    { id: "EXH-NORTH", q: "extraHours", who: NORTH, from: "2027-01-01", until: "2027-03-31", set: hrs(60, 52) },
    { id: "EXH-LAW-A", q: "extraHours", who: A, from: "2027-02-01", set: hrs(48, 40), beats: ["EXH-NORTH"] },
    { id: "PL", q: "entitlement", who: PL, from: START, set: { days: 12 } },
    { id: "PL-5", q: "entitlement", who: { ...PL, service: { min: 5 } }, from: START, set: { days: 15 }, beats: ["PL-SOUTH"] },
    { id: "PL-10", q: "entitlement", who: { ...PL, service: { min: 10 } }, from: START, set: { days: 18 }, beats: ["PL-SOUTH"] },
    { id: "PL-SOUTH", q: "entitlement", who: { ...PL, ...SOUTH, employment: ["workman"] }, from: START, until: "2027-12-31", set: { days: 14 } },
    { id: "CL", q: "entitlement", who: CL, from: START, set: { days: 6 } },
    { id: "NOT-PL", q: "notice", who: PL, from: START, set: { fromDays: 3, hours: 48 } },
    { id: "NOT-SOUTH", q: "notice", who: { ...PL, ...SOUTH }, from: START, set: { fromDays: 3, hours: 72 } },
    { id: "NOT-CL", q: "notice", who: CL, from: START, set: { fromDays: null, hours: null } },
    { id: "RSN", q: "reasons", who: CL, from: START, set: { list: REASONS } },
    { id: "RSN-NORTH", q: "reasons", who: { ...CL, ...NORTH }, from: START, set: { list: [...REASONS, "Shift change"] } },
    ...bands(),
    { id: "HOL", q: "holidays", from: START, set: { list: NATIONAL } },
    { id: "HOL-SOUTH", q: "holidays", who: SOUTH, from: START, set: { list: [...NATIONAL, "14 Jan"] } },
  ],
};

/** 2. Decision tables, as in a spreadsheet or DMN "first": a table per question, read from the top; the first row that fits answers. */
const order = ["EXH-TRAINEE", "EXH-LAW-A", "EXH-NORTH", "EXH", "PL-10", "PL-5", "PL-SOUTH", "PL", "CL", "NOT-SOUTH", "NOT-PL", "NOT-CL", "RSN-NORTH", "RSN", "TRV-1", "TRV-2", "TRV-3", "HOL-SOUTH", "HOL"];
export const tables: Format = {
  name: "Decision tables",
  answer(lines, q, f, asOf) { const r = covering(lines, q, f, asOf)[0]; return r ? { value: r.set!, by: [r.id] } : null; },
  lines: order.map((id) => { const { beats: _b, ...l } = cards.lines.find((x) => x.id === id)!; return l; }),
};

/** 3. Layers, as in settings: company, then site, state, service, employment; each layer changes only some values, and a later layer always wins. */
export const layers: Format = {
  name: "Layers",
  levels: ["company", "site", "state", "service", "employment"],
  answer(lines, q, f, asOf, levels) {
    const c = covering(lines, q, f, asOf); if (!c.some((l) => l.level === "company" && l.set)) return null;
    const value: Value = {}, by: string[] = [];
    for (const level of levels) {
      const here = c.filter((l) => l.level === level), set = new Map<string, string>();
      for (const l of here) {
        for (const [k, x] of Object.entries(l.set ?? {})) { if (set.has(k)) throw new Clash(`${set.get(k)} and ${key(l)} both set ${k} at ${level}`); set.set(k, key(l)); value[k] = x; }
        if (l.add) value.list = [...(value.list as string[]), ...l.add];
        by.push(l.id);
      }
    }
    return { value, by };
  },
  lines: [
    { id: "EXH", level: "company", q: "extraHours", from: START, set: hrs(50, 42) },
    { id: "EXH-NORTH", level: "site", q: "extraHours", who: NORTH, from: "2027-01-01", until: "2027-03-31", set: { cap: 60, warn: 52 } },
    { id: "EXH-LAW-A", level: "state", q: "extraHours", who: A, from: "2027-02-01", set: { cap: 48, warn: 40 } },
    { id: "EXH-TRAINEE", level: "employment", q: "extraHours", who: TRAINEE, from: START, set: hrs(24, 20, 10) },
    { id: "PL", level: "company", q: "entitlement", who: PL, from: START, set: { days: 12 } },
    { id: "CL", level: "company", q: "entitlement", who: CL, from: START, set: { days: 6 } },
    { id: "PL-SOUTH", level: "site", q: "entitlement", who: { ...PL, ...SOUTH, employment: ["workman"] }, from: START, until: "2027-12-31", set: { days: 14 } },
    { id: "PL-5", level: "service", q: "entitlement", who: { ...PL, service: { min: 5, below: 10 } }, from: START, set: { days: 15 } },
    { id: "PL-10", level: "service", q: "entitlement", who: { ...PL, service: { min: 10 } }, from: START, set: { days: 18 } },
    { id: "NOT-PL", level: "company", q: "notice", who: PL, from: START, set: { fromDays: 3, hours: 48 } },
    { id: "NOT-CL", level: "company", q: "notice", who: CL, from: START, set: { fromDays: null, hours: null } },
    { id: "NOT-SOUTH", level: "site", q: "notice", who: { ...PL, ...SOUTH }, from: START, set: { hours: 72 } },
    { id: "RSN", level: "company", q: "reasons", who: CL, from: START, set: { list: REASONS } },
    { id: "RSN-NORTH", level: "site", q: "reasons", who: { ...CL, ...NORTH }, from: START, add: ["Shift change"] },
    { id: "TRV-1", level: "company", q: "approvers", from: START, set: { list: ["Manager"] } },
    { id: "TRV-2", level: "company", q: "approvers", who: { amount: { min: 25_000 } }, from: START, add: ["Function head"] },
    { id: "TRV-3", level: "company", q: "approvers", who: { amount: { min: 100_000 } }, from: START, add: ["Finance"] },
    { id: "HOL", level: "company", q: "holidays", from: START, set: { list: NATIONAL } },
    { id: "HOL-SOUTH", level: "site", q: "holidays", who: SOUTH, from: START, add: ["14 Jan"] },
  ],
};

/** 4. Plans, as HR systems do it: people are sorted into groups that never overlap, and each group's plan is complete. */
const notT: Who = { employment: { not: ["trainee"] } }, WORK: Who = { ...SOUTH, employment: ["workman"] };
export const plans: Format = {
  name: "Plans",
  answer(lines, q, f, asOf) { const c = covering(lines, q, f, asOf); if (c.length > 1) throw new Clash(`${c.map(key).join(" and ")} both cover the same person`); return c[0] ? { value: c[0].set!, by: [c[0].id] } : null; },
  lines: [
    { id: "EXH-TRAINEE", q: "extraHours", who: TRAINEE, from: START, set: hrs(24, 20, 10) },
    { id: "EXH-NORTH", q: "extraHours", who: { ...notT, ...NORTH }, from: START, until: "2026-12-31", set: hrs(50, 42) },
    { id: "EXH-NORTH", v: 2, q: "extraHours", who: { ...notT, ...NORTH }, from: "2027-01-01", until: "2027-01-31", set: hrs(60, 52) },
    { id: "EXH-NORTH", v: 3, q: "extraHours", who: { ...notT, ...NORTH }, from: "2027-02-01", set: hrs(48, 40) },
    { id: "EXH-A", q: "extraHours", who: { ...notT, ...A, site: { not: ["North"] } }, from: START, until: "2027-01-31", set: hrs(50, 42) },
    { id: "EXH-A", v: 2, q: "extraHours", who: { ...notT, ...A, site: { not: ["North"] } }, from: "2027-02-01", set: hrs(48, 40) },
    { id: "EXH-REST", q: "extraHours", who: { ...notT, state: { not: ["A"] } }, from: START, set: hrs(50, 42) },
    // Two "not"s can't be joined, so workmen at South are split from everyone else twice.
    { id: "PL-0-SOUTH-W", q: "entitlement", who: { ...PL, ...WORK, service: { below: 5 } }, from: START, until: "2027-12-31", set: { days: 14 } },
    { id: "PL-0-SOUTH-W", v: 2, q: "entitlement", who: { ...PL, ...WORK, service: { below: 5 } }, from: "2028-01-01", set: { days: 12 } },
    { id: "PL-0-SOUTH", q: "entitlement", who: { ...PL, ...SOUTH, employment: { not: ["workman"] }, service: { below: 5 } }, from: START, set: { days: 12 } },
    { id: "PL-0-REST", q: "entitlement", who: { ...PL, site: { not: ["South"] }, service: { below: 5 } }, from: START, set: { days: 12 } },
    { id: "PL-5", q: "entitlement", who: { ...PL, service: { min: 5, below: 10 } }, from: START, set: { days: 15 } },
    { id: "PL-10", q: "entitlement", who: { ...PL, service: { min: 10 } }, from: START, set: { days: 18 } },
    { id: "CL", q: "entitlement", who: CL, from: START, set: { days: 6 } },
    { id: "NOT-SOUTH", q: "notice", who: { ...PL, ...SOUTH }, from: START, set: { fromDays: 3, hours: 72 } },
    { id: "NOT-REST", q: "notice", who: { ...PL, site: { not: ["South"] } }, from: START, set: { fromDays: 3, hours: 48 } },
    { id: "NOT-CL", q: "notice", who: CL, from: START, set: { fromDays: null, hours: null } },
    { id: "RSN-NORTH", q: "reasons", who: { ...CL, ...NORTH }, from: START, set: { list: [...REASONS, "Shift change"] } },
    { id: "RSN-REST", q: "reasons", who: { ...CL, site: { not: ["North"] } }, from: START, set: { list: REASONS } },
    ...bands(),
    { id: "HOL-SOUTH", q: "holidays", who: SOUTH, from: START, set: { list: [...NATIONAL, "14 Jan"] } },
    { id: "HOL-REST", q: "holidays", who: { site: { not: ["South"] } }, from: START, set: { list: NATIONAL } },
  ],
};

/**
 * 5. Policy pages: a page per question, with the usual answer first and
 * exceptions under it. An exception says only what it changes: sets a value,
 * adds to a list, or puts a limit no one may pass ("never more than", "at
 * least"). Two that set the same value for the same person must say who wins.
 */
export const pages: Format = {
  name: "Policy pages",
  answer(lines, q, f, asOf) {
    const c = covering(lines, q, f, asOf), value: Value = {}, by = new Set<string>();
    const fields = new Set(c.flatMap((l) => Object.keys(l.set ?? {})));
    if (!fields.size) return null;
    for (const k of fields) {
      const w = winner(c.filter((l) => l.set && k in l.set), k);
      value[k] = w.set![k]; let from = w.id;
      const lows = c.filter((l) => l.atLeast?.[k] !== undefined).sort((x, y) => y.atLeast![k]! - x.atLeast![k]!);
      const highs = c.filter((l) => l.atMost?.[k] !== undefined).sort((x, y) => x.atMost![k]! - y.atMost![k]!);
      if (lows[0] && highs[0] && lows[0].atLeast![k]! > highs[0].atMost![k]!) throw new Clash(`${key(lows[0])} and ${key(highs[0])}: the least ${k} is more than the most`);
      if (lows[0] && (value[k] as number) < lows[0].atLeast![k]!) { value[k] = lows[0].atLeast![k]; from = lows[0].id; }
      if (highs[0] && (value[k] as number) > highs[0].atMost![k]!) { value[k] = highs[0].atMost![k]; from = highs[0].id; }
      by.add(from);
    }
    for (const l of c) if (l.add) { value.list = [...(value.list as string[]), ...l.add]; by.add(l.id); }
    return { value, by: [...by] };
  },
  lines: [
    { id: "EXH", q: "extraHours", from: START, set: hrs(50, 42) },
    { id: "EXH-TRAINEE", q: "extraHours", who: TRAINEE, from: START, set: hrs(24, 20, 10), beats: ["EXH-NORTH"] },
    { id: "EXH-NORTH", q: "extraHours", who: NORTH, from: "2027-01-01", until: "2027-03-31", set: { cap: 60, warn: 52 } },
    { id: "EXH-LAW-A", q: "extraHours", who: A, from: "2027-02-01", atMost: { cap: 48, warn: 40 } },
    { id: "PL", q: "entitlement", who: PL, from: START, set: { days: 12 } },
    { id: "PL-5", q: "entitlement", who: { ...PL, service: { min: 5 } }, from: START, set: { days: 15 } },
    { id: "PL-10", q: "entitlement", who: { ...PL, service: { min: 10 } }, from: START, set: { days: 18 } },
    { id: "PL-SOUTH", q: "entitlement", who: { ...PL, ...SOUTH, employment: ["workman"] }, from: START, until: "2027-12-31", atLeast: { days: 14 } },
    { id: "CL", q: "entitlement", who: CL, from: START, set: { days: 6 } },
    { id: "NOT-PL", q: "notice", who: PL, from: START, set: { fromDays: 3, hours: 48 } },
    { id: "NOT-SOUTH", q: "notice", who: { ...PL, ...SOUTH }, from: START, set: { hours: 72 } },
    { id: "NOT-CL", q: "notice", who: CL, from: START, set: { fromDays: null, hours: null } },
    { id: "RSN", q: "reasons", who: CL, from: START, set: { list: REASONS } },
    { id: "RSN-NORTH", q: "reasons", who: { ...CL, ...NORTH }, from: START, add: ["Shift change"] },
    { id: "TRV-1", q: "approvers", from: START, set: { list: ["Manager"] } },
    { id: "TRV-2", q: "approvers", who: { amount: { min: 25_000 } }, from: START, add: ["Function head"] },
    { id: "TRV-3", q: "approvers", who: { amount: { min: 100_000 } }, from: START, add: ["Finance"] },
    { id: "HOL", q: "holidays", from: START, set: { list: NATIONAL } },
    { id: "HOL-SOUTH", q: "holidays", who: SOUTH, from: START, add: ["14 Jan"] },
  ],
};
export const FORMATS = { cards, tables, layers, plans, pages };
export type FormatId = keyof typeof FORMATS;
