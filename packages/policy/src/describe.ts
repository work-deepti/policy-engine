// A question's rules as a page someone can read: the usual answer, then the
// exceptions, then the limits, in words.
import type { PolicyPage, PolicyPageLine } from "@one/contract";
import type { FactList } from "./analysis.ts";
import { QUESTIONS, type Lookup, type Questions } from "./questions.ts";
import type { Condition, Rule, RuleVersion } from "./rule.ts";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const low = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
const either = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} or ${xs.at(-1)}`);
const human = (key: string) => key.replace(/([A-Z])/g, " $1").toLowerCase().trim();

function words(v: unknown): string {
  if (v === null || v === undefined) return "none";
  if (typeof v === "boolean") return v ? "Yes" : "No";
  if (typeof v === "number") return v.toLocaleString("en-IN");
  if (Array.isArray(v)) return v.map(words).join(", ");
  if (typeof v === "object") { const o = v as Record<string, unknown>; return String(o.label ?? o.name ?? JSON.stringify(o)); }
  const date = /^(?:(\d{4})-)?(\d{2})-(\d{2})$/.exec(String(v));
  return date ? `${Number(date[3])} ${MONTHS[Number(date[2]) - 1]}${date[1] ? ` ${date[1]}` : ""}` : String(v);
}

/** One value of an answer, in words: "₹4,860 a night" for a topic that says so. */
export function valueWords(q: Lookup, part: string, v: unknown): string {
  const f = q.topic?.fields.find((x) => x.name === part);
  if (!f) return words(v);
  if (v === null || v === undefined) return "not stated";
  if (f.type === "choice") return f.choices?.[String(v)] ?? String(v);
  if (f.type === "steps") return (v as string[]).join(", then ");
  if (f.type === "time") { const [h = 0, m = 0] = String(v).split(":").map(Number); return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`; }
  return `${f.type === "money" ? "₹" : ""}${words(v)}${f.unit ? ` ${f.unit}` : ""}`;
}

function condition(c: Condition, list: FactList | null): string {
  const fact = list?.facts[c.fact], label = low(fact?.label ?? human(c.fact));
  if (c.op === "range") {
    if (c.below === undefined) return `${label} is ${words(c.min)} or more`;
    return c.min ? `${label} is ${words(c.min)} or more and under ${words(c.below)}` : `${label} is under ${words(c.below)}`;
  }
  return `${label} is ${c.op === "in" ? "" : "not "}${either(c.values.map((v) => fact?.values?.[String(v)] ?? words(v)))}`;
}

function does(q: Lookup, v: RuleVersion): string {
  const part = (k: string) => cap(q.fields[k] ?? human(k));
  const each = (o: Record<string, unknown> | undefined, how = "") => Object.entries(o ?? {}).map(([k, x]) => `${part(k)}: ${how}${valueWords(q, k, x)}`);
  if (!v.changes) return v.gives && typeof v.gives === "object" && !Array.isArray(v.gives) ? each(v.gives as Record<string, unknown>).join(" · ") : words(v.gives);
  const { set, add, remove, atMost, atLeast } = v.changes;
  return [...each(set), ...(add ? [`Also ${words(add)}`] : []), ...(remove ? [`Never ${words(remove)}`] : []), ...each(atMost, "never more than "), ...each(atLeast, "never less than ")].join(" · ");
}

const ORDER = { usual: 0, exception: 1, limit: 2 } as const;
/** Who a version is for: "Everyone", or its conditions in words. */
export const whoWords = (when: readonly Condition[], list: FactList | null) => (when.length ? cap(when.map((c) => condition(c, list)).join(", and ")) : "Everyone");
/** What a version says: "Hotel a night: ₹4,860". */
export const doesWords = does;
/** A field's label as a heading. */
export const labelOf = (q: Lookup, part: string) => cap(q.fields[part] ?? human(part));

export function describePages(rules: readonly Rule[], list: FactList | null, asOf: string, questions: Questions = QUESTIONS): PolicyPage[] {
  return Object.entries(questions).flatMap(([id, q]) => {
    const mine = rules.filter((r) => r.question === id);
    if (q.kind !== "lookup" || !mine.length) return [];
    const lines = mine.flatMap((r) => r.versions.map((v): PolicyPageLine & { depth: number } => {
      // Conditions on what is asked (the leave type) don't make a line an exception; conditions on the person do.
      const person = v.when.filter((c) => !q.context.includes(c.fact)).length;
      const { set, add } = v.changes ?? {};
      return {
        ruleId: r.id, version: v.version, title: r.title, owner: r.owner, depth: v.when.length,
        kind: v.changes && !set && !add ? "limit" : person || v.changes ? "exception" : "usual",
        who: whoWords(v.when, list),
        does: does(q, v), reason: v.reason, from: v.from, until: v.until,
        state: asOf < v.from ? "next" : v.until !== null && v.until < asOf ? "past" : "now",
        overrides: v.overrides ?? [], source: v.source ?? null,
      };
    }));
    lines.sort((a, b) => ORDER[a.kind] - ORDER[b.kind] || a.depth - b.depth || (a.ruleId < b.ruleId ? -1 : a.ruleId > b.ruleId ? 1 : a.version - b.version));
    return [{ question: id, title: q.title, lines: lines.map(({ depth: _d, ...l }) => l) }];
  });
}
