// The console's frame: a sidebar with the sections, the policies and who is
// signed in; a toolbar; the screen in view; and a dock with the next step.
import type { PolicyPageLine } from "@one/contract";
import { useEffect, useMemo, useReducer, useState } from "react";
import { Change, type Calc } from "./Change.tsx";
import { COMPANY } from "./company.ts";
import { low, measure, missing, nice, pick, startDraft, today, told, work } from "./logic.ts";
import { areaOf, ROLES } from "./parts.tsx";
import { Releases } from "./Releases.tsx";
import { RuleBook } from "./RuleBook.tsx";
import { load, reduce, save } from "./store.ts";
import { DateField, Dropdown, Icon, useSettled } from "./ui.tsx";
import { makeWorld, type Role } from "./world.ts";

const world = makeWorld(COMPANY);
type Tab = "book" | "change" | "rel";
const TABS: [Tab, string, string][] = [["book", "Rule book", "menu_book"], ["change", "Changes", "edit_square"], ["rel", "Releases", "layers"]];
const stamp = () => new Date().toISOString();

export function App() {
  const [state, dispatch] = useReducer(reduce, undefined, load);
  const [tab, setTab] = useState<Tab>(state.draft ? "change" : "book"), [menu, setMenu] = useState(false), [find, setFind] = useState("");
  const [toast, setToast] = useState(""), [noting, setNoting] = useState(false), [note, setNote] = useState("");
  useEffect(() => save(state), [state]);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(""), 4200); return () => clearTimeout(t); }, [toast]);

  const now = today(), d = state.draft, live = state.releases.at(-1)?.live ?? world.seeds.at(-1)!.live;
  const engine = useMemo(() => world.engine(live), [live]);
  const pages = useMemo(() => engine.pages(state.asOf ?? now).pages, [engine, state.asOf, now]);
  const page = pages.find((p) => p.question === state.q) ?? pages[0]!;
  const soon = useMemo(() => [...new Set(live.rules.flatMap((r) => r.versions.map((v) => v.from)).filter((x) => x > now))].sort().slice(0, 3), [live, now]);

  // The draft is worked out again only when something the engine cares about changed, and not on every key of the reason.
  const why = useSettled(d?.why ?? "", 250);
  const key = d ? JSON.stringify([d.q, d.ruleId, d.kind, d.who, d.values, d.from, why.trim().length >= 10 ? why.trim() : "", state.releases.length]) : "";
  const worked = useMemo(() => (d ? work(world, live, { ...d, why }, now) : null), [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const impact = useMemo(() => (d && worked?.after && worked.card && !worked.problems.length ? measure(world, live, d, worked.after) : null), [worked]); // eslint-disable-line react-hooks/exhaustive-deps
  const lacks = d ? missing(d, now) : [];
  const calc: Calc = { worked, impact, missing: lacks, key, ready: !!d && !!worked?.card && !worked.problems.length && !lacks.length && why === d.why };

  const go = (to: Tab) => { setTab(to); setMenu(false); setNoting(false); scrollTo(0, 0); };
  const begin = (line: PolicyPageLine, exception: boolean) => {
    if (state.role !== "maker") { setToast("Only the maker writes changes. Switch role in the sidebar."); return; }
    if (d) { setToast("Finish or discard the change in progress first."); go("change"); return; }
    const p = pick(world, live, line);
    if (p) { dispatch({ type: "start", draft: startDraft(world, p, line, exception, stamp(), now) }); go("change"); }
  };
  const approve = () => {
    if (!d || !calc.ready || !worked?.after || !worked.card || !impact) return;
    const t = impact.first ? told(impact.q, impact.first) : { label: impact.q.title, was: worked.card.before ?? d.line.does, now: worked.card.does };
    dispatch({ type: "approve", at: stamp(), release: { title: `${impact.q.title}${d.ruleId ? "" : `, for ${low(worked.card.who)}`}`, was: `${t.label}: ${t.was}`, now: t.now, from: d.from, why: d.why.trim(), q: d.q, live: worked.after } });
    go("book"); setToast(`Released. Every app says “${t.now}” from ${nice(d.from)}.`);
  };
  const roll = () => {
    if (state.role !== "checker") { setToast("Only the checker can roll back. Switch role in the sidebar."); return; }
    dispatch({ type: "roll", before: state.releases.at(-2)?.live ?? world.seeds.at(-1)!.live, day: now, at: stamp() }); setToast("Rolled back. The earlier rules are live again.");
  };
  const setRole = (role: Role) => { dispatch({ type: "role", role }); setNoting(false); };

  const f = find.trim().toLowerCase(), areas = new Map<string, { icon: string; list: typeof pages }>();
  for (const p of pages) if (!f || `${p.title} ${areaOf(p.question)[0]}`.toLowerCase().includes(f)) { const a = areaOf(p.question); areas.set(a[0], { icon: a[1], list: [...(areas.get(a[0])?.list ?? []), p] }); }
  const crumbs = tab === "book" ? ["Rule book", areaOf(page.question)[0], page.title] : tab === "change" ? ["Changes", ...(d ? [pages.find((p) => p.question === d.q)?.title ?? ""] : [])] : ["Releases"];

  const wait = worked?.problems.length ? "Fix what the engine refuses first." : lacks[0] ?? (calc.ready ? "" : "Checking…");
  const dock = tab !== "change" || !d ? null
    : state.role === "maker" && d.state !== "review" ? <><p><Icon name={wait ? "info" : "task_alt"} />{wait || "Ready. Nothing changes until a checker approves."}</p><div className="acts"><button type="button" className="btn ghost" onClick={() => { dispatch({ type: "discard" }); go("book"); setToast("Change discarded"); }}>Discard</button><button type="button" className="btn light" disabled={!calc.ready} onClick={() => { dispatch({ type: "send", at: stamp() }); setToast("Sent. It waits for a checker."); }}><Icon name="send" />Send to the checker</button></div></>
    : state.role === "maker" ? <><p><Icon name="hourglass_top" />Waiting for the checker. You wrote this change, so you can’t approve it.</p><div className="acts"><button type="button" className="btn ghost" onClick={() => dispatch({ type: "take", at: stamp() })}>Take it back</button><button type="button" className="btn light" onClick={() => setRole("checker")}><Icon name="verified_user" />Switch to the checker</button></div></>
    : d.state !== "review" ? <><p><Icon name="info" />The maker hasn’t sent this yet. A checker only approves or sends back.</p><div className="acts"><button type="button" className="btn light" onClick={() => setRole("maker")}><Icon name="edit_square" />Switch to the maker</button></div></>
    : noting ? <><input type="text" autoFocus maxLength={200} placeholder="Tell the maker what to fix" aria-label="Note to the maker" value={note} onChange={(e) => setNote(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") sendBack(); }} /><div className="acts"><button type="button" className="btn ghost" onClick={() => setNoting(false)}>Cancel</button><button type="button" className="btn light" onClick={() => sendBack()}><Icon name="undo" />Send back</button></div></>
    : <><p><Icon name="fact_check" />Sent by the maker. Check the impact, then decide.</p><div className="acts"><button type="button" className="btn ghost" onClick={() => setNoting(true)}><Icon name="undo" />Send back</button><button type="button" className="btn light" disabled={!calc.ready} onClick={approve}><Icon name="verified_user" />Approve and release</button></div></>;
  function sendBack() {
    if (note.trim().length < 5) { setToast("Write a short note for the maker first."); return; }
    dispatch({ type: "back", note, at: stamp() }); setNote(""); setNoting(false); setToast("Sent back to the maker.");
  }

  return <div className={`app ${menu ? "menu" : ""} ${dock ? "docked" : ""}`}>
    <aside className="side" aria-label="Console">
      <div className="brand"><svg viewBox="0 0 256 256" role="img" aria-label="orbit"><g transform="translate(128 128)"><path fill="currentColor" d="M103.68-22.04A106 106 0 1 1 22.04-103.68L11.23-52.82A54 54 0 1 0 52.82-11.23Z" /><circle cx="56.57" cy="-56.57" r="26" fill="#F7A21B" /></g></svg><div><b>Policy engine</b><span>Console</span></div></div>
      <nav className="nav" aria-label="Sections">{TABS.map(([id, name, icon]) => <button type="button" key={id} aria-current={tab === id ? "page" : undefined} onClick={() => go(id)}><Icon name={icon} /><span>{name}</span>{id === "change" && d ? <b>{d.state === "review" ? "Waiting" : d.state === "back" ? "Sent back" : "Draft"}</b> : null}</button>)}</nav>
      <div className="tree"><p className="tree-h">Policies<span>{pages.length}</span></p>
        <label className="find"><Icon name="search" /><input type="text" placeholder="Find a policy" value={find} autoComplete="off" aria-label="Find a policy" onChange={(e) => setFind(e.target.value)} /></label>
        <div className="tree-l">{[...areas].map(([name, a]) => <div key={name}><p><Icon name={a.icon} />{name}</p>{a.list.map((p) => <button type="button" key={p.question} aria-current={tab === "book" && p.question === page.question ? "true" : undefined} onClick={() => { dispatch({ type: "open", q: p.question }); go("book"); }}><span>{p.title}</span>{p.lines.some((l) => l.state === "next") ? <i className="pip" title="A change is coming" /> : null}</button>)}</div>)}
          {areas.size ? null : <p className="none">No policy matches.</p>}</div></div>
      <div className="me"><Dropdown id="role" label="Signed in as" className="role" value={state.role} options={(Object.keys(ROLES) as Role[]).map((r) => ({ value: r, label: ROLES[r].name, hint: ROLES[r].hint, icon: ROLES[r].icon }))} onPick={(r) => setRole(r as Role)}>
        <span className="avatar"><Icon name={ROLES[state.role].icon} /></span><span className="dd-t"><b>{ROLES[state.role].name}</b><small>{ROLES[state.role].hint}</small></span></Dropdown></div>
    </aside>
    <button type="button" className="scrim" aria-label="Close the menu" tabIndex={menu ? 0 : -1} onClick={() => setMenu(false)} />
    <div className="main">
      <header className="top"><button type="button" className="icb burger" aria-label="Menu" aria-expanded={menu} onClick={() => setMenu(!menu)}><Icon name="menu" /></button>
        <nav className="crumbs" aria-label="You are here">{crumbs.filter(Boolean).map((c, i, all) => <span key={i} aria-current={i === all.length - 1 ? "page" : undefined}>{c}</span>)}</nav>
        <div className="top-r">{tab === "book" ? <DateField id="asof" label="See the rule book as of" className="quiet" value={state.asOf ?? now} text={state.asOf ? `As of ${nice(state.asOf)}` : "As of today"} quick={[{ label: "Today", value: now }, ...soon.map((x) => ({ label: nice(x), value: x }))]} onPick={(day) => dispatch({ type: "asOf", day: day === now ? null : day })} /> : null}
          <span className="hash" title="The fingerprint of the rules that are live"><Icon name="fingerprint" />{engine.rulesetHash.slice(0, 8)}</span></div></header>
      <main className="view" key={tab}>
        {tab === "book" ? <RuleBook world={world} live={live} page={page} asOf={state.asOf} onToday={() => dispatch({ type: "asOf", day: null })} onChange={begin} />
          : tab === "change" ? <Change world={world} live={live} state={state} calc={calc} edit={(change) => dispatch({ type: "edit", change })} setPerson={(person) => dispatch({ type: "person", person })} onBook={() => go("book")} />
          : <Releases world={world} releases={[...world.seeds, ...state.releases]} seeds={world.seeds.length} onRoll={roll} onSee={(r) => { dispatch({ type: "asOf", day: r.from === now ? null : r.from, q: r.q }); go("book"); }} />}
      </main>
    </div>
    {dock ? <div className="dock" key={`${state.role}-${d?.state}-${noting}`}>{dock}</div> : null}
    <div className="toast" role="status" aria-live="polite">{toast}</div>
  </div>;
}
