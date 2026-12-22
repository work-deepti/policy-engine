// The console's state and the only ways it may change. The maker and checker
// rules live here, not in the buttons: whoever wrote a change can't approve
// it, a change waiting for approval can't be edited, and only the checker
// rolls back.
import type { Draft } from "./logic.ts";
import type { Live, Release, Role } from "./world.ts";

export type State = { q: string | null; asOf: string | null; role: Role; releases: Release[]; draft: Draft | null; person: { place: string; level: string } | null };
export const START: State = { q: null, asOf: null, role: "maker", releases: [], draft: null, person: null };

export type Action =
  | { type: "open"; q: string } | { type: "asOf"; day: string | null; q?: string } | { type: "role"; role: Role } | { type: "person"; person: State["person"] }
  | { type: "start"; draft: Draft } | { type: "edit"; change: (d: Draft) => Draft } | { type: "discard" }
  | { type: "send"; at: string } | { type: "take"; at: string } | { type: "back"; note: string; at: string }
  | { type: "approve"; release: Omit<Release, "trail">; at: string }
  | { type: "roll"; before: Live; day: string; at: string };

export function reduce(s: State, a: Action): State {
  const d = s.draft, step = (who: Role, did: string, at: string, note?: string) => [...(d?.trail ?? []), { who, did, at, ...(note ? { note } : {}) }];
  switch (a.type) {
    case "open": return { ...s, q: a.q };
    case "asOf": return { ...s, asOf: a.day, q: a.q ?? s.q };
    case "role": return { ...s, role: a.role };
    case "person": return { ...s, person: a.person };
    case "start": return s.role === "maker" && !d ? { ...s, draft: a.draft, person: null } : s;
    case "edit": return d && s.role === "maker" && d.state !== "review" ? { ...s, draft: a.change(d) } : s;
    case "discard": return d && s.role === "maker" ? { ...s, draft: null } : s;
    case "send": return d && s.role === "maker" && d.state !== "review" ? { ...s, draft: { ...d, state: "review", trail: step("maker", "Sent to the checker", a.at) } } : s;
    case "take": return d && s.role === "maker" && d.state === "review" ? { ...s, draft: { ...d, state: "draft", trail: step("maker", "Took it back", a.at) } } : s;
    case "back": return d && s.role === "checker" && d.state === "review" && a.note.trim().length >= 5 ? { ...s, draft: { ...d, state: "back", trail: step("checker", "Sent back", a.at, a.note.trim()) } } : s;
    case "approve": return d && s.role === "checker" && d.state === "review" ? { ...s, draft: null, q: d.q, asOf: null, releases: [...s.releases, { ...a.release, trail: step("checker", "Approved and released", a.at) }] } : s;
    case "roll": { const last = s.releases.at(-1);
      return last && s.role === "checker" ? { ...s, releases: [...s.releases, { title: `Rolled back: ${last.title}`, was: last.now, now: last.was ?? "As it was before", from: a.day, why: "", q: last.q, live: a.before, trail: [{ who: "checker", did: "Rolled back", at: a.at }] }] } : s; }
  }
}

const KEY = "policy-console-3";
export function load(): State {
  try { const kept = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<State> | null; if (kept && Array.isArray(kept.releases)) return { ...START, ...kept }; } catch { /* nothing kept, or not allowed */ }
  return START;
}
export function save(s: State) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* the console works without it */ } }
