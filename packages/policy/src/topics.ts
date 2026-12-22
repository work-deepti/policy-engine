// Topics: kinds of policy added as data (decision P9). A policy the code has
// never seen, such as a relocation allowance, brings its own title, values and
// what they depend on; rules then answer it like any other lookup, and it is
// approved, released and rolled back with them. Anything that has to be worked
// out from several answers (a check) is still code.
import type { PolicyAdditions, PolicyTopic, PolicyTopicField } from "@one/contract";
import { z } from "zod";
import type { FactList } from "./analysis.ts";
import { QUESTIONS, type Lookup, type Questions } from "./questions.ts";

export const NO_ADDITIONS: PolicyAdditions = { topics: [], words: {} };
export const addsNothing = (a: PolicyAdditions | null | undefined) => !a || (!a.topics.length && !Object.keys(a.words).length);

function schemaOf(f: PolicyTopicField): z.ZodType {
  switch (f.type) {
    case "number": case "money": return z.number().nonnegative();
    case "yesNo": return z.boolean();
    case "choice": return z.enum(Object.keys(f.choices!) as [string, ...string[]]);
    case "text": return z.string().min(1).max(300);
    case "time": return z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
    case "steps": return z.array(z.string().min(2).max(60)).min(1).max(8);
  }
}
const lookupOf = (t: PolicyTopic): Lookup => ({
  kind: "lookup", title: t.title, yesNo: false, context: t.asks.map((a) => a.name), topic: t,
  value: z.object(Object.fromEntries(t.fields.map((f) => [f.name, schemaOf(f).nullable()]))),
  fields: Object.fromEntries(t.fields.map((f) => [f.name, f.label])),
});

/** What stops these additions being used. */
export function badAdditions(added: PolicyAdditions, facts: FactList | null): string[] {
  const out: string[] = [], seen = new Set<string>(), asks = new Map<string, string>();
  for (const t of added.topics) {
    if (Object.hasOwn(QUESTIONS, t.id)) out.push(`${t.id}: the engine already has this question.`);
    if (seen.has(t.id)) out.push(`${t.id}: the topic is added twice.`);
    seen.add(t.id);
    for (const list of [t.fields, t.asks]) if (new Set(list.map((x) => x.name)).size !== list.length) out.push(`${t.id}: a name is used twice.`);
    for (const a of t.asks) {
      if (facts && Object.hasOwn(facts.facts, a.name)) out.push(`${t.id}: "${a.name}" is already a fact about people or requests. Use another name.`);
      const before = asks.get(a.name);
      if (before && before !== a.label) out.push(`${t.id}: "${a.name}" means something else in another topic.`);
      asks.set(a.name, a.label);
    }
  }
  for (const fact of Object.keys(added.words)) {
    if (!facts || !Object.hasOwn(facts.facts, fact)) out.push(`"${fact}" isn't a fact callers send, so it can't get new words.`);
    else if (!facts.facts[fact]!.values) out.push(`"${fact}" takes any word already.`);
  }
  return out;
}

export const questionsWith = (added: PolicyAdditions | null | undefined): Questions =>
  addsNothing(added) ? QUESTIONS : { ...QUESTIONS, ...Object.fromEntries(added!.topics.map((t) => [t.id, lookupOf(t)])) };

/** The tenant's words, with what topics ask about and any new values. */
export function factsWith(facts: FactList | null, added: PolicyAdditions | null | undefined): FactList | null {
  if (!facts || addsNothing(added)) return facts;
  const out = structuredClone(facts);
  for (const [fact, words] of Object.entries(added!.words)) if (out.facts[fact]?.values) Object.assign(out.facts[fact].values, words);
  for (const a of added!.topics.flatMap((t) => t.asks)) {
    const was = out.facts[a.name];
    out.facts[a.name] = { label: a.label, values: { ...was?.values, ...a.choices }, kind: "word", whenMissing: "unknown", sent: true };
  }
  return out;
}

/** `more` on top of `now`: a topic in both takes `more`'s wording. */
export function mergeAdditions(now: PolicyAdditions, more: PolicyAdditions): PolicyAdditions {
  const topics = new Map([...now.topics, ...more.topics].map((t) => [t.id, t]));
  const words = structuredClone(now.words);
  for (const [fact, w] of Object.entries(more.words)) words[fact] = { ...words[fact], ...w };
  return { topics: [...topics.values()], words };
}

/** What a released topic may not do: lose or change something rules and apps already rely on. It may gain choices, and new names for people to read. */
export function changedTopics(now: PolicyAdditions, next: PolicyAdditions): string[] {
  const out: string[] = [];
  for (const was of now.topics) {
    const t = next.topics.find((x) => x.id === was.id);
    if (!t) { out.push(`${was.id}: a released topic can't be removed.`); continue; }
    const lost = (a: Record<string, string> | null, b: Record<string, string> | null) => Object.keys(a ?? {}).some((k) => !Object.hasOwn(b ?? {}, k));
    if (was.fields.length !== t.fields.length || was.fields.some((f) => { const g = t.fields.find((x) => x.name === f.name); return !g || g.type !== f.type || g.unit !== f.unit || lost(f.choices, g.choices); }))
      out.push(`${was.id}: apps already use this topic, so its values can't change. Add a new topic for more.`);
    if (was.asks.length !== t.asks.length || was.asks.some((a) => { const b = t.asks.find((x) => x.name === a.name); return !b || lost(a.choices, b.choices); }))
      out.push(`${was.id}: apps already use this topic, so what it asks can't change. Add a new topic instead.`);
  }
  return out;
}
