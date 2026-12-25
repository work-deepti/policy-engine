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
const SCENES = {
  title: { dark: true, d: 3.4, chap: null, html: `<div style="left:0;right:0;top:360px;text-align:center"><div id="tm" style="width:120px;height:120px;margin:0 auto 34px">${MARK}</div><h1 id="t1">The policy engine</h1><p id="t2" style="font-size:38px;color:#D5D8F8;margin-top:22px">From the first idea to what comes next</p></div><div id="t3" style="left:0;right:0;bottom:90px;text-align:center;font-size:27px;color:#C9CBF0">Preview for sign-off · three scenes from the full film</div>`,
    draw(e, t) { show($("#tm", e), t, 0.1, 1e9, { s: 0.7 }); show($("#t1", e), t, 0.4); show($("#t2", e), t, 0.7); show($("#t3", e), t, 1.2); } },
  question: { dark: true, chap: "Why we need it", html: `
    <svg class="abs" style="inset:0" width="1920" height="1080" fill="none" stroke="rgba(255,255,255,.45)" stroke-width="3">${[[470, 330], [1450, 330], [470, 690], [1450, 690]].map(([x, y]) => `<path class="ln" d="M${x < 960 ? 700 : 1220} ${y < 500 ? 460 : 560}L${x + (x < 960 ? 150 : -150)} ${y}"/>`).join("")}</svg>
    <div id="ask" class="card" style="left:560px;top:410px;width:800px;padding:44px 50px;color:var(--night)"><p class="lab">Employee asks</p><p id="typed" style="font:700 44px/1.25 var(--display);letter-spacing:-.02em;margin-top:10px;min-height:110px"></p></div>
    ${[["person", "Who is asking", 230, 270], ["location_on", "Where they work", 1300, 270], ["workspace_premium", "Their level", 230, 640], ["event", "The date", 1300, 640]].map(([i, n, x, y]) => `<div class="fx glass" style="left:${x}px;top:${y}px;width:390px;padding:26px 30px;display:flex;gap:20px;align-items:center;font:700 32px var(--display)">${ms(i)}${n}</div>`).join("")}
    ${["One App", "Attendance", "Travel", "Payroll"].map((n, i) => `<div class="app glass" style="left:${190 + i * 395}px;top:300px;width:355px;height:470px;padding:30px"><p style="font:800 36px var(--display)">${n}</p><p style="font-size:23px;color:#C9CBF0">Its own copy of the rules</p>${[0, 1, 2].map((k) => `<div class="cp" data-k="${k}" style="margin-top:18px;background:#fff;color:var(--night);border-radius:16px;padding:16px 20px;font-weight:600;font-size:23px;display:flex;gap:12px;align-items:center">${ms("rule")}Leave rule</div>`).join("")}</div>`).join("")}`,
    draw(e, t, c) {
      const q = "Can I take 3 days of casual leave from Monday?", n = Math.round(q.length * clamp((t - 0.5) / (c[0].d * 0.9))), swap = c[3].t - 0.1;
      show($("#ask", e), t, 0.1, swap, { s: 0.95 }); $("#typed", e).innerHTML = q.slice(0, n) + (n < q.length ? '<span style="color:var(--indigo)">|</span>' : "");
      const from = c[2].t, each = c[2].d / 5; e.querySelectorAll(".fx").forEach((f, i) => { show(f, t, from + each * (i + 1), swap); }); e.querySelectorAll(".ln").forEach((l, i) => { line(l, t, from + each * (i + 1) - 0.2, 0.5); l.style.opacity = 1 - inout((t - swap) / 0.4); });
      e.querySelectorAll(".app").forEach((a, i) => { show(a, t, swap + 0.4 + i * 0.16); a.querySelectorAll(".cp").forEach((p, k) => show(p, t, k ? c[4].t + 0.3 + k * 0.7 + i * 0.13 : swap + 0.9 + i * 0.16, 1e9, { s: 0.9, y: 18 })); });
    } },
  example: { chap: "How the logic works", html: `
    <h2 id="x0" style="left:120px;top:132px">One rule, one exception, two people.</h2><p id="x0b" class="lab" style="left:122px;top:206px">Sample values, not company policy</p>
    <svg class="abs" style="inset:0" width="1920" height="1080" fill="none" stroke-width="5" stroke-linecap="round"><path id="l1" stroke="#171C8F" d="M960 600C1050 600 1050 616 1138 616"/><path id="l2" stroke="#171C8F" d="M960 362C1050 362 1050 370 1138 370"/></svg>
    <div id="r1" class="card" style="left:120px;top:270px;width:840px;padding:32px 38px"><p class="lab">Casual leave · the usual answer</p><div style="display:flex;justify-content:space-between;align-items:center;margin-top:14px"><span class="chip">${ms("groups")}Everyone</span><b style="font:800 46px var(--display);color:var(--indigo)">At most 3 days</b></div></div>
    <div id="r2" class="card" style="left:120px;top:486px;width:840px;padding:32px 38px"><p class="lab">Casual leave · an exception</p>
      <div style="display:flex;justify-content:space-between;align-items:center;margin-top:14px"><span id="inc" class="chip in">${ms("check")}Manufacturing Gujarat</span><b style="font:800 46px var(--display);color:var(--indigo)">At most 2 days</b></div>
      <div style="display:flex;gap:12px;margin-top:16px"><span class="chip out xx">${ms("block")}General Manager</span><span class="chip out xx">${ms("block")}Deputy General Manager</span></div></div>
    ${[["p1", 516, "Senior Manager", "2 days"], ["p2", 270, "General Manager", "3 days"]].map(([id, y, n, v]) => `<div id="${id}" class="card" style="left:1140px;top:${y}px;width:660px;height:200px;padding:32px 38px;display:flex;gap:22px;align-items:center"><span style="width:84px;height:84px;flex:none;border-radius:26px;background:var(--tint);color:var(--indigo);display:grid;place-items:center">${ms("person")}</span><div style="flex:1"><p style="font:700 33px var(--display);color:var(--night);white-space:nowrap">${n}</p><p class="lab">Hansalpur plant</p></div><b class="v" style="font:800 54px var(--display);color:var(--night);white-space:nowrap">${v}</b></div>`).join("")}
    <div id="win" style="left:120px;top:796px;width:1680px;height:92px;border-radius:24px;background:linear-gradient(145deg,var(--night),var(--indigo));color:#fff;display:flex;align-items:center;justify-content:center;gap:18px;font:700 36px var(--display)">${ms("verified")}The most specific rule wins</div>`,
    draw(e, t, c) {
      show($("#x0", e), t, 0.1); show($("#x0b", e), t, 0.4); show($("#r1", e), t, c[1].t); show($("#r2", e), t, c[2].t + 0.2); show($("#inc", e), t, c[2].t + c[2].d * 0.3, 1e9, { y: 14 }); e.querySelectorAll(".xx").forEach((x, i) => show(x, t, c[2].t + c[2].d * (0.56 + i * 0.16), 1e9, { y: 14 }));
      show($("#p1", e), t, c[3].t - 0.1, 1e9, { y: 0, x: 60 }); line($("#l1", e), t, c[3].t + 0.5, 0.8); show($("#p1 .v", e), t, c[3].t + c[3].d * 0.72, 1e9, { s: 0.6, y: 0 });
      show($("#p2", e), t, c[4].t - 0.1, 1e9, { y: 0, x: 60 }); line($("#l2", e), t, c[4].t + 0.5, 0.8); show($("#p2 .v", e), t, c[4].t + c[4].d * 0.72, 1e9, { s: 0.6, y: 0 });
      $("#l1", e).style.opacity = t > c[3].t + 0.5 ? 1 : 0; $("#l2", e).style.opacity = t > c[4].t + 0.5 ? 1 : 0; show($("#win", e), t, c[5].t - 0.1);
    } },
  change: { chap: "What you have today", html: `<div id="win2" class="card" style="left:150px;top:128px;width:1620px;height:812px;overflow:hidden"><div style="height:46px;background:#E9EBF5;display:flex;align-items:center;gap:10px;padding:0 20px;position:relative;z-index:2"><i style="width:14px;height:14px;border-radius:50%;background:#C6CAE2"></i><i style="width:14px;height:14px;border-radius:50%;background:#C6CAE2"></i><i style="width:14px;height:14px;border-radius:50%;background:#C6CAE2"></i><span style="margin-left:14px;font-size:20px;color:var(--mute);font-weight:500">Policy engine console · the real screen, with sample values and made-up headcounts</span></div><div id="view" style="position:relative;height:766px;overflow:hidden"><img id="im" src="change.png" style="position:absolute;left:0;top:0;width:1440px;transform-origin:0 0"><div id="hl" style="position:absolute;border-radius:18px;box-shadow:0 0 0 5px var(--now),0 0 0 4000px rgba(1,4,75,.16)"></div></div></div>`,
    draw(e, t, c) {
      show($("#win2", e), t, 0, 1e9, { s: 0.96 });
      // Where the camera looks (centre and zoom), and what it points at, over the screen's own coordinates.
      const a = c[0], K = [[0, 720, 340, 1.125, null], [a.t + a.d * 0.12, 680, 455, 1.75, [318, 391, 718, 134]], [a.t + a.d * 0.55, 680, 640, 1.75, [318, 600, 718, 92]], [a.t + a.d * 0.72, 680, 800, 1.75, [318, 722, 718, 212]], [c[1].t - 0.2, 1190, 440, 1.6, [1062, 194, 352, 494]], [c[2].t + c[2].d * 0.12, 856, 1190, 1.42, [298, 1029, 1116, 94]], [c[2].t + c[2].d * 0.7, 1000, 1400, 1.42, [734, 1195, 680, 624]]];
      let i = K.findLastIndex((k) => t >= k[0]); const p = K[Math.max(0, i - 1)], q = K[i], k = i ? inout((t - q[0]) / 1.1) : 1, z = mix(p[3], q[3], k), x = mix(p[1], q[1], k), y = mix(p[2], q[2], k);
      const tx = clamp(810 - x * z, 1620 - 1440 * z, 0), ty = clamp(383 - y * z, 766 - 1963 * z, 0);
      $("#im", e).style.transform = `translate(${tx}px,${ty}px) scale(${z})`;
      const h = $("#hl", e), b = q[4], v = out((t - q[0] - 0.75) / 0.4) * (K[i + 1] ? 1 - clamp((t - K[i + 1][0] + 0.25) / 0.25) : 1); h.style.opacity = b ? v : 0; if (b) Object.assign(h.style, { left: `${b[0] * z + tx}px`, top: `${b[1] * z + ty}px`, width: `${b[2] * z}px`, height: `${b[3] * z}px` });
    } },
  end: { dark: true, d: 3.6, chap: null, html: `<div style="left:0;right:0;top:400px;text-align:center"><h1 id="e1" style="font-size:76px">End of the preview</h1><p id="e2" style="font-size:36px;color:#D5D8F8;margin-top:24px">The full film has 32 scenes, about 9 minutes.</p></div>`, draw(e, t) { show($("#e1", e), t, 0.1); show($("#e2", e), t, 0.5); } },
};
/** Long sentences are shown in two or three pieces, split where the reader would pause. */
function pieces(c) { const max = 74, w = []; let cur = ""; for (const p of c.s.split(/(?<=[,;:])\s+/)) { if (cur && (cur + " " + p).length > max) { w.push(cur); cur = p; } else cur = cur ? `${cur} ${p}` : p; } w.push(cur); const n = w.reduce((a, x) => a + x.length, 0); let t = c.t; return w.map((s) => { const d = c.d * s.length / n, r = { s, t, d }; t += d; return r; }); }
window.setup = (order, cues) => {
  let at = 0; const plan = order.map((id) => { const s = SCENES[id], c = cues[id], lead = c ? 0.5 : 0, d = c ? lead + c.at(-1).t + c.at(-1).d + 0.8 : s.d; const el = document.createElement("div"); el.className = `scene ${s.dark ? "dark" : "light"}`; el.innerHTML = s.html + (s.chap ? `<div class="chap" style="color:${s.dark ? "#fff" : "var(--night)"}">${MARK}${s.chap}</div>` : "") + '<div class="sub"><span></span></div>'; document.body.append(el); const r = { id, s, el, at, d, lead, c: c?.map((x) => ({ ...x, t: x.t + lead })) }; r.subs = r.c?.flatMap(pieces) ?? []; at += d; return r; });
  const bar = document.createElement("div"); bar.className = "abs bar"; document.body.append(bar);
  window.seek = (t) => { plan.forEach((p, i) => { const u = t - p.at, on = u >= -0.001 && (u < p.d || i === plan.length - 1); p.el.style.visibility = on ? "visible" : "hidden"; if (!on) return; p.el.style.opacity = Math.min(1, u / 0.3 + (i ? 0 : 1)); p.s.draw(p.el, u, p.c); const sb = p.subs.find((x) => u >= x.t - 0.05 && u < x.t + x.d + 0.25), box = p.el.querySelector(".sub span"); box.textContent = sb?.s ?? ""; box.style.visibility = sb ? "inherit" : "hidden"; }); bar.style.width = `${1920 * clamp(t / at)}px`; };
  return { total: at, plan: plan.map(({ id, at, d, lead }) => ({ id, at, d, lead })) };
};
