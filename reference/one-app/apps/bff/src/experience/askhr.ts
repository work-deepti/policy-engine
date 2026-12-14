// Ask HR (Studio phase 8): a question gets the first Studio answer whose words
// are in it, in the asker's language, with the rule values it quotes put in
// from the Policy Engine for that person today. No answer fits: the help
// desk's own reply (raise a ticket). A rule value the engine can't give means
// no answer, never a guessed number (fail closed, docs/policy/PLAN.md 1.4).
import { fillRuleValues, formatRuleValue, isLang, localise, pickAnswer, ruleTokensOf, tokenKey, type CompiledAnswer, type Lang } from "@one/blocks";
import type { AskHrAnswer, Employee, PolicyQuestion, PolicySubject, StudioRuleValue } from "@one/contract";
import { now } from "../clock.ts";
import { istDate } from "../dates.ts";
import type { Ports } from "../ports.ts";
import { tenant } from "../tenant.ts";
import { viewerOf } from "./audience.ts";
import type { Screens } from "./screens.ts";

const MEMO_MS = 60_000;
const MEMO_SIZE = 2000;

/** A value an answer can quote: the engine's question, the part of its answer, and the context it's asked in. */
type ValueSpec = { token: string; label: string; question: string; field: string; context: Record<string, string> };

/**
 * The rule values a text can quote, from the engine's catalogue: each lookup's
 * fields, once per leave type for a question asked about a leave type. Read
 * at most once a minute; the engine's answer for a person is kept as long.
 */
export function createRuleValues(ports: Ports) {
  let specs: { at: number; list: ValueSpec[] } | null = null;
  async function catalogue(): Promise<ValueSpec[]> {
    if (specs && Date.now() - specs.at < MEMO_MS) return specs.list;
    const [c, leaveTypes] = await Promise.all([ports.policy.catalogue(), ports.time.leaveTypes()]);
    const list: ValueSpec[] = [];
    for (const q of c.questions) for (const f of q.fields) {
      if (q.context.length === 0) list.push({ token: tokenKey({ question: q.id, field: f.name, context: null }), label: `${q.title}: ${f.label}`, question: q.id, field: f.name, context: {} });
      else if (q.context.length === 1 && q.context[0] === "leaveType")
        for (const t of leaveTypes) list.push({ token: tokenKey({ question: q.id, field: f.name, context: t.code }), label: `${t.label}: ${f.label}`, question: q.id, field: f.name, context: { leaveType: t.code } });
    }
    specs = { at: Date.now(), list };
    return list;
  }

  const memo = new Map<string, { at: number; values: Map<string, string | null> }>();
  /** The engine's value of each token for this person today; null for one it can't give. */
  async function valuesFor(subject: PolicySubject, today: string, tokens: readonly string[]): Promise<Map<string, string | null>> {
    const wanted = [...new Set(tokens)].sort();
    const key = `${today}|${wanted.join(",")}|${JSON.stringify(subject.attributes)}`;
    const hit = memo.get(key);
    if (hit && Date.now() - hit.at < MEMO_MS) return hit.values;
    const none = new Map(wanted.map((t) => [t, null] as [string, string | null]));
    let byToken: Map<string, ValueSpec>;
    try { byToken = new Map((await catalogue()).map((s) => [s.token, s])); } catch { return none; }
    const asked = wanted.map((t) => byToken.get(t)).filter((s): s is ValueSpec => !!s);
    const questions: PolicyQuestion[] = [...new Map(asked.map((s) => [`${s.question}|${JSON.stringify(s.context)}`, { q: s.question, context: s.context }])).values()];
    let answers;
    try { answers = questions.length ? await ports.policy.decide(subject, today, questions) : []; } catch { return none; }
    const values = new Map(none);
    for (const s of asked) {
      const i = questions.findIndex((q) => q.q === s.question && JSON.stringify(q.context) === JSON.stringify(s.context));
      const a = answers[i];
      const v = a && !a.error && a.value && typeof a.value === "object" ? (a.value as Record<string, unknown>)[s.field] : null;
      values.set(s.token, formatRuleValue(v));
    }
    memo.set(key, { at: Date.now(), values });
    if (memo.size > MEMO_SIZE) memo.delete(memo.keys().next().value!);
    return values;
  }

  return {
    /** Every value Studio can quote, with today's value for this person. */
    async list(subject: PolicySubject, today: string): Promise<StudioRuleValue[]> {
      const list = await catalogue();
      const values = await valuesFor(subject, today, list.map((s) => s.token));
      return list.map((s) => ({ token: s.token, label: s.label, today: values.get(s.token) ?? null }));
    },
    /** The tokens lint accepts. */
    tokens: async () => (await catalogue()).map((s) => s.token),
    /** Each token's name: "Privilege leave: hours' notice". */
    labels: async () => new Map((await catalogue()).map((s) => [s.token, s.label])),
    valuesFor,
  };
}
export type RuleValues = ReturnType<typeof createRuleValues>;

const languageOf = (e: Employee): Lang => (isLang(e.language) ? e.language : "en");
const subjectOf = (e: Employee, today: string): PolicySubject => ({ employeeId: e.id, attributes: viewerOf(e, today) });

type Shown = { topic: string; answer: string; citations: AskHrAnswer["citations"]; action?: { label: string; href: string }; escalate: CompiledAnswer["escalate"]; related: { question: string }[] };

export function createAskHr(ports: Ports, screens: Screens, values: RuleValues) {
  return {
    /** What Ask HR says to this person (a Studio preview's drafts included), and which answer said it. */
    async ask(e: Employee, query: string): Promise<{ answer: AskHrAnswer; answeredBy: string | null }> {
      const studio = await screens.answers(e);
      const hit = studio ? pickAnswer(query, studio.answers) : null;
      if (!hit) return { answer: await ports.help.ask(query), answeredBy: null };
      const a = localise(hit, languageOf(e)) as Shown;
      const tokens = ruleTokensOf(a.answer).map(tokenKey);
      const today = istDate(now());
      const text = tokens.length ? fillRuleValues(a.answer, await values.valuesFor(subjectOf(e, today), today, tokens)) : a.answer;
      const base = {
        query, matchedTopic: a.topic, citations: a.citations,
        escalateCategory: a.escalate.category, escalateSubcategory: a.escalate.subcategory,
        relatedQuestions: a.related.map((r) => r.question),
      };
      if (text === null) return {
        answeredBy: hit.id,
        answer: {
          ...base, suggestedAction: null,
          answer: `This answer quotes a rule that can't be read right now, so it isn't shown rather than risk a wrong number. Raise it in ${tenant.systems.helpdesk?.name ?? "the help desk"} below and the team will answer.`,
        },
      };
      return { answeredBy: hit.id, answer: { ...base, answer: text, suggestedAction: a.action ?? null } };
    },
  };
}
export type AskHr = ReturnType<typeof createAskHr>;
