// The questions the engine answers (docs/policy/PLAN.md, 1.2). A lookup is
// answered by one rule: the one in force for this person on the day. A check
// applies several lookups to facts the caller sends (dates, hours used), so
// what a rule means is worked out here, once, for every app that asks.
import { PolicyAccessAction, type PolicyTopic } from "@one/contract";
import { z } from "zod";

const isoDay = z.iso.date();
const amount = z.number().nonnegative();
/** A check can't be worked out without every rule it reads. */
const uncovered = (what: string[]) => ({ value: null, reason: `No rule covers ${what.join(" or ")} for this person on this day, so this can't be checked.` });

const unique = <T>(key: (x: T) => string) => (list: T[]) => new Set(list.map(key)).size === list.length;
const reason = z.object({ code: z.string().min(1).max(12), label: z.string().min(2).max(60), needsDetails: z.boolean() });

/** A lookup: one rule answers it. `fields` names the parts of its answer a text may quote ("hours" → "hours' notice"). */
export type Lookup = { kind: "lookup"; title: string; yesNo: boolean; context: readonly string[]; value: z.ZodType; fields: Readonly<Record<string, string>>; /** Set for a topic added as data. */ topic?: PolicyTopic };
export type Answered = { value: unknown; ruleId: string | null };
export type Ask = (q: string, context?: Record<string, unknown>) => Answered;
export type Check = {
  kind: "check"; title: string; context: readonly string[]; uses: readonly string[];
  /** Raise this whenever `run` changes what it says: it is part of the rule set's hash, so callers drop cached answers. */
  revision: number;
  /** What each context fact must be. Anything else is "bad-context", never a guess. */
  input: z.ZodType;
  run: (ctx: Record<string, unknown>, ask: Ask) => { value: unknown; reason: string };
};
export type Question = Lookup | Check;
/** The questions a rule set can answer: the ones below, and the topics it adds (topics.ts). */
export type Questions = Readonly<Record<string, Question>>;

const lookup = (title: string, context: string[], value: z.ZodType, fields: Record<string, string> = {}, yesNo = false): Lookup => ({ kind: "lookup", title, yesNo, context, value, fields });

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : NaN);
const str = (v: unknown) => (typeof v === "string" ? v : "");
const hours = (h: number) => `${Number.isInteger(h) ? h : h.toFixed(1)} h`;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const day = (iso: string) => `${Number(iso.slice(8, 10))} ${MONTHS[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`;

export const QUESTIONS: Record<string, Question> = {
  // --- Leave ---
  "leave.entitlement": lookup("Days of a leave type a year", ["leaveType"], z.object({ annualDays: z.number().nonnegative() }), { annualDays: "days a year" }),
  "leave.reasons": lookup("Reasons someone can pick for a leave type", ["leaveType"], z.array(reason).min(1).refine((list) => list.filter((r) => r.needsDetails).length <= 1, "At most one reason asks for details.").refine(unique((r: { code: string }) => r.code), "A reason is in the list twice.")),
  "leave.maxDays": lookup("Most days of a leave type at a time", ["leaveType"], z.object({ days: z.number().positive().nullable() }), { days: "most days at a time" }),
  "leave.notice": lookup("Notice a leave type needs", ["leaveType"], z.object({ fromDays: z.number().positive().nullable(), hours: z.number().positive().nullable() }), { fromDays: "days from which notice is needed", hours: "hours' notice" }),
  "leave.year": lookup("When the leave year starts, and whether past leave can be applied for", [], z.object({ startsOn: z.string().regex(/^\d{2}-\d{2}$/), backdateWithinYear: z.boolean() })),
  "leave.carryForward": lookup("Days of a leave type that carry into the next year", ["leaveType"], z.object({ days: z.number().nonnegative() }), { days: "days that carry forward" }),

  // Can this leave be applied for? Policy only: the balance, overlaps and the
  // dates themselves are the HR system's to check.
  "leave.check": {
    kind: "check", title: "Whether a leave request meets the leave rules", uses: ["leave.year", "leave.maxDays", "leave.notice"],
    context: ["leaveType", "leaveLabel", "from", "days", "hoursUntilStart", "today"],
    revision: 2,
    input: z.object({ leaveType: z.string().min(1), leaveLabel: z.string(), from: isoDay, days: amount, hoursUntilStart: z.number(), today: isoDay }),
    run(ctx, ask) {
      const type = str(ctx.leaveType), label = str(ctx.leaveLabel) || type, from = str(ctx.from), today = str(ctx.today);
      const days = num(ctx.days), until = num(ctx.hoursUntilStart);
      const blockers: { message: string; ruleId: string | null }[] = [];
      const year = ask("leave.year"), max = ask("leave.maxDays", { leaveType: type }), notice = ask("leave.notice", { leaveType: type });
      const missing = [year.value ? "" : "the leave year", max.value ? "" : "the most days at a time", notice.value ? "" : "the notice needed"].filter(Boolean);
      if (missing.length) return uncovered(missing);
      const y = year.value as { startsOn: string; backdateWithinYear: boolean };
      if (from < today) {
        const thisYear = `${today.slice(0, 4)}-${y.startsOn}`;
        const start = thisYear <= today ? thisYear : `${Number(today.slice(0, 4)) - 1}-${y.startsOn}`;
        if (!y.backdateWithinYear) blockers.push({ message: `${label} can't start in the past.`, ruleId: year.ruleId });
        else if (from < start) blockers.push({ message: `Leave can be applied for any day from ${day(start)}. Earlier leave years are closed.`, ruleId: year.ruleId });
      }
      const maxDays = (max.value as { days: number | null }).days;
      if (maxDays !== null && days > maxDays) blockers.push({ message: `${label} is up to ${maxDays} days at a time.`, ruleId: max.ruleId });
      const n = notice.value as { fromDays: number | null; hours: number | null };
      if (n.hours && (n.fromDays === null || days >= n.fromDays) && until < n.hours)
        blockers.push({ message: `${label}${n.fromDays ? ` of ${n.fromDays}+ days` : ""} needs ${n.hours} hours' notice, so shift handover can be confirmed.`, ruleId: notice.ruleId });
      return {
        value: { ok: blockers.length === 0, blockers },
        reason: blockers.length ? blockers.map((b) => b.message).join(" ") : `This ${label.toLowerCase()} meets the leave rules.`,
      };
    },
  },

  // --- Extra hours ---
  "extraHours.limits": lookup("Caps on approved extra hours", [], z.object({ quarterCap: z.number().positive(), nearCapFrom: z.number().positive(), maxPerDay: z.number().positive().max(24) }).refine((v) => v.nearCapFrom <= v.quarterCap, "It warns after the cap."),
    { quarterCap: "hours a quarter, at most", nearCapFrom: "hours from which it warns", maxPerDay: "hours a day, at most" }),
  "extraHours.check": {
    kind: "check", title: "Whether extra hours fit the quarter's cap", uses: ["extraHours.limits"],
    context: ["usedHours", "hours"],
    revision: 2,
    input: z.object({ usedHours: amount, hours: amount }),
    run(ctx, ask) {
      const limits = ask("extraHours.limits");
      const l = limits.value as { quarterCap: number; nearCapFrom: number; maxPerDay: number } | null;
      if (!l) return { value: null, reason: "No rule caps extra hours for this person." };
      const used = num(ctx.usedHours), h = num(ctx.hours), after = used + h;
      const within = after <= l.quarterCap && h <= l.maxPerDay;
      const value = { within, nearCap: within && after >= l.nearCapFrom, capHours: l.quarterCap, leftHours: Math.max(0, l.quarterCap - used), leftAfter: Math.max(0, l.quarterCap - after), overDay: h > l.maxPerDay };
      return {
        value,
        reason: h > l.maxPerDay ? `At most ${hours(l.maxPerDay)} of extra hours in a day.`
          : !within ? `Approved extra hours are capped at ${hours(l.quarterCap)} a quarter; ${hours(value.leftHours)} are left.`
          : `Within the ${hours(l.quarterCap)} quarter cap; ${hours(value.leftAfter)} left after this.`,
      };
    },
  },

  // --- Travel and the working day (no tenant has rules for these yet) ---
  "travel.limits": lookup("Travel limits", [], z.object({ hotelPerNight: amount, dailyAllowance: amount, cabin: z.enum(["economy", "premium", "business"]), selfApproveUpTo: amount }),
    { hotelPerNight: "₹ a night for a hotel, at most", dailyAllowance: "₹ a day on tour", selfApproveUpTo: "₹ a trip without approval, at most" }),
  "workday.pattern": lookup("The working day", [], z.object({ start: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/), weeklyOff: z.enum(["sunday", "alternate-saturdays", "weekend"]) })),

  // --- Calendars and approvals (no tenant has rules for these yet) ---
  "calendar.holidays": lookup("Holidays", [], z.array(z.object({ date: isoDay, name: z.string().min(2).max(60) })).refine(unique((h: { date: string }) => h.date), "A day is in the list twice.")),
  // `amountInr` is 0 for a request that isn't about money.
  "approvals.steps": lookup("Who approves a request, in order", ["request", "amountInr"], z.array(z.object({ role: z.string().regex(/^[a-z][a-z-]{1,39}$/), label: z.string().min(2).max(60) })).min(1).refine(unique((s: { role: string }) => s.role), "A step is in the list twice.")),

  // --- Access: asked through the engine's `access`, which works out how the two people are linked (access.ts) ---
  "access.rights": lookup("What someone may do with a kind of someone's data", ["data"], z.array(PolicyAccessAction)),

  // --- Eligibility (yes or no): Studio can aim a placement at these ---
  "eligibility.extraHours": lookup("Can claim extra hours", [], z.boolean(), {}, true),
};

export const questionOf = (questions: Questions, q: string): Question | null => (Object.hasOwn(questions, q) ? questions[q]! : null);
