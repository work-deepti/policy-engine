// One change, from first draft to release: who it is for (include and
// exclude), the new value, when it starts and why; beside it, what the engine
// makes of it; below, who gets a different answer and what each app would say.
import { cap, checkedBy, covers, fieldsOf, formCase, lookupOf, low, nextMonth, nice, num, plus, told, today, type Cond, type Draft, type Field, type Impact as Reach, type Worked } from "./logic.ts";
import { FACT_ICON, Trail, Who } from "./parts.tsx";
import type { State } from "./store.ts";
import { CountUp, DateField, Dropdown, Icon, NumberField, Seg } from "./ui.tsx";
import type { Live, World } from "./world.ts";

export type Calc = { worked: Worked | null; impact: Reach | null; missing: string[]; ready: boolean; key: string };
type Props = { world: World; live: Live; state: State; calc: Calc; edit: (change: (d: Draft) => Draft) => void; setPerson: (p: NonNullable<State["person"]>) => void; onBook: () => void };

function Value({ f, d, on, edit }: { f: Field; d: Draft; on: boolean; edit: Props["edit"] }) {
  const value = d.values[f.name] ?? null, set = (v: unknown) => edit((x) => ({ ...x, values: { ...x.values, [f.name]: v } })), id = `v-${f.name}`, label = cap(f.label);
  if (f.type === "yesNo") return <div className="f"><span className="lab">{label}</span><Seg label={label} value={value === null ? null : String(value) as "true" | "false"} disabled={!on} options={[{ value: "true", label: "Yes" }, { value: "false", label: "No" }]} onPick={(v) => set(v === "true")} /></div>;
  if (f.type === "choice") return <div className="f"><span className="lab">{label}</span><Dropdown id={id} label={label} value={typeof value === "string" ? value : ""} disabled={!on} options={[{ value: "", label: "Not stated" }, ...Object.entries(f.choices ?? {}).map(([v, l]) => ({ value: v, label: l }))]} onPick={(v) => set(v === "" ? null : v)} /></div>;
  if (f.type === "number" || f.type === "money") return <div className="f"><label className="lab" htmlFor={id}>{label}</label><NumberField id={id} value={typeof value === "number" ? value : null} disabled={!on} step={f.type === "money" ? 500 : 1} prefix={f.type === "money" ? "₹" : undefined} unit={f.unit} onChange={set} /></div>;
  const text = Array.isArray(value) ? value.join(", ") : typeof value === "string" ? value : "";
  return <div className="f"><label className="lab" htmlFor={id}>{label}{f.type === "steps" ? ", in order, with commas" : f.type === "time" ? ", as 09:30" : ""}</label>
    <input className="txt" id={id} type="text" autoComplete="off" key={text} defaultValue={text} readOnly={!on} onBlur={(e) => { const raw = e.target.value.trim(); set(raw === "" ? null : f.type === "steps" ? raw.split(",").map((s) => s.trim()).filter(Boolean) : raw); }} /></div>;
}

function Audience({ world, d, on, edit }: { world: World; d: Draft; on: boolean; edit: Props["edit"] }) {
  const used = d.who.map((c) => c.fact), any = d.who.some((c) => c.values.length), free = world.who.find((f) => !used.includes(f));
  const put = (i: number, change: (c: Cond) => Cond) => edit((x) => ({ ...x, who: x.who.map((c, k) => (k === i ? change(c) : c)) }));
  return <section className="sect"><h2><Icon name="groups" />Who is it for?</h2><p className="hint">Include the people it covers. Exclude the ones it must skip. Everyone else keeps the usual answer.</p>
    <div className="conds">{d.who.map((c, i) => { const fact = world.facts.facts[c.fact]!, values = Object.entries(fact.values ?? {});
      return <div className="cond-w" key={c.fact}>{i ? <span className="and">and</span> : null}<div className="cond">
        <Seg label="Include or exclude" value={c.mode} disabled={!on} options={[{ value: "in", label: "Include", icon: "check", tone: "good" }, { value: "notIn", label: "Exclude", icon: "block", tone: "bad" }]} onPick={(mode) => put(i, (x) => ({ ...x, mode }))} />
        <Dropdown id={`wf-${i}`} label="Condition on" value={c.fact} icon={FACT_ICON[c.fact]} disabled={!on} options={world.who.map((f) => ({ value: f, label: world.facts.facts[f]!.label, icon: FACT_ICON[f], disabled: f !== c.fact && used.includes(f) }))} onPick={(f) => put(i, () => ({ fact: f, mode: c.mode, values: [] }))} />
        <Dropdown id={`wv-${i}`} label={fact.label} value={c.values} multi search={values.length > 6} placeholder={`Choose ${low(fact.label)}`} disabled={!on} options={values.map(([value, label]) => ({ value, label }))} onPick={(v) => put(i, (x) => ({ ...x, values: x.values.includes(v) ? x.values.filter((k) => k !== v) : [...x.values, v] }))} />
        <button type="button" className="icb" aria-label="Remove this condition" title="Remove" disabled={!on || d.who.length < 2} onClick={() => edit((x) => ({ ...x, who: x.who.filter((_, k) => k !== i) }))}><Icon name="close" /></button>
      </div></div>; })}</div>
    <div className="cond-f"><button type="button" className="btn sm" disabled={!on || !free} onClick={() => edit((x) => ({ ...x, who: [...x.who, { fact: free!, mode: "in", values: [] }] }))}><Icon name="add" />Add a condition</button>
      <span className="covers"><Icon name="group" />{any ? <>Covers <b>{num(covers(world, d.who))}</b> of {num(world.everyone)} people</> : "Nobody chosen yet"}</span></div>
  </section>;
}

function Reach({ world, d, impact, person, setPerson }: { world: World; d: Draft; impact: Reach; person: State["person"]; setPerson: Props["setPerson"] }) {
  const firstHit = (impact.rows.find((r) => r.diffs.length) ?? impact.rows[0]!).g;
  const g = world.groups.find((x) => x.place.id === person?.place && x.level === person.level) ?? firstHit, diff = impact.rows.find((r) => r.g === g)?.diffs[0] ?? null;
  const q = impact.q, t = diff ? told(q, diff) : null, form = diff ? formCase(world, d, impact, g, diff) : null, then = `From ${nice(d.from)}`, places = 4 + (checkedBy(d.q) ? 1 : 0);
  const table = (head: string, list: Reach["byUnit"]) => <div className="card tbl"><table><thead><tr><th>{head}</th><th className="n">People affected</th><th className="n">Out of</th></tr></thead>
    <tbody>{list.map((x) => <tr key={x.name} className={x.hit ? "" : "none"}><th scope="row">{x.name}</th><td className="n"><b>{x.hit === 0 ? "None" : x.hit < 5 ? "Fewer than 5" : num(x.hit)}</b></td><td className="n">{num(x.all)}</td></tr>)}</tbody></table></div>;
  const tag = <em>No code change</em>, res = (r: { ok: boolean; reason: string }) => <div className={`res ${r.ok ? "ok" : "no"}`}><Icon name={r.ok ? "check_circle" : "block"} /><span>{r.reason}</span></div>;
  return <section className="impact rise"><h2><Icon name="insights" />Impact, before anything is released</h2><p className="hint">The engine answered every group of people twice: with today’s rules, and with this change. Headcounts are made up.</p>
    <div className="nums">
      <div className="num accent"><b>{impact.people > 0 && impact.people < 5 ? "Fewer than 5" : <CountUp to={impact.people} />}</b><span>people get a different answer, out of {num(world.everyone)}</span></div>
      <div className="num"><b>{nice(d.from)}</b><span>the day it starts, in every app at once</span></div>
      <div className="num"><b>{places}</b><span>places it shows, with no change to their code</span></div>
    </div>
    <div className="two"><div className="tbls">{table("Business unit", impact.byUnit)}{table("Level", impact.byLevel)}</div>
      <div><div className="who2"><div className="f"><span className="lab">What the apps say to someone in</span><Dropdown id="place" label="Works in" icon="location_on" value={g.place.id} search={world.company.places.length > 6} options={world.company.places.map((p) => ({ value: p.id, label: p.name }))} onPick={(place) => setPerson({ place, level: g.level })} /></div>
        <div className="f"><span className="lab">at level</span><Dropdown id="level" label="Level" icon="workspace_premium" value={g.level} options={Object.entries(world.levels).map(([value, label]) => ({ value, label }))} onPick={(level) => setPerson({ place: g.place.id, level })} /></div></div>
        {t ? <div className="tiles">
          <div className="tile"><h3><Icon name="smartphone" />One App{tag}</h3><p className="tl-k">{q.title}<b>{t.label}</b></p><p className="tl-k">Today<span className="old">{t.was}</span></p><p className="tl-k">{then}<span className="new">{t.now}</span></p></div>
          <div className="tile"><h3><Icon name="support_agent" />Ask HR{tag}</h3><p className="bub q">What does the policy say about {low(q.title)}?</p><p className="bub a"><b>{t.line}</b>{t.reason}</p><p className="tl-s">Today it answers: {t.was}</p></div>
          <div className="tile"><h3><Icon name="chat" />WhatsApp{tag}</h3><p className="bub q">{t.label}?</p><p className="bub a">{t.line}, from {nice(d.from)}.</p><p className="tl-s">Today it replies: {t.was}</p></div>
          <div className="tile kiosk"><h3><Icon name="desktop_windows" />Plant kiosk{tag}</h3><p className="tl-k">{t.label}<span className="new">{t.now}</span></p><p className="tl-s">Today: {t.was}</p></div>
          {form ? <div className="tile"><h3><Icon name="fact_check" />One App form{tag}</h3><p>{form.words}</p><div className="tl-k">Today{res(form.was)}</div><div className="tl-k">{then}{res(form.now)}</div></div> : null}
        </div> : <p className="note">Nothing changes for this person. Pick someone the change covers.</p>}</div></div>
  </section>;
}

export function Change({ world, live, state, calc, edit, setPerson, onBook }: Props) {
  const d = state.draft, now = today();
  if (!d) return <div className="page narrow"><div className="card blank rise"><span className="badge"><Icon name="edit_square" /></span><h1>No change in progress</h1>
    <p>A change starts from a rule. The maker writes it, the engine checks it, and a checker approves it before anything goes live.</p><button type="button" className="btn primary" onClick={onBook}><Icon name="menu_book" />Open the rule book</button></div></div>;
  const q = lookupOf(world, live, d.q)!, on = state.role === "maker" && d.state !== "review", w = calc.worked, fields = fieldsOf(q, d.values, !d.ruleId);
  const status = { draft: ["", "edit", "Draft"], review: ["warn", "hourglass_top", "Waiting for the checker"], back: ["bad", "undo", "Sent back by the checker"] }[d.state] as [string, string, string];
  const at = d.state === "review" ? 2 : 0, steps: [string, string][] = [["edit_square", "Maker writes it"], ["verified", "Engine checks it"], ["verified_user", "Checker approves"], ["rocket_launch", `Live on ${nice(d.from)}`]];
  const year = now.slice(5) < "04-01" ? now.slice(0, 4) : String(Number(now.slice(0, 4)) + 1), back = d.state === "back" ? d.trail.findLast((t) => t.did === "Sent back") : null;
  const checks = !w ? null : w.problems.length ? <ul className="checks bad">{w.problems.slice(0, 5).map((p) => <li key={p}><Icon name="error" /><span>{p}</span></li>)}</ul>
    : calc.missing.length ? <ul className="checks wait">{calc.missing.map((p) => <li key={p}><Icon name="radio_button_unchecked" /><span>{p}</span></li>)}</ul>
    : <ul className="checks ok" key={calc.key}>{["No two rules can give the same person different answers.", "Nobody is left without an answer.", `All ${w.tests} tests pass, with a new one for this change.`, `Answers before ${nice(d.from)} stay exactly as they were.`].map((p) => <li key={p}><Icon name="check_circle" /><span>{p}</span></li>)}</ul>;
  return <div className="page">
    <header className="page-h rise"><div><p className="kick"><span className={`pill ${status[0]}`}><Icon name={status[1]} />{status[2]}</span>{d.ruleId ? "Change to a rule" : "New exception"}</p><h1>{q.title}</h1></div></header>
    <ol className="flow rise" aria-label="Where this change is">{steps.map(([icon, name], n) => <li key={name} className={n < at || (n < 2 && calc.ready) ? "done" : n === at ? "at" : ""}><span><Icon name={n < at || (n < 2 && calc.ready) ? "check" : icon} /></span>{name}</li>)}</ol>
    <div className="work">
      <section className="card editor rise">
        {on ? null : <p className="lock"><Icon name="lock" />{d.state === "review" ? "Sent for approval, so it can’t be edited. The maker can take it back." : "Only the maker edits a change."}</p>}
        <div className="was"><span className="lab">{d.ruleId ? "Today" : "The usual answer"}</span><Who when={d.base} q={q} world={world} /><b>{d.line.does}</b></div>
        {d.ruleId ? null : <Audience world={world} d={d} on={on} edit={edit} />}
        <section className="sect"><h2><Icon name="tune" />{d.ruleId ? "New value" : "What they get"}</h2><div className="fields">{fields.map((f) => <Value key={f.name} f={f} d={d} on={on} edit={edit} />)}</div></section>
        <section className="sect"><h2><Icon name="event" />When and why</h2><div className="fields"><div className="f"><span className="lab">Starts on</span>
            <DateField id="from" label="Starts on" value={d.from} min={plus(now, 1)} disabled={!on} quick={[{ label: "First of next month", value: nextMonth(now) }, { label: `1 Apr ${year}`, value: `${year}-04-01` }]} onPick={(from) => edit((x) => ({ ...x, from }))} /></div></div>
          <div className="f"><label className="lab" htmlFor="why">Why, in a sentence employees can read</label><textarea className="txt" id="why" maxLength={280} placeholder="For example: Agreed in the 2027 policy review." readOnly={!on} value={d.why} onChange={(e) => edit((x) => ({ ...x, why: e.target.value }))} /></div></section>
      </section>
      <aside className="card inspect rise" aria-live="polite">
        {back ? <div className="backnote"><Icon name="undo" /><div><b>The checker sent this back.</b>“{back.note}”</div></div> : null}
        <h2><Icon name={w?.problems.length ? "gpp_bad" : "verified"} />{w?.problems.length ? "The engine refuses this" : "What the engine checks"}</h2>
        {w?.card ? <div className="move"><div><small>{d.ruleId ? "Today" : "Usual answer"}</small><b>{w.card.before ?? d.line.does}</b></div><Icon name="arrow_forward" /><div><small>From {nice(d.from)}</small><b>{w.card.does}</b></div></div> : null}
        {checks}
        <h2 className="sub"><Icon name="history" />Activity</h2><Trail steps={d.trail} />
      </aside>
    </div>
    {calc.impact ? <Reach world={world} d={d} impact={calc.impact} person={state.person} setPerson={setPerson} /> : null}
  </div>;
}
