// What the console works out, with no screen in it: which rule-book lines can
// be changed, a draft as an engine change (through the same code that reads an
// uploaded policy), who gets a different answer, and what each app would say.
import type { PolicyOverviewLine, PolicyPageLine } from "@one/contract";
import type { Engine } from "../../../packages/policy/src/engine.ts";
import type { Lookup } from "../../../packages/policy/src/questions.ts";
import { toChange, type ReadCard } from "../../../packages/policy/src/reading.ts";
import type { Condition, Rule, RuleVersion } from "../../../packages/policy/src/rule.ts";
import { mergeAdditions } from "../../../packages/policy/src/topics.ts";
import { OWNER, type Group, type Live, type TrailStep, type World } from "./world.ts";

const IST = 330 * 60000;
export const today = () => new Date(Date.now() + IST).toISOString().slice(0, 10);
export const plus = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
export const nice = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).replace("Sept", "Sep");
export const clock = (t: string) => { const d = new Date(Date.parse(t) + IST), h = d.getUTCHours(); return `${nice(d.toISOString().slice(0, 10))}, ${h % 12 || 12}:${String(d.getUTCMinutes()).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`; };
export const num = (n: number) => n.toLocaleString("en-IN");
export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export const low = (s: string) => (/^[A-Z][a-z]/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s);
export const human = (key: string) => key.replace(/([A-Z])/g, " $1").toLowerCase().trim();
export const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
/** The first of next month: when a change starts unless someone says otherwise. */
export const nextMonth = (now: string) => `${plus(`${now.slice(0, 7)}-28`, 5).slice(0, 7)}-01`;

export type Values = Record<string, unknown>;
export type Field = { name: string; label: string; type: string; unit: string | null; choices: Record<string, string> | null };
/** One condition on who an exception is for: these values are included, or excluded. */
export type Cond = { fact: string; mode: "in" | "notIn"; values: string[] };
export type Draft = {
  q: string; ruleId: string | null; kind: "is" | "atMost" | "atLeast";
  /** For a change to an existing rule: its own conditions on people. */
  when: Condition[];
  /** The line it starts from, to show beside the change. */
  base: Condition[]; line: { does: string };
  who: Cond[]; about: Record<string, string[]>;
  was: Values; values: Values; from: string; why: string;
  state: "draft" | "review" | "back"; trail: TrailStep[];
};

export const lookupOf = (w: World, live: Live, q: string): Lookup | null => { const x = w.questions(live)[q]; return x?.kind === "lookup" ? x : null; };

export type Picked = { rule: Rule; v: RuleVersion; q: Lookup; kind: Draft["kind"]; values: Values; person: Condition[]; about: Condition[] };
/** A line of the rule book as something that can be changed here; null when it can't (a list, an ended version). */
export function pick(w: World, live: Live, line: PolicyPageLine): Picked | null {
  const rule = live.rules.find((r) => r.id === line.ruleId), v = rule?.versions.find((x) => x.version === line.version);
  if (!rule || !v || line.state !== "now" || v.until !== null || v.changes?.add || v.changes?.remove) return null;
  const q = lookupOf(w, live, rule.question);
  if (!q) return null;
  const kind = v.changes?.atMost ? "atMost" : v.changes?.atLeast ? "atLeast" : "is";
  const raw: unknown = kind === "is" ? (v.changes ? v.changes.set : v.gives) : v.changes?.[kind];
  const values = raw !== null && typeof raw === "object" && !Array.isArray(raw) ? (raw as Values) : typeof raw === "boolean" ? { value: raw } : null;
  if (!values || Object.values(values).some((x) => x !== null && typeof x === "object" && !(q.topic && Array.isArray(x)))) return null;
  return { rule, v, q, kind, values, person: v.when.filter((c) => !q.context.includes(c.fact)), about: v.when.filter((c) => q.context.includes(c.fact)) };
}
export const fieldsOf = (q: Lookup, values: Values, all = false): Field[] => (q.topic
  ? q.topic.fields.filter((f) => all || Object.hasOwn(values, f.name)).map((f) => ({ name: f.name, label: f.label, type: f.type, unit: f.unit ?? null, choices: f.choices ?? null }))
  : Object.keys(values).map((name) => ({ name, label: name === "value" ? q.title : q.fields[name] ?? human(name), type: typeof values[name] === "boolean" ? "yesNo" : typeof values[name] === "string" ? "text" : "number", unit: null, choices: null })));

export function startDraft(w: World, p: Picked, line: PolicyPageLine, exception: boolean, at: string, now: string): Draft {
  return {
    q: p.rule.question, ruleId: exception ? null : p.rule.id, kind: exception ? "is" : p.kind, when: p.person, base: p.v.when, line: { does: line.does },
    who: exception ? [{ fact: w.who[0]!, mode: "in", values: [] }] : [],
    about: Object.fromEntries(p.about.flatMap((c) => (c.op === "in" ? [[c.fact, c.values.map(String)]] : []))),
    was: p.values, values: structuredClone(p.values), from: nextMonth(now), why: "", state: "draft", trail: [{ who: "maker", did: "Drafted", at }],
  };
}
/** What the maker still has to fill in, in words. */
export const missing = (d: Draft, now: string): string[] => [
  same(d.values, d.was) ? "Change a value." : "",
  d.ruleId || d.who.some((c) => c.values.length) ? "" : "Choose who the exception is for.",
  d.who.some((c) => !c.values.length) && d.who.some((c) => c.values.length) ? "Finish each condition, or remove it." : "",
  d.why.trim().length >= 10 ? "" : "Say why, in a sentence.",
  d.from > now ? "" : "Choose a start date after today, so past answers stay as they were.",
].filter(Boolean);
/** How many people a set of include and exclude conditions covers. */
export const covers = (w: World, conds: readonly Cond[]) => w.groups.filter((g) => conds.every((c) => !c.values.length || c.values.includes(String(g.attributes[c.fact])) === (c.mode === "in"))).reduce((n, g) => n + g.people, 0);

export type Worked = { problems: string[]; card: ReadCard | null; after: Live | null; tests: number };
/** The draft as the engine sees it: the rules after the change, and anything the engine refuses, in words. */
export function work(w: World, live: Live, d: Draft, now: string): Worked {
  const rows = d.who.filter((c) => c.values.length);
  if (same(d.values, d.was) || (!d.ruleId && !rows.length)) return { problems: [], card: null, after: null, tests: 0 };
  const who = d.ruleId ? d.when.map((c) => (c.op === "range" ? { fact: c.fact, min: c.min ?? null, below: c.below ?? null } : { fact: c.fact, [c.op]: c.values.map(String) })) : rows.map((c) => ({ fact: c.fact, [c.mode]: c.values }));
  const values = (d.ruleId ? d.values : Object.fromEntries(Object.entries(d.values).filter(([k, v]) => !same(v, d.was[k])))) as Record<string, string | number | boolean | string[] | null>;
  const reason = d.why.trim().length >= 10 ? d.why.trim() : "Changed by HR policy, with a reason to follow.";
  let out: ReturnType<typeof toChange>;
  try {
    out = toChange({ title: "Change", effectiveFrom: d.from, topics: [], left: [], rules: [{ topic: d.q, who, about: d.about, kind: d.kind, values, reason, quote: "" }] },
      { live, facts: w.facts, text: "", document: `HR policy change, ${nice(now)}`, owner: OWNER, from: d.from });
  } catch (e) { return { problems: [e instanceof Error ? e.message : String(e)], card: null, after: null, tests: 0 }; }
  const ids = new Set(out.rules.map((r) => r.id)), card = out.cards[0] ?? null;
  const title = (id: string) => { const r = [...live.rules, ...out.rules].find((x) => x.id === id); return r ? `“${r.title}”` : id; };
  const problems = [...out.problems, ...out.left.map((x) => x.why), ...(card?.state === "same" ? ["This is what the rule book says already."] : [])]
    .map((p) => p.replace(/ Make one name the other.*$/, " Narrow one of them so they don't overlap.").replace(/\b\d{4}-\d{2}-\d{2}\b/g, nice).replace(/\b[A-Z][A-Z0-9]*(?:-[A-Z0-9]+)+( v\d+)?/g, (m) => title(m.replace(/ v\d+$/, ""))));
  const after: Live = { rules: [...live.rules.filter((r) => !ids.has(r.id)), ...out.rules], additions: mergeAdditions(live.additions, out.additions) };
  return { problems, card, after, tests: after.rules.reduce((n, r) => n + r.tests.length, 0) };
}

export type Diff = { about: string | null; before: PolicyOverviewLine | null; after: PolicyOverviewLine | null };
export type Share = { name: string; hit: number; all: number };
export type Impact = { q: Lookup; A: Engine; B: Engine; rows: { g: Group; diffs: Diff[] }[]; people: number; first: Diff | null; byUnit: Share[]; byLevel: Share[] };
/** Every group of people asked twice, with today's rules and with the change, on the day it starts. */
export function measure(w: World, live: Live, d: Draft, after: Live): Impact {
  const q = lookupOf(w, after, d.q)!, A = w.engine(live), B = w.engine(after);
  const lines = (e: Engine, attributes: Record<string, string>) => new Map((e.overview({ subject: { attributes }, asOf: d.from }).policies.find((p) => p.q === d.q)?.lines ?? []).map((l) => [l.about ?? "", l]));
  const sig = (l?: PolicyOverviewLine) => (l ? [l.parts.map((p) => p.value), l.needs] : null);
  const rows = w.groups.map((g) => { const a = lines(A, g.attributes), b = lines(B, g.attributes); return { g, diffs: [...new Set([...a.keys(), ...b.keys()])].filter((k) => !same(sig(a.get(k)), sig(b.get(k)))).map((k): Diff => ({ about: k || null, before: a.get(k) ?? null, after: b.get(k) ?? null })) }; });
  const hit = rows.filter((x) => x.diffs.length), sum = (list: typeof rows) => list.reduce((n, x) => n + x.g.people, 0);
  const by = (key: (g: Group) => string | undefined, names: Record<string, string>): Share[] => Object.entries(names).map(([id, name]) => ({ name, hit: sum(hit.filter((x) => key(x.g) === id)), all: sum(rows.filter((x) => key(x.g) === id)) })).filter((x) => x.all);
  return { q, A, B, rows, people: sum(hit), first: (hit[0] ?? rows[0])?.diffs[0] ?? null, byUnit: by((g) => g.place.facts.businessUnit, w.company.facts.businessUnit?.values ?? {}), byLevel: by((g) => g.level, w.levels) };
}
export type Told = { label: string; was: string; now: string; line: string; reason: string };
/** One changed line as a label and two values: "Privilege leave", "12 days a year", "15 days a year". */
export function told(q: Lookup, diff: Diff): Told {
  const part = (l: PolicyOverviewLine | null, name: string) => l?.parts.find((x) => x.name === name);
  const names = new Set([...(diff.before?.parts ?? []), ...(diff.after?.parts ?? [])].filter((p) => !same(part(diff.before, p.name)?.value, part(diff.after, p.name)?.value)).map((p) => p.name));
  const one = (line: PolicyOverviewLine | null) => {
    const parts = line?.parts.filter((p) => names.has(p.name)) ?? [], p = parts[0];
    if (line?.needs.length) return "Can’t say yet";
    if (!p) return "Not stated";
    if (parts.length > 1) return parts.map((x) => `${x.label}: ${x.words}`).join(" · ");
    // "15 days a year" reads as a value; "most days at a time" needs its label first.
    return !diff.about || q.topic || typeof p.value !== "number" ? p.words : /^(days|hours)\b/i.test(p.label) ? `${p.words} ${low(p.label)}` : `${p.label}: ${p.words}`;
  };
  const only = names.size === 1 ? [...(diff.after?.parts ?? []), ...(diff.before?.parts ?? [])].find((p) => names.has(p.name)) : null;
  const label = diff.about ?? (only ? only.label : q.title), now = one(diff.after);
  return { label, was: one(diff.before), now, line: now.includes(": ") ? `${label}, ${low(now)}` : `${label}: ${now}`, reason: diff.after?.reason ?? "" };
}

const CHECKS: Record<string, string> = { "leave.maxDays": "leave.check", "leave.notice": "leave.check", "extraHours.limits": "extraHours.check" };
export const checkedBy = (q: string) => CHECKS[q] ?? null;
export type FormCase = { words: string; was: { ok: boolean; reason: string }; now: { ok: boolean; reason: string } };
/** A request an app's form would check, sized so that the change decides it. */
export function formCase(w: World, d: Draft, impact: Impact, g: Group, diff: Diff): FormCase | null {
  const check = checkedBy(d.q), v = (line: PolicyOverviewLine | null, name: string) => { const x = line?.parts.find((p) => p.name === name)?.value; return typeof x === "number" ? x : null; };
  const pair = (name: string) => [v(diff.before, name), v(diff.after, name)] as const;
  let context: Record<string, string | number> | null = null, words = "";
  if ((d.q === "leave.maxDays" || d.q === "leave.notice") && diff.about) {
    const types = w.facts.facts.leaveType?.values ?? {}, leaveType = Object.keys(types).find((k) => types[k] === diff.about);
    if (!leaveType) return null;
    if (d.q === "leave.maxDays") {
      const [a, b] = pair("days"), days = a === null || b === null ? (a ?? b ?? 0) + 1 : Math.max(a, b);
      context = { leaveType, leaveLabel: diff.about, from: plus(d.from, 14), days, hoursUntilStart: 336, today: d.from }; words = `A request for ${days} ${days === 1 ? "day" : "days"} of ${low(diff.about)}`;
    } else {
      const [a, b] = pair("hours"), h = Math.max(a ?? 0, b ?? 0), days = v(diff.after, "fromDays") ?? v(diff.before, "fromDays") ?? 1;
      if (!h || a === b) return null;
      context = { leaveType, leaveLabel: diff.about, from: plus(d.from, Math.ceil(h / 24)), days, hoursUntilStart: h - 1, today: d.from }; words = `A request for ${days} ${days === 1 ? "day" : "days"} of ${low(diff.about)}, ${h - 1} hours ahead`;
    }
  } else if (d.q === "extraHours.limits") {
    const [a, b] = pair("maxPerDay"), [x, y] = pair("quarterCap");
    if (a !== b && a !== null && b !== null) { context = { usedHours: 0, hours: Math.max(a, b) }; words = `A claim for ${Math.max(a, b)} extra hours in one day`; }
    else if (x !== y && x !== null && y !== null) { context = { usedHours: Math.min(x, y) - 1, hours: 2 }; words = `A claim for 2 extra hours, with ${Math.min(x, y) - 1} already approved this quarter`; }
  }
  if (!check || !context) return null;
  const run = (e: Engine) => { const a = e.decide({ subject: { attributes: g.attributes }, asOf: d.from, questions: [{ q: check, context: context! }] }).answers[0]!, value = a.value as { ok?: boolean; within?: boolean } | null; return { ok: (value?.ok ?? value?.within) === true, reason: a.reason ?? "" }; };
  return { words, was: run(impact.A), now: run(impact.B) };
}
