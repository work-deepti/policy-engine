// The film is one page that can show any moment: seek(t) draws the frame at
// t seconds, so frames can be captured in any order and always come out the
// same. CUES (from the recorded narration) says when each sentence starts.
const $ = (s, el = document) => el.querySelector(s), clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const out = (k) => 1 - (1 - clamp(k)) ** 4, inout = (k) => { k = clamp(k); return k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2; }, mix = (a, b, k) => a + (b - a) * k;
/** Shows an element from `t0` (rising a little), and hides it again from `t1`. */
function show(el, t, t0, t1 = 1e9, o = {}) {
  const a = out((t - t0) / (o.d ?? 0.7)), z = inout((t - t1) / 0.45), k = a * (1 - z);
  el.style.opacity = k; el.style.transform = `translate(${(o.x ?? 0) * (1 - a)}px,${(o.y ?? 34) * (1 - a) - 22 * z}px) scale(${mix(o.s ?? 1, 1, a)})`;
}
/** Draws a line on from `t0`. */
const line = (el, t, t0, d = 0.9) => { const n = el.getTotalLength(); el.style.strokeDasharray = n; el.style.strokeDashoffset = n * (1 - inout((t - t0) / d)); };
const MARK = '<svg viewBox="0 0 256 256"><g transform="translate(128 128)"><path fill="currentColor" d="M103.68-22.04A106 106 0 1 1 22.04-103.68L11.23-52.82A54 54 0 1 0 52.82-11.23Z"/><circle cx="56.57" cy="-56.57" r="26" fill="#F7A21B"/></g></svg>';
const ms = (n) => `<span class="ms">${n}</span>`;
/** Long sentences are shown in two or three pieces, split where the reader would pause. */
function pieces(c) { const max = 74, w = []; let cur = ""; for (const p of c.s.split(/(?<=[,;:])\s+/)) { if (cur && (cur + " " + p).length > max) { w.push(cur); cur = p; } else cur = cur ? `${cur} ${p}` : p; } w.push(cur); const n = w.reduce((a, x) => a + x.length, 0); let t = c.t; return w.map((s) => { const d = c.d * s.length / n, r = { s, t, d }; t += d; return r; }); }
/** `order`: scene IDs, and chapters as { n, name }. Only the scenes in `only` are put on the page. */
window.setup = (order, cues, only = null) => {
  let at = 0, chapter = ""; const plan = order.map((x) => { if (x.name) chapter = x.name; const id = x.name ? `chapter${x.n}` : x, s = x.name ? chapterCard(x.n, x.name) : SCENES[id], c = cues[id], on = !only || only.includes(id), lead = c ? 0.5 : 0, d = c ? lead + c.at(-1).t + c.at(-1).d + 0.8 : s.d; const el = document.createElement("div"); el.className = `scene ${s.dark ? "dark" : "light"}`; el.innerHTML = !on ? "" : s.html + (c ? `<div class="chap" style="color:${s.dark ? "#fff" : "var(--night)"}">${MARK}${chapter}</div>` : "") + '<div class="sub"><span></span></div>'; document.body.append(el); const r = { id, s, el, at, d, lead, on, c: c?.map((x) => ({ ...x, t: x.t + lead })) }; r.subs = r.c?.flatMap(pieces) ?? []; at += d; return r; });
  const bar = document.createElement("div"); bar.className = "abs bar"; document.body.append(bar);
  window.seek = (t) => { plan.forEach((p, i) => { const u = t - p.at, on = u >= -0.001 && (u < p.d || i === plan.length - 1); p.el.style.visibility = on ? "visible" : "hidden"; if (!on || !p.on) return; p.el.style.opacity = Math.min(1, u / 0.3 + (i ? 0 : 1)); p.s.draw(p.el, u, p.c); const sb = p.subs.find((x) => u >= x.t - 0.05 && u < x.t + x.d + 0.25), box = p.el.querySelector(".sub span"); box.textContent = sb?.s ?? ""; box.style.visibility = sb ? "inherit" : "hidden"; }); bar.style.width = `${1920 * clamp(t / at)}px`; };
  return { total: at, plan: plan.map(({ id, at, d, lead }) => ({ id, at, d, lead })) };
};
