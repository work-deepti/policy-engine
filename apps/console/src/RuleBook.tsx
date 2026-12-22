// The rule book: one policy at a time, each rule with who it is for, what it
// says, its version, and its history.
import type { PolicyPage, PolicyPageLine } from "@one/contract";
import { useState } from "react";
import { checkedBy, lookupOf, nice, pick, today } from "./logic.ts";
import { areaOf, Who } from "./parts.tsx";
import { Icon } from "./ui.tsx";
import type { Live, World } from "./world.ts";

type Props = { world: World; live: Live; page: PolicyPage; asOf: string | null; onToday: () => void; onChange: (line: PolicyPageLine, exception: boolean) => void };

function RuleRow({ world, live, id, lines, frozen, onChange }: { world: World; live: Live; id: string; lines: PolicyPageLine[]; frozen: boolean; onChange: Props["onChange"] }) {
  const [open, setOpen] = useState(lines.length > 1);
  const x = lines.find((l) => l.state === "now") ?? lines.find((l) => l.state === "next") ?? lines.at(-1)!, next = lines.find((l) => l.state === "next" && l !== x);
  const rule = live.rules.find((r) => r.id === id)!, v = rule.versions.find((k) => k.version === x.version)!, q = lookupOf(world, live, rule.question)!;
  const p = frozen ? null : pick(world, live, x);
  const span = (l: PolicyPageLine) => (l.until ? `${nice(l.from)} to ${nice(l.until)}` : `From ${nice(l.from)}`);
  return <article className={`rule ${open ? "open" : ""}`}>
    <div className="rule-main">
      <div className="rule-who">{x.kind === "usual" ? null : <span className="chip kind">{x.kind === "limit" ? "Always" : "Exception"}</span>}<Who when={v.when} q={q} world={world} /></div>
      <div className="rule-val"><b className={x.does.length > 44 ? "long" : ""}>{x.does}</b><span className="ver">v{x.version}</span></div>
      <div className="rule-acts">
        {p ? <button type="button" className="btn sm" onClick={() => onChange(x, false)}><Icon name="edit" />Change</button> : null}
        {p && !p.person.length && p.kind === "is" ? <button type="button" className="btn sm" onClick={() => onChange(x, true)}><Icon name="call_split" />Add exception</button> : null}
        <button type="button" className="icb" aria-expanded={open} aria-label={`History of ${id}`} title="History" onClick={() => setOpen(!open)}><Icon name="expand_more" /></button>
      </div>
    </div>
    {next ? <div className="soon"><i className="pip" /><span>Changes on {nice(next.from)}: <b>{next.does}</b></span></div> : null}
    <div className="fold" inert={!open}><div>
      <p className="meta">{x.state === "now" ? `In force since ${nice(x.from)}` : x.state === "next" ? `Starts ${nice(x.from)}` : `Ended ${nice(x.until ?? x.from)}`} · Owner: {x.owner} · {id}</p>
      <ol className="tl">{[...lines].sort((a, b) => b.version - a.version).map((l) => <li key={l.version} className={l.state}><i />
        <div><b>v{l.version} · {l.does}</b><span>{span(l)}{l.state === "now" ? " · in force" : l.state === "next" ? " · not started" : ""} · approved by {rule.versions.find((k) => k.version === l.version)?.approvedBy}</span><span>“{l.reason}”{l.source ? ` · ${l.source.document}` : ""}</span></div></li>)}</ol>
    </div></div>
  </article>;
}

export function RuleBook({ world, live, page, asOf, onToday, onChange }: Props) {
  const area = areaOf(page.question), rules = new Map<string, PolicyPageLine[]>();
  for (const l of page.lines) rules.set(l.ruleId, [...(rules.get(l.ruleId) ?? []), l]);
  const day = asOf ?? today();
  return <div className="page" key={page.question}>
    {asOf ? <div className="banner"><Icon name="history" /><span>You are seeing the rule book as it {day < today() ? "was" : "will be"} on {nice(day)}. Rules can only be changed from today’s view.</span><button type="button" className="btn sm" onClick={onToday}>Back to today</button></div> : null}
    <header className="page-h rise">
      <span className="badge"><Icon name={area[1]} /></span>
      <div><p className="kick">{area[0]}</p><h1>{page.title}</h1>
        <p className="asks"><span>Answers</span><span><Icon name="smartphone" />One App</span><span><Icon name="support_agent" />Ask HR</span><span><Icon name="chat" />WhatsApp</span><span><Icon name="desktop_windows" />Plant kiosk</span>{checkedBy(page.question) ? <span><Icon name="fact_check" />One App forms</span> : null}</p></div>
    </header>
    <section className="card rules rise" aria-label="Rules">
      <div className="rules-h"><span>Applies to</span><span>Says</span><span>{rules.size} {rules.size === 1 ? "rule" : "rules"}</span></div>
      {[...rules].map(([id, lines]) => <RuleRow key={id} world={world} live={live} id={id} lines={lines} frozen={!!asOf} onChange={onChange} />)}
    </section>
    <p className="note rise">The values are samples, not real company policy. No app is connected yet: the apps above are where each policy would show once they are.</p>
  </div>;
}
