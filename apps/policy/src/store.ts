// What the service remembers, in one SQLite file (POLICY_STORE): releases,
// changes on their way to one, the decision log and shadow counts. Nothing
// here is about an employee; staff IDs appear only on changes, for the people
// who drafted and approved them.
import { DatabaseSync } from "node:sqlite";
import type { PolicyAdditions, PolicyChange, PolicyDecisionRecord, PolicyRelease, PolicyShadowSummary } from "@one/contract";
import type { Rule } from "@one/policy";

/** A change with what only the engine needs: the live rules it was drafted from, and the warnings its approver saw. */
export type StoredChange = PolicyChange & { base: Rule[]; seen: string[] };
export type NewRelease = Omit<PolicyRelease, "id" | "live"> & { rules: Rule[]; additions: PolicyAdditions };
export type Store = ReturnType<typeof openStore>;

/** Changes saved before topics were data have no additions. */
const upToDate = (doc: string): StoredChange => ({ additions: { topics: [], words: {} }, ...(JSON.parse(doc) as Omit<StoredChange, "additions"> & Partial<StoredChange>) });

export function openStore(path: string, { keepDays = 365 } = {}) {
  const db = new DatabaseSync(path);
  db.exec(`
    PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA busy_timeout = 2000;
    CREATE TABLE IF NOT EXISTS releases (id INTEGER PRIMARY KEY AUTOINCREMENT, info TEXT NOT NULL, rules TEXT NOT NULL);
    CREATE TRIGGER IF NOT EXISTS releases_no_update BEFORE UPDATE ON releases BEGIN SELECT RAISE(ABORT, 'releases never change'); END;
    CREATE TRIGGER IF NOT EXISTS releases_no_delete BEFORE DELETE ON releases BEGIN SELECT RAISE(ABORT, 'releases are kept'); END;
    CREATE TABLE IF NOT EXISTS changes (id TEXT PRIMARY KEY, updated_at TEXT NOT NULL, doc TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS decisions (decision_id TEXT NOT NULL, n INTEGER NOT NULL, at TEXT NOT NULL, doc TEXT NOT NULL, PRIMARY KEY (decision_id, n)) WITHOUT ROWID;
    CREATE INDEX IF NOT EXISTS decisions_at ON decisions (at);
    CREATE TABLE IF NOT EXISTS shadow (q TEXT NOT NULL, rule_id TEXT NOT NULL, version INTEGER NOT NULL, hash TEXT NOT NULL, matched INTEGER NOT NULL, mismatched INTEGER NOT NULL, last_at TEXT NOT NULL, PRIMARY KEY (q, rule_id, version, hash));
  `);
  // Stores from before topics were data get the column; their releases added none.
  if (!(db.prepare("PRAGMA table_info(releases)").all() as { name: string }[]).some((c) => c.name === "additions"))
    db.exec(`ALTER TABLE releases ADD COLUMN additions TEXT NOT NULL DEFAULT '{"topics":[],"words":{}}'`);
  const addRelease = db.prepare("INSERT INTO releases (info, rules, additions) VALUES (?, ?, ?)");
  const putChange = db.prepare("INSERT INTO changes (id, updated_at, doc) VALUES (?, ?, ?) ON CONFLICT (id) DO UPDATE SET updated_at = excluded.updated_at, doc = excluded.doc");
  const addDecision = db.prepare("INSERT INTO decisions (decision_id, n, at, doc) VALUES (?, ?, ?, ?)");
  const purge = db.prepare("DELETE FROM decisions WHERE at < ?");
  const addShadow = db.prepare(`INSERT INTO shadow VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT DO UPDATE SET matched = matched + excluded.matched, mismatched = mismatched + excluded.mismatched, last_at = excluded.last_at`);
  let purgedOn = "";

  function together<T>(work: () => T): T {
    db.exec("BEGIN IMMEDIATE");
    try { const out = work(); db.exec("COMMIT"); return out; } catch (e) { db.exec("ROLLBACK"); throw e; }
  }
  const releaseRows = () => db.prepare("SELECT id, info FROM releases ORDER BY id DESC").all() as { id: number; info: string }[];

  return {
    together,
    /** Newest first; the newest is live. */
    releases: (): PolicyRelease[] => releaseRows().map((r, i) => ({ ...(JSON.parse(r.info) as Omit<PolicyRelease, "id" | "live">), id: r.id, live: i === 0 })),
    rulesOf(id: number): Rule[] | null {
      const row = db.prepare("SELECT rules FROM releases WHERE id = ?").get(id) as { rules: string } | undefined;
      return row ? (JSON.parse(row.rules) as Rule[]) : null;
    },
    additionsOf(id: number): PolicyAdditions | null {
      const row = db.prepare("SELECT additions FROM releases WHERE id = ?").get(id) as { additions: string } | undefined;
      return row ? (JSON.parse(row.additions) as PolicyAdditions) : null;
    },
    release({ rules, additions, ...info }: NewRelease): number {
      return Number(addRelease.run(JSON.stringify(info), JSON.stringify(rules), JSON.stringify(additions)).lastInsertRowid);
    },
    changes: (): StoredChange[] => (db.prepare("SELECT doc FROM changes ORDER BY updated_at DESC, id").all() as { doc: string }[]).map((r) => upToDate(r.doc)),
    change(id: string): StoredChange | null {
      const row = db.prepare("SELECT doc FROM changes WHERE id = ?").get(id) as { doc: string } | undefined;
      return row ? upToDate(row.doc) : null;
    },
    saveChange: (c: StoredChange) => { putChange.run(c.id, c.updatedAt, JSON.stringify(c)); },
    log(records: PolicyDecisionRecord[]) {
      together(() => records.forEach((r, n) => addDecision.run(r.decisionId, n, r.at, JSON.stringify(r))));
      const today = records[0]?.at.slice(0, 10) ?? purgedOn;
      if (today !== purgedOn) { purge.run(new Date(Date.parse(today) - keepDays * 86_400_000).toISOString()); purgedOn = today; }
    },
    decisions: (id: string | null, limit: number): PolicyDecisionRecord[] =>
      ((id ? db.prepare("SELECT doc FROM decisions WHERE decision_id = ? ORDER BY n LIMIT ?").all(id, limit)
        : db.prepare("SELECT doc FROM decisions ORDER BY at DESC, decision_id, n LIMIT ?").all(limit)) as { doc: string }[]).map((r) => JSON.parse(r.doc) as PolicyDecisionRecord),
    shadow(x: { q: string; ruleId: string | null; version: number | null; rulesetHash: string; match: boolean; at: string }) {
      addShadow.run(x.q, x.ruleId ?? "", x.version ?? 0, x.rulesetHash, x.match ? 1 : 0, x.match ? 0 : 1, x.at);
    },
    shadowSummary: (): PolicyShadowSummary => ({
      lines: (db.prepare("SELECT * FROM shadow ORDER BY mismatched DESC, q, rule_id").all() as { q: string; rule_id: string; version: number; hash: string; matched: number; mismatched: number; last_at: string }[])
        .map((r) => ({ q: r.q, ruleId: r.rule_id || null, version: r.version || null, rulesetHash: r.hash, matched: r.matched, mismatched: r.mismatched, lastAt: r.last_at })),
    }),
    close: () => db.close(),
  };
}
