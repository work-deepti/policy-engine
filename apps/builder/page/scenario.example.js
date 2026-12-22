// The company the builder opens with: its units, places, levels, people and
// sample policies. Every value here is made up for the walkthrough.
window.SCENARIO = (() => {
  const who = (x = {}) => ({ businessUnit: [], vertical: [], division: [], department: [], locationId: [], level: [], ...x });
  const is = (value, how = "set") => ({ how, value });
  const above = ["GM", "DGM", "SM", "MGR"];
  const live = [
    { id: "TR-1", topic: "travel", base: true, who: who(), set: { hotel: is(4000), daily: is(1200), cabin: is("economy"), self: is(10000) }, reason: "The usual travel limits for everyone here." },
    { id: "TR-2", topic: "travel", who: who({ level: above }), set: { hotel: is(6500), daily: is(1800), self: is(50000) }, reason: "Managers and above have higher travel limits." },
    { id: "TR-3", topic: "travel", who: who({ level: ["DM"] }), set: { hotel: is(5000), self: is(25000) }, reason: "Deputy Managers have their own travel limits." },
    { id: "TR-4", topic: "travel", who: who({ level: ["GM", "DGM"] }), set: { hotel: is(9000), cabin: is("business") }, reason: "Senior leaders fly business class on long trips." },
    { id: "TR-5", topic: "travel", who: who({ vertical: ["DE"] }), set: { daily: is(1500) }, reason: "Digital teams visit partners in larger cities." },
    { id: "TR-20", topic: "travel", who: who({ division: ["APPS"] }), set: { hotel: is(5500) }, reason: "Apps teams travel to partner offices more often." },

    { id: "WD-1", topic: "day", base: true, who: who(), set: { start: is("09:00"), off: is("weekend"), home: is(0) }, reason: "The usual working day for everyone here." },
    { id: "WD-2", topic: "day", who: who({ businessUnit: ["BU-01", "BU-02"] }), set: { start: is("08:00"), off: is("alternate-saturdays") }, reason: "Plants start earlier and work alternate Saturdays." },
    { id: "WD-3", topic: "day", who: who({ locationId: ["WEST"] }), set: { off: is("sunday") }, reason: "West follows its own weekly off." },
    { id: "WD-4", topic: "day", who: who({ vertical: ["DE"] }), set: { start: is("09:30"), home: is(2) }, reason: "Digital works flexibly, two days from home." },
    { id: "WD-20", topic: "day", who: who({ department: ["APPS4"] }), set: { home: is(3) }, reason: "Apps 4 works three days from home." },

    { id: "LV-1", topic: "leave", base: true, who: who(), set: { pl: is(18), cl: is(7), carry: is(30), carryCl: is(0) }, reason: "The usual leave for everyone here." },
    { id: "LV-2", topic: "leave", who: who({ businessUnit: ["BU-01", "BU-02"] }), set: { pl: is(21) }, reason: "Plant teams get three more days of privilege leave." },
    { id: "LV-3", topic: "leave", who: who({ level: ["GM"] }), set: { carry: is(45) }, reason: "General Managers can carry more leave forward." },

    { id: "AP-1", topic: "approvals", base: true, who: who(), set: { travelSteps: is(["line-manager", "functional-head"]), leaveSteps: is(["line-manager"]) }, reason: "Your line manager looks at every request first." },
    { id: "AP-2", topic: "approvals", who: who({ level: above }), set: { travelSteps: is(["functional-head"]) }, reason: "Managers and above go straight to their functional head." },
    { id: "AP-3", topic: "approvals", who: who({ vertical: ["DE"] }), set: { travelSteps: is(["line-manager", "finance"]) }, reason: "Digital travel is paid from project budgets." },
  ];
  const draft = [...structuredClone(live), { id: "TR-6", topic: "travel", who: who({ locationId: ["NORTH"], level: ["MGR"] }), set: { hotel: is(7200) }, reason: "Plant Managers at North visit suppliers more often." }];
  return {
    owner: "HR Policy",
    units: [{ id: "BU-01", name: "Northern plants" }, { id: "BU-02", name: "Western plant", short: "West" }, { id: "BU-03", name: "Offices" }],
    sites: [{ id: "NORTH", name: "North plant" }, { id: "EAST", name: "East plant" }, { id: "SOUTH", name: "South plant" }, { id: "WEST", name: "West plant" }, { id: "HO", name: "Head office" }],
    // Below every business unit: vertical, division, department.
    verticals: [{ id: "MFG", name: "Manufacturing" }, { id: "DE", name: "Digital" }, { id: "RND", name: "R&D" }, { id: "SALES", name: "Sales" }, { id: "CORP", name: "Corporate" }],
    divisions: [{ id: "APPS", name: "Apps" }, { id: "OTHER", name: "Other divisions" }],
    departments: [{ id: "APPS4", name: "Apps 4" }, { id: "OTHER", name: "Other departments" }],
    blocks: [["division", "APPS"]],
    // The board's columns. `by` is the fact that picks a column out.
    places: [
      { id: "GGN", name: "North plant", short: "North", unit: "BU-01", site: "NORTH", vertical: "MFG", division: "OTHER", department: "OTHER", by: "locationId" },
      { id: "MNS", name: "East plant", short: "East", unit: "BU-01", site: "EAST", vertical: "MFG", division: "OTHER", department: "OTHER", by: "locationId" },
      { id: "KKD", name: "South plant", short: "South", unit: "BU-01", site: "SOUTH", vertical: "MFG", division: "OTHER", department: "OTHER", by: "locationId" },
      { id: "HSP", name: "West plant", short: "West", unit: "BU-02", site: "WEST", vertical: "MFG", division: "OTHER", department: "OTHER", by: "locationId" },
      { id: "APPS4", name: "Apps 4, Digital", short: "Apps 4", unit: "BU-03", site: "HO", vertical: "DE", division: "APPS", department: "APPS4", by: "department" },
      { id: "DE", name: "Digital, other teams", short: "Digital, others", unit: "BU-03", site: "HO", vertical: "DE", division: "OTHER", department: "OTHER", by: "vertical", block: "Digital" },
      { id: "RND", name: "R&D", short: "R&D", unit: "BU-03", site: "HO", vertical: "RND", division: "OTHER", department: "OTHER", by: "vertical" },
      { id: "SAL", name: "Sales", short: "Sales", unit: "BU-03", site: "HO", vertical: "SALES", division: "OTHER", department: "OTHER", by: "vertical" },
      { id: "COR", name: "Corporate", short: "Corporate", unit: "BU-03", site: "HO", vertical: "CORP", division: "OTHER", department: "OTHER", by: "vertical" },
    ],
    levels: [
      { id: "GM", name: "General Manager", plural: "General Managers" }, { id: "DGM", name: "Deputy General Manager", plural: "Deputy General Managers" },
      { id: "SM", name: "Senior Manager", plural: "Senior Managers" }, { id: "MGR", name: "Manager", plural: "Managers" },
      { id: "DM", name: "Deputy Manager", plural: "Deputy Managers" }, { id: "AM", name: "Assistant Manager", plural: "Assistant Managers" }, { id: "EX", name: "Executive", plural: "Executives" },
    ],
    people: [{ id: "a", place: "GGN", level: "MGR" }, { id: "b", place: "APPS4", level: "DM" }],
    leaveTypes: { PL: "Privilege leave", CL: "Casual leave" }, requests: { travel: "Travel", leave: "Leave" },
    steps: [
      { id: "line-manager", name: "Line manager", short: "LM" }, { id: "functional-head", name: "Functional head", short: "FH" }, { id: "division-head", name: "Division head", short: "DH" },
      { id: "hrbp", name: "HR business partner", short: "HR" }, { id: "finance", name: "Finance", short: "Fin" },
    ],
    topics: [
      { id: "travel", name: "Travel", icon: "flight_takeoff", code: "TR", settings: [
        { id: "hotel", name: "Hotel a night", q: "travel.limits", part: "hotelPerNight", type: "money", step: 100 },
        { id: "daily", name: "Daily allowance", q: "travel.limits", part: "dailyAllowance", type: "money", step: 100 },
        { id: "cabin", name: "Flight cabin", q: "travel.limits", part: "cabin", type: "choice", choices: [{ id: "economy", name: "Economy" }, { id: "premium", name: "Premium economy", short: "Premium" }, { id: "business", name: "Business" }] },
        { id: "self", name: "No approval up to", q: "travel.limits", part: "selfApproveUpTo", type: "money", step: 5000 } ] },
      { id: "day", name: "Working day", icon: "schedule", code: "WD", settings: [
        { id: "start", name: "Starts at", q: "workday.pattern", part: "start", type: "choice", choices: [["08:00", "8:00 am"], ["08:30", "8:30 am"], ["09:00", "9:00 am"], ["09:30", "9:30 am"]].map(([id, name]) => ({ id, name })) },
        { id: "off", name: "Weekly off", q: "workday.pattern", part: "weeklyOff", type: "choice", choices: [{ id: "sunday", name: "Sunday" }, { id: "alternate-saturdays", name: "Sunday and alternate Saturdays", short: "Alt. Sat" }, { id: "weekend", name: "Saturday and Sunday", short: "Sat, Sun" }] },
        { id: "home", name: "Work from home", q: "workday.pattern", part: "homeDays", type: "number", step: 1, max: 5, unit: ["day a week", "days a week"] } ] },
      { id: "leave", name: "Leave", icon: "event_available", code: "LV", settings: [
        { id: "pl", name: "Privilege leave", group: "Privilege leave a year", tag: "PL", q: "leave.entitlement", part: "annualDays", ctx: { leaveType: "PL" }, type: "number", step: 1, unit: ["day a year", "days a year"] },
        { id: "cl", name: "Casual leave", group: "Casual leave a year", tag: "CL", q: "leave.entitlement", part: "annualDays", ctx: { leaveType: "CL" }, type: "number", step: 1, unit: ["day a year", "days a year"] },
        { id: "carry", name: "Privilege leave carried over", group: "Privilege leave carried forward", tag: "CF", q: "leave.carryForward", part: "days", ctx: { leaveType: "PL" }, type: "number", step: 5, unit: ["day", "days"] },
        { id: "carryCl", name: "Casual leave carried over", group: "Casual leave carried forward", tag: "CLCF", q: "leave.carryForward", part: "days", ctx: { leaveType: "CL" }, type: "number", step: 1, unit: ["day", "days"] } ] },
      { id: "approvals", name: "Approvals", icon: "verified", code: "AP", settings: [
        { id: "travelSteps", name: "Who approves travel", group: "Travel approvers", tag: "TRAVEL", q: "approvals.steps", ctx: { request: "travel", amountInr: 0 }, type: "steps" },
        { id: "leaveSteps", name: "Who approves leave", group: "Leave approvers", tag: "LEAVE", q: "approvals.steps", ctx: { request: "leave", amountInr: 0 }, type: "steps" } ] },
    ],
    order: ["businessUnit", "vertical", "division", "department", "locationId", "level"],
    live, draft,
  };
})();
