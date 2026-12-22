// The policy, as HR would say it, and what it means case by case. Made-up
// company, sites, states and numbers. Written before any format, by hand, so
// no format marks its own work.
export type Value = Record<string, unknown>;
export type Facts = Record<string, string | number | null>;
export type Case = { n: number; group: string; name: string; q: string; asOf: string; facts: Facts; expect: Value | null; needs?: string };

export const POLICY = [
  "Extra hours: at most 50 a quarter, warn from 42, at most 16 a day.",
  "Trainees: 24 a quarter, warn from 20, 10 a day, wherever they work.",
  "North plant, ramp-up, 1 Jan to 31 Mar 2027: 60 a quarter, warn from 52.",
  "State A law from 1 Feb 2027: never more than 48 a quarter (warn by 40). North plant is in State A.",
  "Privilege leave: 12 days a year; 15 from 5 years of service; 18 from 10 years. Casual leave: 6.",
  "South plant wage settlement, to 31 Dec 2027: workmen get at least 14 days of privilege leave.",
  "Privilege leave of 3 or more days needs 48 hours' notice; at South plant, 72. Casual leave needs none.",
  "Casual leave reasons: personal, family, festival, bank. North plant adds shift change.",
  "Travel approval: the manager; from ₹25,000 also the function head; from ₹1,00,000 also finance.",
  "Holidays 2027: 26 Jan, 15 Aug, 2 Oct. South plant adds 14 Jan.",
];

const stateOf: Record<string, string> = { North: "A", Hill: "A", South: "B", West: "C", East: "C" };
export const at = (site: string | null, employment = "permanent", service: number | null = 2): Facts => ({ site, state: site ? stateOf[site]! : null, employment, service });
const hrs = (cap: number, warn: number, maxDay = 16): Value => ({ cap, warn, maxDay });
const D = "2026-12-22", JAN = "2027-01-01", FEB = "2027-02-01", APR = "2027-04-01";
const REASONS = ["Personal", "Family", "Festival", "Bank"];
let n = 0;
const c = (group: string, name: string, q: string, asOf: string, facts: Facts, expect: Value | null, needs?: string): Case => ({ n: ++n, group, name, q, asOf, facts, expect, ...(needs ? { needs } : {}) });
const PL = { leaveType: "PL" }, CL = { leaveType: "CL" };

export const CASES: Case[] = [
  c("One rule for everyone", "Extra hours at West", "extraHours", D, at("West"), hrs(50, 42)),
  c("One rule for everyone", "Casual leave a year", "entitlement", D, { ...at("West"), ...CL }, { days: 6 }),
  c("One rule for everyone", "Privilege leave, 2 years' service", "entitlement", D, { ...at("West"), ...PL }, { days: 12 }),
  c("One group is different", "Trainee at West", "extraHours", D, at("West", "trainee"), hrs(24, 20, 10)),
  c("One group is different", "Notice at South", "notice", D, { ...at("South"), ...PL }, { fromDays: 3, hours: 72 }),
  c("One group is different", "Notice at West", "notice", D, { ...at("West"), ...PL }, { fromDays: 3, hours: 48 }),
  c("One group is different", "No notice for casual leave at South", "notice", D, { ...at("South"), ...CL }, { fromDays: null, hours: null }),
  c("Starts and ends on a date", "North, the day before ramp-up", "extraHours", "2026-12-31", at("North"), hrs(50, 42)),
  c("Starts and ends on a date", "North, the first day of ramp-up", "extraHours", JAN, at("North"), hrs(60, 52)),
  c("Starts and ends on a date", "West doesn't get the ramp-up", "extraHours", JAN, at("West"), hrs(50, 42)),
  c("Starts and ends on a date", "South workman after the settlement ends", "entitlement", "2028-01-01", { ...at("South", "workman"), ...PL }, { days: 12 }),
  c("Starts and ends on a date", "Before any rule", "extraHours", "2025-12-31", at("West"), null),
  c("Two exceptions meet", "Trainee at North in ramp-up", "extraHours", JAN, at("North", "trainee"), hrs(24, 20, 10)),
  c("Two exceptions meet", "Trainee at Hill under the state law", "extraHours", FEB, at("Hill", "trainee"), hrs(24, 20, 10)),
  c("Two exceptions meet", "South workman, 6 years: service beats the settlement", "entitlement", D, { ...at("South", "workman", 6), ...PL }, { days: 15 }),
  c("Two exceptions meet", "South workman, 12 years", "entitlement", D, { ...at("South", "workman", 12), ...PL }, { days: 18 }),
  c("A limit nobody may pass", "North in ramp-up once the state law starts", "extraHours", FEB, at("North"), hrs(48, 40)),
  c("A limit nobody may pass", "North after ramp-up", "extraHours", APR, at("North"), hrs(48, 40)),
  c("A limit nobody may pass", "Hill: same state, no ramp-up", "extraHours", FEB, at("Hill"), hrs(48, 40)),
  c("A limit nobody may pass", "West: another state", "extraHours", FEB, at("West"), hrs(50, 42)),
  c("A guarantee", "South workman, 2 years: the settlement's 14 days", "entitlement", D, { ...at("South", "workman"), ...PL }, { days: 14 }),
  c("A guarantee", "South permanent staff aren't covered by it", "entitlement", D, { ...at("South"), ...PL }, { days: 12 }),
  c("Bands", "Just under 5 years", "entitlement", D, { ...at("West", "permanent", 4.9), ...PL }, { days: 12 }),
  c("Bands", "Exactly 5 years", "entitlement", D, { ...at("West", "permanent", 5), ...PL }, { days: 15 }),
  c("Bands", "Exactly 10 years", "entitlement", D, { ...at("West", "permanent", 10), ...PL }, { days: 18 }),
  c("Bands", "Travel for ₹24,999", "approvers", D, { ...at("West"), amount: 24_999 }, { list: ["Manager"] }),
  c("Bands", "Travel for ₹25,000", "approvers", D, { ...at("West"), amount: 25_000 }, { list: ["Manager", "Function head"] }),
  c("Bands", "Travel for ₹1,00,000", "approvers", D, { ...at("West"), amount: 100_000 }, { list: ["Manager", "Function head", "Finance"] }),
  c("Lists", "Casual leave reasons at West", "reasons", D, { ...at("West"), ...CL }, { list: REASONS }),
  c("Lists", "North adds one reason", "reasons", D, { ...at("North"), ...CL }, { list: [...REASONS, "Shift change"] }),
  c("Lists", "Holidays at West", "holidays", JAN, at("West"), { list: ["26 Jan", "15 Aug", "2 Oct"] }),
  c("Lists", "South adds one holiday", "holidays", JAN, at("South"), { list: ["26 Jan", "15 Aug", "2 Oct", "14 Jan"] }),
  c("Something isn't known", "Site not known, in ramp-up: can't say", "extraHours", JAN, at(null), null, "site"),
  c("Something isn't known", "Site not known, before it matters", "extraHours", D, at(null), hrs(50, 42)),
  c("Something isn't known", "Trainee, site not known: the answer is the same anywhere", "extraHours", JAN, at(null, "trainee"), hrs(24, 20, 10)),
  c("Something isn't known", "Service not known, privilege leave: can't say", "entitlement", D, { ...at("West", "permanent", null), ...PL }, null, "service"),
  c("Something isn't known", "Service not known, casual leave: doesn't matter", "entitlement", D, { ...at("West", "permanent", null), ...CL }, { days: 6 }),
  c("Something isn't known", "A leave type no rule covers", "entitlement", D, { ...at("West"), leaveType: "XX" }, null),
];

/** Changes HR will ask for, and what must be true afterwards. Everything not named must stay as it was. */
export const CHANGES: { id: string; name: string; expect: [string, string, Facts, Value][] }[] = [
  { id: "daily", name: "Daily limit goes from 16 to 12 hours for everyone but trainees, from 1 Jan 2027", expect: [
    ["extraHours", JAN, at("West"), hrs(50, 42, 12)], ["extraHours", JAN, at("North"), hrs(60, 52, 12)], ["extraHours", JAN, at("Hill"), hrs(50, 42, 12)],
    ["extraHours", FEB, at("North"), hrs(48, 40, 12)], ["extraHours", FEB, at("Hill"), hrs(48, 40, 12)], ["extraHours", JAN, at("North", "trainee"), hrs(24, 20, 10)], ["extraHours", D, at("West"), hrs(50, 42)]] },
  { id: "reason", name: "Add \"Wedding\" to everyone's casual leave reasons, from 1 Jan 2027", expect: [
    ["reasons", JAN, { ...at("West"), ...CL }, { list: [...REASONS, "Wedding"] }], ["reasons", JAN, { ...at("North"), ...CL }, { list: [...REASONS, "Wedding", "Shift change"] }], ["reasons", D, { ...at("West"), ...CL }, { list: REASONS }]] },
  { id: "both", name: "Trainees at North get 30 hours a quarter (warn from 26), from 1 Apr 2027", expect: [
    ["extraHours", APR, at("North", "trainee"), hrs(30, 26, 10)], ["extraHours", APR, at("Hill", "trainee"), hrs(24, 20, 10)], ["extraHours", APR, at("North"), hrs(48, 40)], ["extraHours", FEB, at("North", "trainee"), hrs(24, 20, 10)]] },
  { id: "law", name: "The State A law drops from 48 to 45 hours (warn by 37), from 1 Jul 2027", expect: [
    ["extraHours", "2027-07-01", at("North"), hrs(45, 37)], ["extraHours", "2027-07-01", at("Hill"), hrs(45, 37)], ["extraHours", "2027-07-01", at("Hill", "trainee"), hrs(24, 20, 10)], ["extraHours", "2027-06-30", at("Hill"), hrs(48, 40)]] },
  { id: "site", name: "A new site, East, needs only 24 hours' notice, from 1 Jan 2027", expect: [
    ["notice", JAN, { ...at("East"), ...PL }, { fromDays: 3, hours: 24 }], ["notice", JAN, { ...at("West"), ...PL }, { fromDays: 3, hours: 48 }], ["notice", JAN, { ...at("South"), ...PL }, { fromDays: 3, hours: 72 }]] },
  // Added after the first run, when layers and pages came out level: does a legal maximum stay a maximum?
  { id: "below", name: "Hill plant lowers its own cap to 40 hours (warn from 34), from 1 Jan 2027, below the law's 48", expect: [
    ["extraHours", JAN, at("Hill"), hrs(40, 34)], ["extraHours", FEB, at("Hill"), hrs(40, 34)], ["extraHours", FEB, at("Hill", "trainee"), hrs(24, 20, 10)], ["extraHours", FEB, at("North"), hrs(48, 40)]] },
  { id: "extend", name: "The South settlement is extended to 31 Dec 2028", expect: [
    ["entitlement", "2028-06-01", { ...at("South", "workman"), ...PL }, { days: 14 }], ["entitlement", "2028-06-01", { ...at("South", "workman", 6), ...PL }, { days: 15 }], ["entitlement", "2029-01-01", { ...at("South", "workman"), ...PL }, { days: 12 }]] },
];
