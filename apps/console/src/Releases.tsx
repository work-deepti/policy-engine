// Every version of the rule book, newest first, with who wrote and approved it.
import { nice } from "./logic.ts";
import { Trail } from "./parts.tsx";
import { Icon } from "./ui.tsx";
import type { Release, World } from "./world.ts";

type Props = { world: World; releases: Release[]; seeds: number; onSee: (r: Release) => void; onRoll: () => void };
export function Releases({ world, releases, seeds, onSee, onRoll }: Props) {
  return <div className="page narrow">
    <header className="page-h rise"><span className="badge"><Icon name="layers" /></span><div><p className="kick">Releases</p><h1>Every version of the rule book</h1>
      <p className="lede">A release never changes. Each one shows who wrote it and who approved it. Rolling back makes a new release with the earlier rules.</p></div></header>
    <ol className="rels">{releases.map((r, n) => ({ r, n })).reverse().map(({ r, n }) => { const liveNow = n === releases.length - 1;
      return <li key={n} className={`rel rise ${liveNow ? "live" : ""}`}><span className="rel-n">v{n + 1}</span>
        <div className="card rel-c"><div className="rel-t"><h2>{r.title}</h2>{liveNow ? <span className="pill good"><i />Live</span> : null}</div>
          <p className="rel-chg">{r.was ? <><s>{r.was}</s><Icon name="arrow_forward" /></> : null}<b>{r.now}</b></p>
          <p className="chips"><span className="chip"><Icon name="event" />Starts {nice(r.from)}</span><span className="chip mono"><Icon name="fingerprint" />{world.engine(r.live).rulesetHash.slice(0, 8)}</span></p>
          {r.why ? <p className="quote">“{r.why}”</p> : null}
          <Trail steps={r.trail} />
          <div className="rel-a"><button type="button" className="btn sm" onClick={() => onSee(r)}><Icon name="history" />See the rule book on {nice(r.from)}</button>
            {liveNow && n >= seeds ? <button type="button" className="btn sm" onClick={onRoll}><Icon name="undo" />Roll back</button> : null}</div></div></li>; })}</ol>
  </div>;
}
