// The browser never fingerprints a rule set; the service does when it loads one.
export const createHash = (): never => { throw new Error("Rule sets are fingerprinted by the service, not in the browser."); };
