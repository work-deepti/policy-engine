// Upload a policy, check what was read against the document, and see what
// apps then say. The reading is Claude's, on the viewer's own account; the
// checks, the rules and the answers are the policy engine's (engine.js).
{
  const P = window.PolicyUpload, C = window.COMPANY, KEY = "policy-upload-1";
  const $ = (s, el = document) => el.querySelector(s);
  const esc = (x) => String(x ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const icon = (n) => `<span class="ms" aria-hidden="true">${n}</span>`;
  const today = () => new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
  const nice = (iso) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).replace("Sept", "Sep");
  const many = (n, one, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;

  // ---- What is kept, in this browser only ----
  const FIRST = { rules: P.RULES, additions: { topics: [], words: {} } };
  let S = { shelf: [], draft: null, order: "level", person: { place: C.places[0].id, level: "MGR", more: {} }, day: null, ask: null };
  try { const kept = JSON.parse(localStorage.getItem(KEY)); if (kept && Array.isArray(kept.shelf)) S = { ...S, ...kept }; } catch { /* nothing kept, or not allowed */ }
  const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { /* the page works without it */ } };
  let step = S.draft ? "check" : "upload", pictures = [], busy = null, failed = "", sure = false, open = null, result = null;

  const live = () => S.shelf.at(-1)?.live ?? FIRST;
  function facts() {
    const word = (f) => ({ kind: "word", whenMissing: "unknown", sent: true, ...f });
    return { ...P.FACTS, order: S.order === "level" ? [...C.order, "level"] : ["level", ...C.order],
      facts: { ...P.FACTS.facts, serviceYears: { ...P.FACTS.facts.serviceYears, sent: true }, ...Object.fromEntries(Object.entries(C.facts).map(([k, f]) => [k, word(f)])) } };
  }
  const work = () => { const d = S.draft; result = d ? P.toChange(P.takeReading(d.reading), { live: live(), facts: facts(), text: d.text || null, document: d.title, owner: "HR policy", from: d.from, end: d.end }) : null; };
  const say = (text) => { const el = $("#say"); el.textContent = text; clearTimeout(say.t); say.t = setTimeout(() => { el.textContent = ""; }, 4000); };

  // ---- Reading ----
  const WHY = {
    not_granted: "Claude wasn't allowed to read it. Choose the file again to be asked once more, or reload the page.",
    sampling_disabled: "Claude isn't available on this account.", rate_limited: "Claude is busy, or you've reached your usage limit. Try again in a while.",
    session_expired: "You've been signed out. Sign in to Claude and try again.", refused: "Claude declined to read this document.",
    image_rejected: "One of the pictures couldn't be used. Try a clearer or smaller one.", invalid_json: "The answer came back incomplete. Try again; if it keeps happening, upload the policy in smaller parts.",
  };
  /** A long document in parts, cut between lines. */
  function inParts(text, size = 14000) {
    const out = [""];
    for (const line of text.split("\n")) { if (out.at(-1).length + line.length > size && out.at(-1)) out.push(""); out[out.length - 1] += `${line}\n`; }
    return out;
  }
  async function take(file) {
    if (!file || busy) return;
    failed = ""; busy = { name: file.name, words: "Opening the file", done: 0.04, stop: new AbortController() }; step = "upload"; draw();
    const { signal } = busy.stop;
    try {
      const got = await PolicyFiles.wordsOf(file, (n, of) => { tell(`Reading page ${n} of ${of}`, 0.04 + 0.08 * (n / of)); });
      const sample = window.claude?.use ? await window.claude.use("sample") : null;
      if (signal.aborted) return;
      if (!sample) throw { words: "Reading a new document needs Claude, which isn't available here. Open this page in Claude and sign in. The sample works without it." };
      const per = got.pictures.length ? (await sample.limits()).images?.maxCount ?? 0 : 0;
      if (got.pictures.length && !per) throw { words: "This is a scan, and pictures can't be read here. Upload a PDF or Word file with selectable text." };
      const parts = got.pictures.length ? Array.from({ length: Math.ceil(got.pictures.length / per) }, (_, i) => got.pictures.slice(i * per, (i + 1) * per)) : inParts(got.text);
      const readings = [];
      let found = 0;
      for (const [i, part] of parts.entries()) {
        const where = parts.length > 1 ? `Part ${i + 1} of ${parts.length}. ` : "", at = 0.12 + 0.86 * (i / parts.length);
        tell(`${where}Claude is reading. This can take a minute or two.`, at);
        const images = Array.isArray(part) ? part : null;
        const raw = await sample.json(P.readingPrompt({
          text: images ? "(The document is in the attached pictures, in page order. Copy quotes from them.)" : part, document: file.name, live: live(), facts: facts(),
          part: { n: i + 1, of: parts.length, topics: P.joinReadings(readings).topics },
        }), { modelTier: "complex", signal, ...(images ? { images } : {}), onText: ({ text }) => {
          const n = (text.match(/"quote"\s*:/g) ?? []).length;
          tell(`${where}Found ${many(found + n, "line")} so far`, at + (0.86 / parts.length) * (1 - Math.exp(-n / 14)));
        } });
        readings.push(P.takeReading(raw)); found += readings.at(-1).rules.length;
      }
      const reading = P.joinReadings(readings);
      reading.left.push(...got.notes.map((why) => ({ quote: "", why })));
      pictures = got.pictures;
      start(file.name, got.text, got.pages, reading);
    } catch (e) {
      if (e?.code !== "cancelled" && !signal.aborted) { failed = e?.words ?? (e instanceof PolicyFiles.Unreadable ? e.message : WHY[e?.code] ?? "Something went wrong while reading. Try again."); if (!e?.words && !e?.code && !(e instanceof PolicyFiles.Unreadable)) console.error(e); }
    } finally { busy = null; draw(); }
  }
  const tell = (words, done) => { if (!busy) return; busy.words = words; busy.done = Math.max(busy.done, done); const w = $("#words"); if (w) { w.textContent = words; $(".bar i").style.width = `${busy.done * 100}%`; } };
  function start(name, text, pages, reading) {
    if (!reading.rules.length) { failed = "No rules were found in this document. Check that it is a policy, or upload it in smaller parts."; return; }
    const now = today();
    S.draft = { name, title: reading.title, text, pages, reading, says: reading.effectiveFrom, from: reading.effectiveFrom && reading.effectiveFrom > now ? reading.effectiveFrom : now, end: [], ok: [] };
    open = null; step = "check"; keep(); scrollTo(0, 0);
  }

  // ---- Upload ----
  function uploadView() {
    const shelf = S.shelf.map((x, i) => `<li><div><b>${esc(x.title)}</b><small>${many(x.count, "rule")} from ${nice(x.from)}</small></div>${i === S.shelf.length - 1 ? `<button class="link" id="back" data-do="back">${sure ? "Really take it back?" : "Take back"}</button>` : ""}</li>`).reverse().join("");
    const inside = busy
      ? `<h2>Reading your policy</h2><p>${esc(busy.name)}</p><div class="bar"><i style="width:${busy.done * 100}%"></i></div><p class="reading" id="words" role="status">${esc(busy.words)}</p><button class="link" id="stop" data-do="stop">Stop</button>`
      : `<h2>Drop a policy here</h2><p>PDF, Word, Excel, text, a scan or a photo. Claude turns it into rules, and you check each one against the document.</p>${failed ? `<p class="error" role="alert">${esc(failed)}</p>` : ""}
        <div class="row"><button class="main" id="choose" data-do="choose">${icon("upload_file")}Choose a file</button><button class="link" id="sample" data-do="sample">Try the sample policy</button></div>
        <p style="font-size:15px">The document’s text goes to Claude on your own account. Leave out anything with employee names.</p>`;
    return `<div class="start"><section class="drop" id="drop" aria-label="Upload a policy">${inside}</section>
      <aside class="side"><h2>In the rule book</h2>${shelf ? `<ul>${shelf}</ul>` : ""}<ul><li><div><b>Leave and extra hours</b><small>${many(P.RULES.length, "sample rule")} from the One App prototype</small></div></li></ul>
      <p class="note">This is a working model in your browser. It isn’t connected to the company’s apps yet.</p></aside></div>`;
  }

  // ---- Check ----
  const keyOf = (c) => `${c.topic}|${c.from === null ? "rest" : JSON.stringify([S.draft.reading.rules[c.from].who, S.draft.reading.rules[c.from].about, S.draft.reading.rules[c.from].values])}`;
  const settled = (c) => !c.look.length || S.draft.ok.includes(keyOf(c));
  const nameOf = (i) => `r${i}`;
  function fieldsOf(c) {
    const q = P.questionsWith(P.mergeAdditions(live().additions, result.additions))[c.topic], given = c.from === null ? {} : S.draft.reading.rules[c.from].values;
    if (q.topic) return q.topic.fields.map((f) => ({ ...f, value: given[f.name] ?? null }));
    return Object.entries(given).map(([name, value]) => ({ name, label: q.fields[name] ?? "Value", type: typeof value === "number" ? "number" : typeof value === "boolean" ? "yesNo" : "text", value }));
  }
  function input(c, i, f) {
    const at = `id="v${i}-${esc(f.name)}" class="v" data-card="${i}" data-field="${esc(f.name)}" data-type="${f.type}"`, pick = (list) => `<select ${at}><option value="">Not stated</option>${list.map(([v, l]) => `<option value="${esc(v)}" ${String(f.value) === v ? "selected" : ""}>${esc(l)}</option>`).join("")}</select>`;
    const label = `${esc(f.label.charAt(0).toUpperCase() + f.label.slice(1))}${f.type === "money" ? ", ₹" : ""}${f.unit ? ` ${esc(f.unit)}` : ""}`;
    const box = f.type === "yesNo" ? pick([["true", "Yes"], ["false", "No"]]) : f.type === "choice" ? pick(Object.entries(f.choices)) : f.type === "steps" ? `<input ${at} value="${esc((f.value ?? []).join(", "))}">`
      : `<input ${at} ${f.type === "time" ? 'type="time"' : f.type === "text" ? "" : 'type="number" min="0" step="any" inputmode="decimal"'} value="${esc(f.value ?? "")}">`;
    return `<label class="f">${label}${f.type === "steps" ? ", in order, with commas" : ""}${box}</label>`;
  }
  function card(c, i) {
    const on = open === i, done = c.look.length > 0 && settled(c);
    const about = [c.about, c.state === "same" ? "already in the rule book" : ""].filter(Boolean).join(" · ");
    return `<div class="rule ${on ? "on" : ""}" id="${nameOf(i)}"><button class="face" id="f${i}" data-do="open" data-i="${i}" aria-expanded="${on}"><span class="who">${esc(c.who)}${about ? `<small>${esc(about)}</small>` : ""}</span><span class="val">${c.before ? `<s>${esc(short(c.before))}</s>` : ""}${esc(short(c.does))}</span></button>
      ${c.look.length ? `<div class="look ${done ? "done" : ""}">${done ? "" : c.look.map((l) => `<p>${icon("visibility")}<span>${esc(l)}</span></p>`).join("")}<label><input type="checkbox" id="k${i}" data-ok="${i}" ${done ? "checked" : ""}>${done ? "You checked this" : "I’ve checked this"}</label></div>` : ""}
      ${on ? `<div class="more"><p class="why">“${esc(c.reason)}”</p><div class="fields">${fieldsOf(c).map((f) => input(c, i, f)).join("")}</div>${c.from === null ? "" : `<div><button class="link" id="x${i}" data-do="remove" data-i="${i}">Remove this line</button></div>`}</div>` : ""}</div>`;
  }
  /** "Hotel: ₹5,000 a night" beside its topic needs no label when there is one value. */
  const short = (does) => (does.includes(" · ") ? does : does.replace(/^[^:]+: /, "").replace(/^./, (x) => x.toUpperCase()));
  const plain = (text) => result.cards.reduce((t, c) => t.replaceAll(new RegExp(`${c.ruleId}( v\\d+)?(?![\\w-])`, "g"), `“${c.topicTitle}, ${[c.who, c.about].filter(Boolean).join(", ")}”`), text);
  function docView() {
    const d = S.draft;
    if (!d.text) return pictures.length ? pictures.map((_, i) => `<img alt="Page ${i + 1}" data-picture="${i}">`).join("") : "This was read from pictures, which aren’t kept when the page is reloaded.";
    const spots = result.cards.flatMap((c, i) => (c.place ? [{ ...c.place, i, warn: !settled(c) }] : []));
    const cuts = [...new Set([0, d.text.length, ...spots.flatMap((s) => [s.start, s.end])])].sort((a, b) => a - b);
    return cuts.slice(0, -1).map((from, n) => {
      const here = spots.filter((s) => s.start <= from && s.end >= cuts[n + 1]), words = esc(d.text.slice(from, cuts[n + 1]));
      return here.length ? `<mark class="${here.some((s) => s.warn) ? "warn" : ""} ${here.some((s) => s.i === open) ? "on" : ""}" data-cards="${here.map((s) => s.i).join(" ")}">${words}</mark>` : words;
    }).join("");
  }
  function checkView() {
    const d = S.draft, topics = [...new Set(result.cards.map((c) => c.topic))], waiting = result.cards.filter((c) => !settled(c)).length;
    const word = result.cards.filter((c) => !c.look.length).length, known = P.questionsWith(live().additions);
    const news = result.rules.length;
    return `<div class="top"><div><h2>${esc(d.title)}</h2><p class="sum">${many(word, "line")} found word for word. ${waiting ? `${many(waiting, "needs", "need")} a look.` : "Nothing left to look at."}</p></div>
        <label class="f">Starts on<input type="date" id="from" value="${d.from}" min="2026-01-02"></label>
        <label class="f">If a level rule and a team rule both fit<select id="order"><option value="level" ${S.order === "level" ? "selected" : ""}>Level wins</option><option value="team" ${S.order === "team" ? "selected" : ""}>Team or plant wins</option></select></label></div>
      ${d.says && d.says < d.from ? `<p class="sum" style="margin:-6px 0 16px;color:var(--mute)">The document says ${nice(d.says)}. The rules start on the day above, so answers for earlier days don’t change.</p>` : ""}
      ${result.problems.length ? `<div class="box bad" role="alert"><h3>Fix this first</h3><ul>${result.problems.slice(0, 6).map((p) => `<li>${esc(plain(p))}</li>`).join("")}</ul></div>` : ""}
      <div class="check"><section class="paper" aria-label="The document"><h3>${esc(d.name)}</h3><div class="doc" id="doc" tabindex="0">${docView()}</div></section>
      <section aria-label="What was read">${topics.map((t) => `<div class="topic"><h3>${esc(result.cards.find((c) => c.topic === t).topicTitle)}</h3><p>${known[t] ? "Apps already ask about this" : "A new kind of policy"}</p>${result.cards.map((c, i) => (c.topic === t ? card(c, i) : "")).join("")}</div>`).join("")}
        ${result.left.length ? `<details id="left"><summary>${icon("chevron_right")}Not turned into rules (${result.left.length})</summary><ul>${result.left.map((l) => `<li>${esc(l.why)}${l.quote ? `<q>${esc(l.quote)}</q>` : ""}</li>`).join("")}</ul></details>` : ""}
        ${result.silent.length || d.end.length ? `<details id="silent"><summary>${icon("chevron_right")}In the rule book, not in this document (${new Set([...result.silent.map((s) => s.ruleId), ...d.end]).size})</summary><p style="color:var(--mute)">They stay as they are unless you tick them. A ticked rule ends when this policy starts.</p>${live().rules.filter((r) => d.end.includes(r.id) || result.silent.some((s) => s.ruleId === r.id)).map((r) => { const s = result.silent.find((x) => x.ruleId === r.id); return `<label class="silent"><input type="checkbox" data-end="${esc(r.id)}" id="e-${esc(r.id)}" ${d.end.includes(r.id) ? "checked" : ""}><span>${esc(s ? `${s.who}: ${s.does}` : r.title)}</span></label>`; }).join("")}</details>` : ""}
      </section></div>
      <div class="foot"><p>${result.problems.length ? "There is a problem to fix above." : waiting ? `${many(waiting, "line")} left to check.` : !news ? "Everything here is in the rule book already." : "In the real service, a second person approves before this goes live."}</p>
        <button class="quiet" id="drop-draft" data-do="discard">Discard</button><button class="main" id="add" data-do="add" ${result.problems.length || waiting || !news ? "disabled" : ""}>Add to the rule book</button></div>`;
  }

  // ---- In the apps ----
  function appsView() {
    const f = facts(), now = live(), engine = P.createEngine(now.rules, { facts: f, additions: now.additions });
    const last = S.shelf.at(-1), day = S.day ?? (last && last.from > today() ? last.from : today()), place = C.places.find((p) => p.id === S.person.place) ?? C.places[0];
    const levels = { ...f.facts.level.values, ...now.additions.words.level }, asked = new Set([...now.additions.topics.flatMap((t) => t.asks.map((a) => a.name)), "leaveType", "request", "amountInr"]);
    const used = now.rules.flatMap((r) => r.versions.flatMap((v) => v.when)), extra = [...new Set(used.map((c) => c.fact))].filter((x) => !asked.has(x) && !(x in place.facts) && x !== "level" && x !== "persona");
    const more = Object.fromEntries(extra.map((x) => [x, S.person.more?.[x] ?? null]));
    const o = engine.overview({ subject: { attributes: { ...place.facts, persona: "employee", level: S.person.level, ...more } }, asOf: day });
    const fresh = new Set(last?.topics ?? []), policies = [...o.policies].sort((a, b) => fresh.has(b.q) - fresh.has(a.q));
    const label = (x) => f.facts[x]?.label ?? x;
    const pick = (id, list, on) => `<select id="${id}">${list.map(([v, l]) => `<option value="${esc(v)}" ${v === on ? "selected" : ""}>${esc(l)}</option>`).join("")}</select>`;
    const ours = new Set(now.additions.topics.map((t) => t.id)), withUnit = (q, l, p) => (l.about && l.parts.length === 1 && !ours.has(q) && typeof p.value === "number" ? `${p.words} ${p.label.toLowerCase()}` : p.words);
    const row = (q, l) => (l.needs.length ? `<div><span>${esc(l.about ?? "")}</span><b>Can’t say yet: ${esc(l.needs.map((n) => label(n).toLowerCase()).join(", "))} isn’t known</b></div>`
      : l.parts.map((p) => `<div><span>${esc(l.parts.length > 1 || !l.about ? p.label : l.about)}</span><b>${esc(withUnit(q, l, p))}</b></div>`).join(""));
    if (!policies.some((p) => p.q === S.ask)) S.ask = policies[0]?.q ?? null;
    const chosen = policies.find((p) => p.q === S.ask);
    return `<div class="top"><div><h2>What the apps now say</h2><p class="sum">Choose anyone. The same rule book answers every app.</p></div></div>
      <div class="who3"><label class="f">Works in${pick("place", C.places.map((p) => [p.id, p.name]), place.id)}</label><label class="f">Level${pick("level", Object.entries(levels), S.person.level)}</label><label class="f">On<input type="date" id="day" value="${day}"></label>
        ${extra.map((x) => `<label class="f">${esc(label(x))}${f.facts[x]?.kind === "number" ? `<input type="number" min="0" id="m-${esc(x)}" data-more="${esc(x)}" value="${esc(more[x] ?? "")}">` : `<select id="m-${esc(x)}" data-more="${esc(x)}"><option value="">Not known</option>${[...new Set(used.filter((c) => c.fact === x).flatMap((c) => c.values ?? []))].map((v) => `<option ${v === more[x] ? "selected" : ""}>${esc(v)}</option>`).join("")}</select>`}</label>`).join("")}</div>
      <div class="apps"><section class="phone" aria-label="One App, preview"><div class="bar2"><b>My policies</b><span>One App, preview</span></div><div class="list" tabindex="0">${policies.map((p) => `<div class="pol"><h3>${fresh.has(p.q) ? '<i class="pip" title="New"></i>' : ""}${esc(p.title)}</h3>${p.lines.map((l) => `<div class="l">${row(p.q, l)}</div>`).join("")}</div>`).join("")}</div></section>
      <section class="say"><h3>Ask HR, preview</h3><div class="chat">${chosen ? `<select id="ask" aria-label="Question to Ask HR">${policies.map((p) => `<option value="${esc(p.q)}" ${p === chosen ? "selected" : ""}>What does the policy say about ${esc(p.title.charAt(0).toLowerCase() + p.title.slice(1))}?</option>`).join("")}</select>
        <div class="a">${chosen.lines.map((l) => (l.needs.length ? `<p>I can’t say yet, because your ${esc(l.needs.map((n) => label(n).toLowerCase()).join(" and "))} isn’t known.</p>` : `<p><b>${esc(l.about ? `${l.about}: ` : "")}${esc(l.parts.map((p) => (l.parts.length > 1 ? `${p.label} ${p.words}` : withUnit(chosen.q, l, p))).join(", "))}</b>${esc(l.reason)}</p>`)).join("")}<small>${esc([...new Set(chosen.lines.map((l) => (l.source ? `${l.source.document}${l.source.clause ? `, clause ${l.source.clause}` : ""}` : l.rule ? "Sample rule from the prototype" : "")).filter(Boolean))].join(" · "))}</small></div>` : ""}</div>
        <h3>No app was changed to show this</h3><p>Each app is connected once and asks one thing: what applies to this person on this day? Whatever is in the rule book comes back in words, including kinds of policy it has never seen.</p>
        <p>What still needs a developer: connecting each app that first time, and any new action, such as blocking a claim that is over the limit.</p>
        ${last ? `<div class="row"><button class="quiet" id="copy" data-do="copy">${icon("content_copy")}Copy the rules for the policy service</button></div>` : `<div class="row"><button class="main" id="to-upload" data-do="step" data-step="upload">Upload a policy</button></div>`}</section></div>`;
  }

  // ---- Drawing ----
  function draw() {
    const at = document.activeElement?.id, y = $("#doc")?.scrollTop ?? 0, list = $(".phone .list")?.scrollTop ?? 0, opened = [...document.querySelectorAll("details[open]")].map((d) => d.id);
    if (step === "check" && !S.draft) step = "upload";
    if (step === "check") work();
    $("#steps").innerHTML = [["upload", "Upload"], ["check", "Check"], ["apps", "In the apps"]].map(([id, n]) => `<button id="s-${id}" data-do="step" data-step="${id}" ${id === step ? 'aria-current="step"' : ""} ${(id === "check" && !S.draft) || busy ? "disabled" : ""}>${n}</button>`).join("");
    $("#main").innerHTML = step === "upload" ? uploadView() : step === "check" ? checkView() : appsView();
    for (const img of document.querySelectorAll("[data-picture]")) img.src = URL.createObjectURL(pictures[img.dataset.picture]);
    for (const id of opened) document.getElementById(id)?.setAttribute("open", "");
    if ($("#doc")) $("#doc").scrollTop = y;
    if ($(".phone .list")) $(".phone .list").scrollTop = list;
    if (at) document.getElementById(at)?.focus({ preventScroll: true });
  }
  /** Brings a line's sentence into view in the document, without moving the page. */
  function showSentence() { const m = $(".doc mark.on"), doc = $("#doc"); if (m && doc) doc.scrollTop += m.getBoundingClientRect().top - doc.getBoundingClientRect().top - doc.clientHeight / 3; }
  const go = (to) => { step = to; sure = false; draw(); scrollTo(0, 0); $("#main").focus({ preventScroll: true }); };

  const DO = {
    choose: () => $("#file").click(),
    stop: () => busy?.stop.abort(),
    sample: () => { failed = ""; pictures = []; start(C.sample.name, C.sample.text, [0], P.takeReading(C.sample.reading)); draw(); $("#main").focus({ preventScroll: true }); },
    step: (b) => go(b.dataset.step),
    open: (b) => { const i = Number(b.dataset.i); open = open === i ? null : i; draw(); showSentence(); },
    remove: (b) => { S.draft.reading.rules.splice(result.cards[b.dataset.i].from, 1); open = null; keep(); draw(); say("Line removed"); },
    discard: () => { S.draft = null; keep(); go("upload"); },
    back: () => { if (!sure) { sure = true; draw(); return; } const x = S.shelf.pop(); sure = false; keep(); draw(); say(`${x.title} taken back`); },
    add: () => {
      const d = S.draft, now = live(), ids = new Set(result.rules.map((r) => r.id));
      const change = { title: d.title.slice(0, 120), why: `Read from ${d.name}, and checked line by line.`, rules: result.rules, additions: result.additions };
      S.shelf.push({ title: d.title, from: d.from, count: result.rules.length, topics: [...new Set(result.cards.filter((c) => c.state !== "same").map((c) => c.topic))], change, live: { rules: [...now.rules.filter((r) => !ids.has(r.id)), ...result.rules], additions: P.mergeAdditions(now.additions, result.additions) } });
      S.draft = null; S.day = null; S.ask = null; keep(); go("apps");
    },
    copy: async () => { try { await navigator.clipboard.writeText(JSON.stringify(S.shelf.at(-1).change, null, 2)); say("Copied"); } catch { say("Copying isn’t allowed here"); } },
  };
  addEventListener("click", (e) => {
    const mark = e.target.closest("mark[data-cards]");
    if (mark) { const ids = mark.dataset.cards.split(" ").map(Number), y = $("#doc").scrollTop; open = ids[(ids.indexOf(open) + 1) % ids.length]; draw(); $("#doc").scrollTop = y; document.getElementById(nameOf(open))?.scrollIntoView({ block: "center" }); return; }
    const b = e.target.closest("[data-do]"); if (b && !b.disabled) DO[b.dataset.do](b);
  });
  addEventListener("change", (e) => {
    const t = e.target, d = S.draft;
    if (t.id === "file") { const f = t.files[0]; t.value = ""; take(f); return; }
    if (t.dataset.ok) { const k = keyOf(result.cards[t.dataset.ok]); d.ok = t.checked ? [...d.ok, k] : d.ok.filter((x) => x !== k); }
    else if (t.dataset.end) d.end = t.checked ? [...d.end, t.dataset.end] : d.end.filter((x) => x !== t.dataset.end);
    else if (t.dataset.field) {
      const c = result.cards[t.dataset.card], type = t.dataset.type, raw = t.value.trim();
      const value = raw === "" ? null : type === "number" || type === "money" ? Number(raw) : type === "yesNo" ? raw === "true" : type === "steps" ? raw.split(",").map((x) => x.trim()).filter(Boolean) : raw;
      if (c.from === null) { if (value === null) return; d.reading.rules.push({ topic: c.topic, who: [], about: {}, kind: "is", values: { [t.dataset.field]: value }, reason: "Set by HR, because the document doesn't say it for everyone.", quote: "" }); }
      else { const r = d.reading.rules[c.from]; if (value === null) delete r.values[t.dataset.field]; else r.values[t.dataset.field] = value; }
      if (c.from === null) open = null;
    }
    else if (t.id === "from") { if (!t.value) return; d.from = t.value; }
    else if (t.id === "order") S.order = t.value;
    else if (t.id === "place") S.person.place = t.value;
    else if (t.id === "level") S.person.level = t.value;
    else if (t.id === "day") { if (!t.value) return; S.day = t.value; }
    else if (t.id === "ask") S.ask = t.value;
    else if (t.dataset.more) S.person.more = { ...S.person.more, [t.dataset.more]: t.value === "" ? null : t.type === "number" ? Number(t.value) : t.value };
    else return;
    keep(); draw();
  });
  // Files can be dropped anywhere on the upload step.
  for (const type of ["dragover", "dragleave", "drop"]) addEventListener(type, (e) => {
    if (![...(e.dataTransfer?.types ?? [])].includes("Files")) return;
    e.preventDefault();
    $("#drop")?.classList.toggle("over", type === "dragover");
    if (type === "drop" && step === "upload") take(e.dataTransfer.files[0]);
  });
  draw();
}
