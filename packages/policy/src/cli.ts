// The rule files from the command line:
//   npm run rules -- check   [dir]   everything that would stop these rules loading
//   npm run rules -- pages   [dir]   every policy as a page in words
//   npm run rules -- release [dir]   record new versions as released; they can't be edited after that
//   npm run rules -- report  [dir]   questions without rules, values without a source, versions ending soon
import { writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { workOutAll } from "./analysis.ts";
import { RuleSetError } from "./engine.ts";
import { readFolder, trustedEngine } from "./load.ts";
import { recordReleased, unreleased } from "./released.ts";
import { shiftDay, versionOn } from "./rule.ts";
import { factsWith, questionsWith } from "./topics.ts";

const [command = "check", given] = process.argv.slice(2);
const root = resolve(import.meta.dirname, "../../..");
const dir = given ? resolve(process.env.INIT_CWD ?? process.cwd(), given) : join(root, "config/policy", process.env.TENANT ?? "msil");
const list = (title: string, lines: string[]) => console.log(lines.length ? `${title}:\n- ${lines.join("\n- ")}` : `${title}: none.`);

try {
  const folder = readFolder(dir);
  const engine = trustedEngine(folder);
  const { rules, released, additions } = folder, questions = questionsWith(additions);
  const waiting = unreleased(rules, released ?? {});
  console.log(`${rules.length} rules pass. Rule set ${engine.rulesetHash}.`);
  if (command === "check") {
    list("Versions not released yet", waiting.map(({ rule, version }) => `${rule.id} v${version.version} from ${version.from}`));
    list("Held to a limit", workOutAll(rules, factsWith(folder.facts, additions), questions).held.map((h) => h.words));
  } else if (command === "pages") {
    for (const page of engine.pages(new Date().toISOString().slice(0, 10)).pages) {
      console.log(`\n${page.title} (${page.question})`);
      for (const l of page.lines) console.log(`  ${l.kind.padEnd(9)} ${l.who}: ${l.does}\n            ${l.ruleId} v${l.version}, ${l.from} to ${l.until ?? "open"}${l.overrides.length ? `, wins over ${l.overrides.join(", ")}` : ""}`);
    }
  } else if (command === "release") {
    // Records new versions, and end dates or sources added to old ones.
    const today = new Date().toISOString().slice(0, 10);
    writeFileSync(join(dir, "_released.json"), `${JSON.stringify(recordReleased(rules, released ?? {}), null, 2)}\n`);
    list("Released now", waiting.map(({ rule, version }) => `${rule.id} v${version.version} from ${version.from}${version.from < today ? " (backdated: past answers change)" : ""}`));
  } else if (command === "report") {
    const today = new Date().toISOString().slice(0, 10), soon = shiftDay(today, 90);
    list("Questions without rules", Object.entries(questions).filter(([id, q]) => q.kind === "lookup" && !rules.some((r) => r.question === id)).map(([id]) => id));
    list("In force without a source", rules.filter((r) => { const v = versionOn(r, today); return v && !v.source; }).map((r) => `${r.id} (${r.owner})`));
    list("Ending within 90 days", rules.flatMap((r) => r.versions.filter((v) => v.until && v.until >= today && v.until <= soon && !versionOn(r, shiftDay(v.until, 1))).map((v) => `${r.id} v${v.version} on ${v.until}`)));
  } else {
    console.error(`Unknown command "${command}". Use check, pages, release or report.`);
    process.exitCode = 2;
  }
} catch (e) {
  if (!(e instanceof RuleSetError)) throw e;
  console.error(e.message);
  process.exitCode = 1;
}
