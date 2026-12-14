// Ask HR answers (Studio phase 8): which answer a question gets, and the rule
// values an answer quotes. Pure, so Studio, the BFF and tests agree.
//
// Matching: answers are tried in order; the first whose words appear in the
// question answers it. A word matches a whole word of the question; a word
// ending in * matches any ending ("regularis*" matches "regularise"). A phrase
// ("form 16") matches those words in a row. Case and punctuation don't matter,
// and it works in any script.
//
// Rule values: an answer's text can quote a value of a Policy Engine rule as
// {{question:field}} or {{question:field:context}}, such as
// {{leave.notice:hours:PL}}. The engine's value for the person asking, today,
// replaces it, so an answer can never disagree with the rule.

/** One answer as the matcher sees it. */
export type Matchable = { id: string; order: number; keywords: string };

const WORD = /[\p{L}\p{M}\p{N}]+(?:[&'-][\p{L}\p{M}\p{N}]+)*\*?/gu;

/** The words and phrases an answer listens for, from its comma-separated list. */
export function keywordsOf(list: string): string[][] {
  return list.split(/[,\n;]/).map((k) => (k.toLowerCase().match(WORD) ?? [])).filter((k) => k.length > 0);
}

const wordsOf = (query: string) => query.toLowerCase().match(WORD)?.map((w) => w.replace(/\*$/, "")) ?? [];
const sameWord = (want: string, got: string) => (want.endsWith("*") ? got.startsWith(want.slice(0, -1)) : got === want);

/** Whether a question contains this keyword or phrase. */
export function hasKeyword(query: string, phrase: readonly string[]): boolean {
  const words = wordsOf(query);
  for (let i = 0; i + phrase.length <= words.length; i++)
    if (phrase.every((w, j) => sameWord(w, words[i + j]!))) return true;
  return false;
}

/** The answer a question gets: the first, by order then ID, with a keyword in it. */
export function pickAnswer<T extends Matchable>(query: string, answers: readonly T[]): T | null {
  const sorted = [...answers].sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
  return sorted.find((a) => keywordsOf(a.keywords).some((k) => hasKeyword(query, k))) ?? null;
}

// ---- rule values ----

export type RuleToken = { raw: string; question: string; field: string; context: string | null };
const TOKEN = /\{\{\s*([a-zA-Z][\w.]*):([a-zA-Z]\w*)(?::([A-Za-z0-9_-]+))?\s*\}\}/g;

/** The rule values a text quotes, in order. */
export function ruleTokensOf(text: string): RuleToken[] {
  return [...text.matchAll(TOKEN)].map((m) => ({ raw: m[0], question: m[1]!, field: m[2]!, context: m[3] ?? null }));
}

/** A token's key, the same however it was spaced: "leave.notice:hours:PL". */
export const tokenKey = (t: Pick<RuleToken, "question" | "field" | "context">) => `${t.question}:${t.field}${t.context ? `:${t.context}` : ""}`;

/** Braces that look like a rule value but aren't one ("{{leave}}", "{{ x }}"). */
export function strayBraces(text: string): string[] {
  return [...text.replace(TOKEN, "").matchAll(/\{\{[^}]*\}\}?|\{\{/g)].map((m) => m[0]);
}

/** The text with each token's value put in; null if any token has none (the caller then says it can't answer). */
export function fillRuleValues(text: string, values: ReadonlyMap<string, string | null>): string | null {
  let missing = false;
  const out = text.replace(TOKEN, (_raw, q: string, f: string, c?: string) => {
    const v = values.get(tokenKey({ question: q, field: f, context: c ?? null }));
    if (v === null || v === undefined) { missing = true; return ""; }
    return v;
  });
  return missing ? null : out;
}

/** How a rule value reads in a sentence: whole numbers with Indian grouping. */
export function formatRuleValue(v: unknown): string | null {
  if (typeof v === "number" && Number.isFinite(v)) return v.toLocaleString("en-IN", { maximumFractionDigits: 1 });
  if (typeof v === "string" && v.trim()) return v;
  return null;
}
