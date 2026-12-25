import { createRequire } from "node:module"; import fs from "node:fs"; import http from "node:http"; import { spawn } from "node:child_process"; const { chromium } = createRequire("/")("playwright");
// Draws the film frame by frame and joins the frames with ffmpeg.
// OUT=<work folder> node render.mjs <scene,scene> film | stills <t,t>
// The work folder holds cues.json (from say.py) and change.png (the console).
const S=process.env.OUT.replace(/\/?$/,"/"), F=new URL("./",import.meta.url).pathname, ORDER=process.argv[2].split(","), MODE=process.argv[3], FPS=30;
const srv=http.createServer((q,r)=>{const n=q.url.split("?")[0].slice(1); const f=fs.existsSync(F+n)?F+n:S+n; if(!fs.existsSync(f)){r.writeHead(404);r.end();return;} r.writeHead(200,{"content-type":{html:"text/html",css:"text/css",js:"text/javascript",png:"image/png"}[n.split(".").pop()]}); fs.createReadStream(f).pipe(r);}).listen(0); const port=srv.address().port;
const cues=JSON.parse(fs.readFileSync(S+"cues.json")); const b=await chromium.launch(); const errs=[];
const open=async()=>{const p=await b.newPage({viewport:{width:1920,height:1080}}); p.on("pageerror",e=>errs.push(e.message)); await p.goto(`http://localhost:${port}/film.html`,{waitUntil:"networkidle"}); const info=await p.evaluate(([o,c])=>setup(o,c),[ORDER,cues]); await p.evaluate(async()=>{await document.fonts.ready; await Promise.all([...document.images].map(i=>i.decode())); seek(0);}); await p.waitForTimeout(400); return [p,info];};
const [p0,info]=await open(); console.log(JSON.stringify(info));
if(MODE==="stills"){ for(const [i,t] of process.argv[4].split(",").map(Number).entries()){ await p0.evaluate(x=>seek(x),t); await p0.screenshot({path:S+`still${i}.jpg`,type:"jpeg",quality:80}); } }
else { const N=Math.round(info.total*FPS), W=4, pages=[p0]; while(pages.length<W) pages.push((await open())[0]);
  await Promise.all(pages.map(async(p,w)=>{ const from=Math.floor(N*w/W), to=Math.floor(N*(w+1)/W); const ff=spawn("ffmpeg",["-y","-loglevel","error","-f","image2pipe","-framerate",String(FPS),"-c:v","mjpeg","-i","-","-c:v","libx264","-preset","veryfast","-crf","18","-pix_fmt","yuv420p","-threads","1",S+`part${w}.mp4`],{stdio:["pipe","inherit","inherit"]});
    for(let f=from;f<to;f++){ await p.evaluate(x=>seek(x),f/FPS); const j=await p.screenshot({type:"jpeg",quality:93}); if(!ff.stdin.write(j)) await new Promise(r=>ff.stdin.once("drain",r)); } ff.stdin.end(); await new Promise(r=>ff.on("close",r)); }));
  fs.writeFileSync(S+"parts.txt",[0,1,2,3].map(w=>`file '${S}part${w}.mp4'`).join("\n")); fs.writeFileSync(S+"plan.json",JSON.stringify(info)); console.log("frames",N); }
console.log("errors",errs); await b.close(); srv.close();
