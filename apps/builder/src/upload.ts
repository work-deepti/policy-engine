// What the upload page runs in the browser: the reader's checks and the real
// engine, with the tenant's rule files as the rules that are live today.
import { FactList } from "../../../packages/policy/src/analysis.ts";
import { valueWords } from "../../../packages/policy/src/describe.ts";
import { Rule } from "../../../packages/policy/src/rule.ts";
import facts from "../../../config/policy/msil/_facts.json" with { type: "json" };
import eligibility from "../../../config/policy/msil/eligibility.json" with { type: "json" };
import extraHours from "../../../config/policy/msil/extra-hours.json" with { type: "json" };
import entitlement from "../../../config/policy/msil/leave-entitlement.json" with { type: "json" };
import limits from "../../../config/policy/msil/leave-limits.json" with { type: "json" };
import reasons from "../../../config/policy/msil/leave-reasons.json" with { type: "json" };
export { createEngine } from "../../../packages/policy/src/engine.ts";
export { joinReadings, readingPrompt, takeReading, toChange } from "../../../packages/policy/src/reading.ts";
export { mergeAdditions, questionsWith } from "../../../packages/policy/src/topics.ts";
export { valueWords };
export const FACTS = FactList.parse(facts);
export const RULES = [...eligibility, ...extraHours, ...entitlement, ...limits, ...reasons].map((r) => Rule.parse(r));
