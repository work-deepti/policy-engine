// The console's own controls: an icon, a dropdown, a date picker, a segmented
// switch and a number field. The dropdown and date picker float above the
// page, follow their button, and work from the keyboard.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { nice, num, plus, today } from "./logic.ts";

export const Icon = ({ name, size }: { name: string; size?: number }) => <span className="ms" aria-hidden="true" style={size ? { fontSize: size } : undefined}>{name}</span>;
export const calm = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

type Spot = { left: number; top: number; width: number; max: number; up: boolean };
/** Places a floating panel under its button, or above when there is no room, and closes it on a click elsewhere. */
function useFloat(open: boolean, close: () => void, anchor: RefObject<HTMLElement | null>, min: number, dep: unknown) {
  const ref = useRef<HTMLDivElement>(null), [spot, setSpot] = useState<Spot | null>(null);
  useLayoutEffect(() => {
    if (!open) { setSpot(null); return; }
    const place = () => {
      const b = anchor.current, el = ref.current;
      if (!b || !el) return;
      const r = b.getBoundingClientRect(), width = Math.min(innerWidth - 16, Math.max(r.width, min)), below = innerHeight - r.bottom - 14, above = r.top - 14;
      const up = el.scrollHeight > below && above > below;
      setSpot({ left: Math.max(8, Math.min(r.left, innerWidth - width - 8)), top: up ? Math.max(8, r.top - 6 - Math.min(el.scrollHeight, above)) : r.bottom + 6, width, max: Math.max(180, up ? above : below), up });
    };
    place();
    const away = (e: PointerEvent) => { const t = e.target as Node; if (!ref.current?.contains(t) && !anchor.current?.contains(t)) close(); };
    addEventListener("scroll", place, true); addEventListener("resize", place); document.addEventListener("pointerdown", away, true);
    return () => { removeEventListener("scroll", place, true); removeEventListener("resize", place); document.removeEventListener("pointerdown", away, true); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, dep]);
  const style: CSSProperties = spot ? { left: spot.left, top: spot.top, width: spot.width, maxHeight: spot.max } : { left: 0, top: 0, visibility: "hidden" };
  return { ref, style, side: spot?.up ? "up" : "down", placed: !!spot };
}

export type Option = { value: string; label: string; hint?: string; icon?: string; group?: string; disabled?: boolean };
type DropdownProps = {
  label: string; value: string | readonly string[]; options: readonly Option[]; onPick: (value: string) => void;
  multi?: boolean; search?: boolean; icon?: string; placeholder?: string; disabled?: boolean; className?: string; id?: string;
  /** What the button shows instead of the chosen option's label. */
  children?: ReactNode;
};
export function Dropdown(p: DropdownProps) {
  const [open, setOpen] = useState(false), [query, setQuery] = useState(""), [at, setAt] = useState(0);
  const button = useRef<HTMLButtonElement>(null), box = useRef<HTMLDivElement>(null), find = useRef<HTMLInputElement>(null);
  const has = (v: string) => (typeof p.value === "string" ? p.value === v : p.value.includes(v));
  const chosen = p.options.filter((o) => has(o.value));
  const text = chosen.length ? (chosen.length > 2 ? `${chosen.length} chosen` : chosen.map((o) => o.label).join(", ")) : p.placeholder ?? "Choose";
  const list = useMemo(() => { const q = query.trim().toLowerCase(); return p.options.filter((o) => !q || `${o.label} ${o.hint ?? ""} ${o.group ?? ""}`.toLowerCase().includes(q)); }, [p.options, query]);
  const close = (back = true) => { setOpen(false); setQuery(""); if (back) button.current?.focus(); };
  const float = useFloat(open, () => close(false), button, 248, list.length);
  useEffect(() => { if (open && float.placed) (find.current ?? box.current)?.focus({ preventScroll: true }); }, [open, float.placed]);
  useEffect(() => { if (open) box.current?.querySelector(".pop-o.at")?.scrollIntoView({ block: "nearest" }); }, [open, at]);
  const show = () => { setAt(Math.max(0, p.options.findIndex((o) => has(o.value)))); setOpen(true); };
  const take = (i: number) => { const o = list[i]; if (!o || o.disabled) return; p.onPick(o.value); if (!p.multi) close(); };
  const move = (to: number) => { const n = list.length; if (!n) return; let i = ((to % n) + n) % n; for (let k = 0; k < n && list[i]?.disabled; k++) i = (i + (to >= at ? 1 : n - 1)) % n; setAt(i); };
  const keys = (e: KeyboardEvent) => {
    const typing = e.target === find.current;
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); }
    else if (e.key === "Tab") close(false);
    else if (e.key === "ArrowDown") { e.preventDefault(); move(at + 1); }
    else if (e.key === "ArrowUp") { e.preventDefault(); move(at - 1); }
    else if (e.key === "Home" && !typing) { e.preventDefault(); move(0); }
    else if (e.key === "End" && !typing) { e.preventDefault(); move(list.length - 1); }
    else if (e.key === "Enter" || (e.key === " " && !typing)) { e.preventDefault(); take(at); }
    else if (e.key.length === 1 && !typing) { const i = list.findIndex((o) => o.label.toLowerCase().startsWith(e.key.toLowerCase())); if (i >= 0) setAt(i); }
  };
  let group: string | null = null;
  return <>
    <button ref={button} type="button" id={p.id} className={`dd ${chosen.length ? "" : "empty"} ${p.className ?? ""}`} aria-haspopup="listbox" aria-expanded={open} aria-label={`${p.label}: ${text}`} disabled={p.disabled}
      onClick={() => (open ? close() : show())} onKeyDown={(e) => { if (!open && (e.key === "ArrowDown" || e.key === "ArrowUp")) { e.preventDefault(); show(); } }}>
      {p.children ?? <>{p.icon ? <Icon name={p.icon} /> : null}<span className="dd-t">{text}</span></>}<Icon name="expand_more" />
    </button>
    {open ? createPortal(<div ref={float.ref} className="pop" data-side={float.side} style={float.style} onKeyDown={keys}>
      {p.search ? <div className="pop-s"><Icon name="search" /><input ref={find} type="text" placeholder="Search" value={query} autoComplete="off" aria-label={`Search ${p.label.toLowerCase()}`} onChange={(e) => { setQuery(e.target.value); setAt(0); }} /></div> : null}
      <div ref={box} className="pop-l" role="listbox" tabIndex={-1} aria-label={p.label} aria-multiselectable={p.multi || undefined} aria-activedescendant={list[at] ? `${p.id ?? p.label}-o-${at}` : undefined}>
        {list.length ? list.map((o, i) => {
          const head = o.group && o.group !== group && !query.trim() ? <div className="pop-g" key={`g-${o.group}`}>{o.group}</div> : null;
          group = o.group ?? null;
          return [head, <div key={o.value} id={`${p.id ?? p.label}-o-${i}`} className={`pop-o ${i === at ? "at" : ""}`} role="option" aria-selected={has(o.value)} aria-disabled={o.disabled || undefined} onPointerMove={() => { if (i !== at && !o.disabled) setAt(i); }} onClick={() => take(i)}>
            {p.multi ? <span className="box">{has(o.value) ? <Icon name="check" /> : null}</span> : o.icon ? <Icon name={o.icon} /> : null}
            <span className="tx"><b>{o.label}</b>{o.hint ? <small>{o.hint}</small> : null}</span>{!p.multi && has(o.value) ? <Icon name="check" /> : null}
          </div>];
        }) : <div className="pop-e">Nothing matches</div>}
      </div>
      {p.multi ? <div className="pop-f"><button type="button" className="btn text" onClick={() => close()}>Done</button></div> : null}
    </div>, document.body) : null}
  </>;
}

type DateProps = { label: string; value: string; onPick: (day: string) => void; min?: string; quick?: { label: string; value: string }[]; text?: string; disabled?: boolean; className?: string; id?: string };
export function DateField(p: DateProps) {
  const [open, setOpen] = useState(false), [month, setMonth] = useState(p.value.slice(0, 7)), [day, setDay] = useState(p.value);
  const button = useRef<HTMLButtonElement>(null);
  const close = (back = true) => { setOpen(false); if (back) button.current?.focus(); };
  const float = useFloat(open, () => close(false), button, 300, month);
  useEffect(() => { if (open && float.placed) float.ref.current?.querySelector<HTMLElement>(`[data-day="${day}"]`)?.focus({ preventScroll: true }); }, [open, float.placed, day, month, float.ref]);
  const y = Number(month.slice(0, 4)), m = Number(month.slice(5, 7)), lead = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7, days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const shift = (by: number) => { const d = new Date(Date.UTC(y, m - 1 + by, 1)).toISOString().slice(0, 7); setMonth(d); setDay(`${d}-01`); };
  const take = (d: string) => { if (p.min && d < p.min) return; p.onPick(d); close(); };
  const keys = (e: KeyboardEvent) => {
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); return; }
    const by = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7, PageUp: -30, PageDown: 30 }[e.key];
    if (!by || !(e.target as HTMLElement).dataset.day) return;
    e.preventDefault(); const next = plus(day, by);
    if (p.min && next < p.min) return;
    setDay(next); setMonth(next.slice(0, 7));
  };
  return <>
    <button ref={button} type="button" id={p.id} className={`dd ${p.className ?? ""}`} aria-haspopup="dialog" aria-expanded={open} aria-label={`${p.label}: ${nice(p.value)}`} disabled={p.disabled} onClick={() => { if (open) close(); else { setMonth(p.value.slice(0, 7)); setDay(p.value); setOpen(true); } }}>
      <Icon name="calendar_today" /><span className="dd-t">{p.text ?? nice(p.value)}</span><Icon name="expand_more" />
    </button>
    {open ? createPortal(<div ref={float.ref} className="pop cal" role="dialog" aria-label={p.label} data-side={float.side} style={float.style} onKeyDown={keys}>
      <div className="cal-h"><b>{new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" })}</b>
        <button type="button" className="icb" aria-label="Earlier month" onClick={() => shift(-1)}><Icon name="chevron_left" /></button><button type="button" className="icb" aria-label="Later month" onClick={() => shift(1)}><Icon name="chevron_right" /></button></div>
      <div className="cal-g">{["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"].map((d) => <span key={d}>{d}</span>)}{Array.from({ length: lead }, (_, i) => <i key={i} />)}
        {Array.from({ length: days }, (_, i) => { const d = `${month}-${String(i + 1).padStart(2, "0")}`;
          return <button type="button" key={d} data-day={d} className={`${d === p.value ? "on" : ""} ${d === today() ? "today" : ""}`} disabled={!!p.min && d < p.min} tabIndex={d === day ? 0 : -1} aria-label={nice(d)} aria-pressed={d === p.value} onClick={() => take(d)}>{i + 1}</button>; })}</div>
      {p.quick?.length ? <div className="cal-q">{p.quick.map((x) => <button type="button" key={x.label} onClick={() => take(x.value)}>{x.label}</button>)}</div> : null}
    </div>, document.body) : null}
  </>;
}

/** A switch between a few choices, with a thumb that slides to the chosen one. */
export function Seg<T extends string>(p: { label: string; value: T | null; options: readonly { value: T; label: string; icon?: string; tone?: "good" | "bad"; badge?: number }[]; onPick: (value: T) => void; disabled?: boolean; className?: string }) {
  const ref = useRef<HTMLDivElement>(null), [thumb, setThumb] = useState<CSSProperties | null>(null);
  useLayoutEffect(() => {
    const measure = () => { const b = ref.current?.querySelector<HTMLElement>('[aria-pressed="true"]'); setThumb(b ? { width: b.offsetWidth, transform: `translateX(${b.offsetLeft}px)` } : null); };
    measure(); addEventListener("resize", measure); void document.fonts?.ready.then(measure);
    return () => removeEventListener("resize", measure);
  }, [p.value, p.options.length]);
  return <div ref={ref} className={`seg ${p.className ?? ""}`} role="group" aria-label={p.label}>
    {thumb ? <i className="seg-th" style={thumb} aria-hidden="true" /> : null}
    {p.options.map((o) => <button type="button" key={o.value} className={o.tone ?? ""} aria-pressed={o.value === p.value} disabled={p.disabled} onClick={() => p.onPick(o.value)}>{o.icon ? <Icon name={o.icon} /> : null}<span>{o.label}</span>{o.badge ? <b>{o.badge}</b> : null}</button>)}
  </div>;
}

/** A number with a minus and a plus. It keeps what is typed until focus leaves, then gives back a number or nothing. */
export function NumberField(p: { id: string; value: number | null; onChange: (value: number | null) => void; step?: number; prefix?: string; unit?: string | null; disabled?: boolean }) {
  const [text, setText] = useState(p.value === null ? "" : String(p.value));
  useEffect(() => { setText(p.value === null ? "" : String(p.value)); }, [p.value]);
  const commit = () => { const raw = text.replace(/,/g, "").trim(), n = Number(raw); if (raw === "") p.onChange(null); else if (Number.isFinite(n)) p.onChange(Math.max(0, n)); else setText(p.value === null ? "" : String(p.value)); };
  const bump = (by: number) => p.onChange(Math.max(0, (Number(text.replace(/,/g, "")) || 0) + by));
  return <div className="numf">
    {p.prefix ? <span className="pre">{p.prefix}</span> : null}
    <button type="button" className="st" aria-label="Less" disabled={p.disabled} onClick={() => bump(-(p.step ?? 1))}><Icon name="remove" /></button>
    <input id={p.id} type="text" inputMode="decimal" autoComplete="off" placeholder="None" value={text} readOnly={p.disabled} onChange={(e) => setText(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} />
    <button type="button" className="st" aria-label="More" disabled={p.disabled} onClick={() => bump(p.step ?? 1)}><Icon name="add" /></button>
    {p.unit ? <span className="unit">{p.unit}</span> : null}
  </div>;
}

/** A number that counts up to its value when it first appears or changes. */
export function CountUp({ to }: { to: number }) {
  const [n, setN] = useState(to);
  useEffect(() => {
    if (calm()) { setN(to); return; }
    const t0 = performance.now(); let frame = 0;
    const step = (t: number) => { const k = Math.min(1, (t - t0) / 650); setN(Math.round(to * (1 - (1 - k) ** 3))); if (k < 1) frame = requestAnimationFrame(step); };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [to]);
  return <>{num(n)}</>;
}

/** A value that only changes after it has stayed the same for a moment, so heavy work doesn't run on every key. */
export function useSettled<T>(value: T, ms: number): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => { const t = setTimeout(() => setSettled(value), ms); return () => clearTimeout(t); }, [value, ms]);
  return settled;
}
