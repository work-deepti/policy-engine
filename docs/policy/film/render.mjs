// Draws the film. OUT=<work folder> node render.mjs <what> [scene,scene]
//   stills  one picture near the end of each scene, and one from its middle
//   film    each scene as its own video (<scene>.mp4), so one can be redone alone
//   join    all scenes and the narration as one film
// The work folder holds <scene>.wav and <scene>.cues.json (from say.py) and the
// pictures of the real screens.
import { createRequire } from "node:module"; import fs from "node:fs"; import http from "node:http"; import { spawn, spawnSync } from "node:child_process";
const { chromium } = createRequire("/")("playwright");
const OUT = process.env.OUT.replace(/\/?$/, "/"), HERE = new URL("./", import.meta.url).pathname, [WHAT, PICK] = process.argv.slice(2), FPS = 30, WORKERS = 4;
const json = (f, none) => (fs.existsSync(f) ? JSON.parse(fs.readFileSync(f)) : none);
const script = json(HERE + "script.json"), local = json(HERE + "local.json", {});
const order = ["title", ...script.chapters.flatMap((c, i) => [{ n: i + 1, name: c.name }, ...c.scenes.map((s) => s.id)]), "end"];
const cues = Object.fromEntries(script.chapters.flatMap((c) => c.scenes).map((s) => [s.id, json(OUT + s.id + ".cues.json")]));
const TYPE = { html: "text/html", css: "text/css", js: "text/javascript", png: "image/png" };
const server = http.createServer((q, r) => { const n = q.url.split("?")[0].slice(1), f = [HERE + n, OUT + n].find((x) => fs.existsSync(x)); if (!f) { r.writeHead(404); r.end(); return; } r.writeHead(200, { "content-type": TYPE[n.split(".").pop()] ?? "" }); fs.createReadStream(f).pipe(r); }).listen(0);
const browser = await chromium.launch(), errors = [];
async function open(only) {
  const p = await browser.newPage({ viewport: { width: 1920, height: 1080 } }); p.on("pageerror", (e) => errors.push(`${only}: ${e.message}`));
  await p.goto(`http://localhost:${server.address().port}/film.html`, { waitUntil: "networkidle" });
  const info = await p.evaluate(([o, c, l, x]) => { window.LOCAL = l; return setup(o, c, x); }, [order, cues, local, only]);
  await p.evaluate(async () => { await document.fonts.ready; await Promise.all([...document.images].map((i) => i.decode())); });
  return [p, info];
}
const [first, info] = await open([]); await first.close();
const plan = PICK ? info.plan.filter((s) => PICK.split(",").includes(s.id)) : info.plan;
const run = async (work) => { const todo = [...plan].sort((a, b) => b.d - a.d); await Promise.all(Array.from({ length: WORKERS }, async () => { for (let s; (s = todo.shift());) await work(s); })); };
if (WHAT === "stills") await run(async (s) => { const [p] = await open([s.id]); for (const [n, t] of [["mid", s.d * 0.5], ["end", s.d - 0.9]]) { await p.evaluate((x) => seek(x), s.at + t); await p.screenshot({ path: `${OUT}still-${s.id}-${n}.jpg`, type: "jpeg", quality: 80 }); } await p.close(); });
if (WHAT === "film") await run(async (s) => {
  const [p] = await open([s.id]), from = Math.round(s.at * FPS), to = Math.round((s.at + s.d) * FPS);
  const ff = spawn("ffmpeg", ["-y", "-loglevel", "error", "-f", "image2pipe", "-framerate", String(FPS), "-c:v", "mjpeg", "-i", "-", "-c:v", "libx264", "-preset", "veryfast", "-crf", "19", "-pix_fmt", "yuv420p", "-threads", "1", `${OUT}${s.id}.part.mp4`], { stdio: ["pipe", "inherit", "inherit"] });
  for (let f = from; f < to; f++) { await p.evaluate((x) => seek(x), f / FPS + 0.0005); if (!ff.stdin.write(await p.screenshot({ type: "jpeg", quality: 93 }))) await new Promise((r) => ff.stdin.once("drain", r)); }
  ff.stdin.end(); await new Promise((r) => ff.on("close", r)); fs.renameSync(`${OUT}${s.id}.part.mp4`, `${OUT}${s.id}.mp4`); await p.close(); console.log(s.id, to - from);
});
if (WHAT === "join") {
  fs.writeFileSync(OUT + "all.txt", info.plan.map((s) => `file '${OUT}${s.id}.mp4'`).join("\n"));
  const said = info.plan.filter((s) => cues[s.id]), ins = said.flatMap((s) => ["-i", `${OUT}${s.id}.wav`]), ms = (s) => Math.round((Math.round(s.at * FPS) / FPS + s.lead) * 1000);
  const mix = said.map((s, i) => `[${i + 1}]adelay=${ms(s)}[a${i}]`).join(";") + ";" + said.map((_, i) => `[a${i}]`).join("") + `amix=inputs=${said.length}:normalize=0:duration=longest,loudnorm=I=-16:TP=-1.5:LRA=11,aresample=48000,apad[o]`;
  const r = spawnSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", OUT + "all.txt", ...ins, "-filter_complex", mix, "-map", "0:v", "-map", "[o]", "-c:v", "copy", "-c:a", "aac", "-b:a", "160k", "-shortest", "-movflags", "+faststart", OUT + "film.mp4"], { stdio: "inherit" }); if (r.status) errors.push("ffmpeg join failed");
}
fs.writeFileSync(OUT + "plan.json", JSON.stringify(info, null, 1)); console.log("total", info.total.toFixed(1), "errors", errors); await browser.close(); server.close();
