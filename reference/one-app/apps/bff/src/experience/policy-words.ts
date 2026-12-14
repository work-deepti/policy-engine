// The Policy Engine's rules in words, for Studio's read-only Rules page:
// "Leave type is Casual leave", "Most days at a time: 3", "Starts on: 1 Apr".
// Pure: names for facts and their values are passed in.
import type { PolicyCondition, PolicyFact, PolicyQuestionInfo } from "@one/contract";

/** What a fact is called and what its values are called: "leaveType" → "Leave type", "CL" → "Casual leave". */
export type FactNames = Map<string, { label: string; values: Map<string, string> }>;

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const low = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
/** "backdateWithinYear" → "Backdate within year". */
export const humanise = (key: string) => cap(key.replace(/([A-Z])/g, " $1").toLowerCase().trim());
const or = (xs: string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} or ${xs.at(-1)}`);

/** One value as a person reads it: Yes, 25,000, 1 Apr. */
export function valueWords(v: unknown): string {
  if (v === null || v === undefined) return "none";
  if (typeof v === "boolean") return v ? "Yes" : "No";
  if (typeof v === "number") return v.toLocaleString("en-IN", { maximumFractionDigits: 1 });
  if (typeof v === "string") {
    const md = /^(\d{2})-(\d{2})$/.exec(v);
    return md && Number(md[1]) >= 1 && Number(md[1]) <= 12 ? `${Number(md[2])} ${MONTHS[Number(md[1]) - 1]}` : v;
  }
  return JSON.stringify(v);
}

const factLabel = (fact: string, names: FactNames) => names.get(fact)?.label ?? humanise(fact);
const factValue = (fact: string, v: PolicyFact | string | number | boolean, names: FactNames) =>
  typeof v === "string" ? names.get(fact)?.values.get(v) ?? v : valueWords(v);

/** A rule's conditions in words, one line each: "Leave type is Casual leave", "Site kind is not Plant". */
export function conditionWords(when: readonly PolicyCondition[], names: FactNames): string[] {
  return when.map((c) => `${factLabel(c.fact, names)} ${c.op === "in" ? "is" : "is not"} ${or(c.values.map((v) => factValue(c.fact, v, names)))}`);
}

/** The facts a check gives, in words: "Leave type: Casual leave · Site kind: Plant". */
export function factsWords(facts: Record<string, PolicyFact>, names: FactNames): string {
  const parts = Object.entries(facts).map(([k, v]) => `${factLabel(k, names)}: ${v === null ? "none" : factValue(k, v, names)}`);
  return parts.length ? parts.join(" · ") : "Anyone";
}

/** What a rule gives, in words, using the question's own names for the parts of its answer. */
export function givesWords(q: Pick<PolicyQuestionInfo, "yesNo" | "fields"> | undefined, v: unknown): string {
  if (q?.yesNo) return v === true ? "Yes" : v === false ? "No" : "No answer";
  if (v === null || v === undefined) return "Nothing";
  if (Array.isArray(v)) {
    return v.map((item) => (isObj(item) && typeof item.label === "string" ? `${item.label}${item.needsDetails === true && !/detail/i.test(item.label) ? " (asks for details)" : ""}` : valueWords(item))).join(", ") || "Nothing";
  }
  if (isObj(v)) {
    const labels = new Map((q?.fields ?? []).map((f) => [f.name, f.label]));
    return Object.entries(v).map(([k, x]) => `${cap(labels.get(k) ?? low(humanise(k)))}: ${valueWords(x)}`).join(" · ") || "Nothing";
  }
  return valueWords(v);
}
