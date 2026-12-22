// A neutral stand-in for people.js, which holds the real company and is not
// in this repo: copy this file to people.js to open the page.
window.ACCESS_DEMO = {
  // Broadest first. An access rule can ask whether the person is in the asker's own.
  scope: ["businessUnit", "locationId", "division"],
  facts: {
    businessUnit: { label: "Business unit", values: { NORTH: "North plants", SOUTH: "South plants", CENTRAL: "Central teams" } },
    locationId: { label: "Site", values: { "PLANT-A": "Plant A", "PLANT-B": "Plant B", HO: "Head office" } },
    division: { label: "Division", values: { PROD: "Production", HR: "Human resources", AUDIT: "Internal audit" } },
  },
  roles: { employee: "Employee", manager: "Manager", partner: "HR business partner", auditor: "Auditor" },
  // Whose record is on the screen. Never a name.
  person: { title: "Senior Engineer, L4", where: "Production, Plant B", unit: "South plants", facts: { businessUnit: "SOUTH", locationId: "PLANT-B", division: "PROD" } },
  // Who can be signed in. The last role is the one that matters here.
  viewers: [
    { id: "self", name: "The employee", line: "Senior Engineer, Plant B", roles: ["employee"], self: true, facts: { businessUnit: "SOUTH", locationId: "PLANT-B", division: "PROD" } },
    { id: "manager", name: "Their line manager", line: "Sits in North plants, another business unit", roles: ["employee", "manager"], reports: true, facts: { businessUnit: "NORTH", locationId: "PLANT-A", division: "PROD" } },
    { id: "partner", name: "HR business partner", line: "Plant B, assigned to Production", roles: ["employee", "partner"], facts: { businessUnit: "SOUTH", locationId: "PLANT-B", division: "HR" }, covers: { division: ["PROD"] } },
    { id: "partner2", name: "HR business partner", line: "Plant A, assigned to Production", roles: ["employee", "partner"], facts: { businessUnit: "NORTH", locationId: "PLANT-A", division: "HR" }, covers: { division: ["PROD"] } },
    { id: "auditor", name: "Auditor", line: "Head office", roles: ["employee", "auditor"], facts: { businessUnit: "CENTRAL", locationId: "HO", division: "AUDIT" } },
  ],
};
