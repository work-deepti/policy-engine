// The words in an uploaded policy, read in the browser: nothing is sent
// anywhere to do it. Table rows keep their cells apart with " | ". A scan has
// no words, so its pages come back as pictures.
import { strFromU8, unzipSync } from "fflate";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import * as worker from "pdfjs-dist/legacy/build/pdf.worker.mjs";

// The page can't start a worker from another file, so PDF reading runs here.
(globalThis as Record<string, unknown>).pdfjsWorker = worker;

export type FileWords = { text: string; pictures: Blob[]; /** Where each page starts in `text`. */ pages: number[]; notes: string[] };
export class Unreadable extends Error {}
const PICTURES = 20;

const xml = (bytes: Uint8Array) => new DOMParser().parseFromString(strFromU8(bytes), "application/xml");
const all = (el: Element | Document, name: string) => [...el.getElementsByTagNameNS("*", name)];
const only = (text: string): FileWords => ({ text, pictures: [], pages: [0], notes: [] });
/** Only the parts that hold words are unpacked, and none that would unpack to something huge. */
const open = (data: Uint8Array, wanted: RegExp) => { try { return unzipSync(data, { filter: (f) => wanted.test(f.name) && f.originalSize < 60e6 }); } catch { throw new Unreadable("This file couldn't be opened. It may be damaged or have a password."); } };

function word(data: Uint8Array): FileWords {
  const body = open(data, /^word\/document\.xml$/)["word/document.xml"];
  if (!body) throw new Unreadable("This doesn't look like a Word document.");
  const para = (p: Element): string => all(p, "*").map((n) => (n.localName === "t" ? n.textContent : n.localName === "tab" ? " " : n.localName === "br" ? "\n" : "")).join("");
  const walk = (el: Element): string[] => [...el.children].flatMap((c) => {
    if (c.localName === "p") return [para(c)];
    if (c.localName === "tbl") return [...c.children].filter((r) => r.localName === "tr").map((r) => [...r.children].filter((d) => d.localName === "tc").map((d) => walk(d).join(" ").trim()).join(" | "));
    return walk(c);
  });
  return only(walk(xml(body).documentElement).join("\n").replace(/\n{3,}/g, "\n\n").trim());
}

function sheet(data: Uint8Array): FileWords {
  const parts = open(data, /^xl\/(sharedStrings\.xml|workbook\.xml|worksheets\/sheet\d+\.xml)$/);
  const shared = parts["xl/sharedStrings.xml"] ? all(xml(parts["xl/sharedStrings.xml"]), "si").map((s) => all(s, "t").map((t) => t.textContent).join("")) : [];
  const names = parts["xl/workbook.xml"] ? all(xml(parts["xl/workbook.xml"]), "sheet").map((s) => s.getAttribute("name") ?? "") : [];
  const files = Object.keys(parts).filter((n) => n.includes("/worksheets/")).sort((a, b) => Number(/\d+/.exec(a)![0]) - Number(/\d+/.exec(b)![0]));
  if (!files.length) throw new Unreadable("This doesn't look like an Excel file.");
  const out = files.map((f, i) => [names[i] ?? "", ...all(xml(parts[f]!), "row").map((r) => all(r, "c").map((c) => {
    const v = all(c, "v")[0]?.textContent ?? all(c, "t").map((t) => t.textContent).join("");
    return c.getAttribute("t") === "s" ? shared[Number(v)] ?? "" : v;
  }).join(" | "))].filter((l) => l.replace(/[ |]/g, "")).join("\n"));
  return only(out.join("\n\n").trim());
}

type Piece = { str: string; transform: number[]; width: number };
async function pdf(data: Uint8Array, onPage: (n: number, of: number) => void): Promise<FileWords> {
  let doc;
  try { doc = await pdfjs.getDocument({ data, isEvalSupported: false, disableFontFace: true, useSystemFonts: false, verbosity: 0 }).promise; }
  catch (e) { throw new Unreadable((e as Error).name === "PasswordException" ? "This PDF has a password. Save a copy without one and upload that." : "This PDF couldn't be opened. It may be damaged."); }
  const texts: string[] = [], bare: number[] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    onPage(n, doc.numPages);
    const items = (await (await doc.getPage(n)).getTextContent()).items.filter((i): i is typeof i & Piece => "str" in i && i.str !== "");
    // Pieces on one line, left to right; a wide space is a new cell.
    const lines: { y: number; size: number; bits: Piece[] }[] = [];
    for (const i of items) {
      const y = i.transform[5]!, size = Math.hypot(i.transform[2]!, i.transform[3]!) || 10;
      const line = lines.find((l) => Math.abs(l.y - y) < Math.min(l.size, size) * 0.45);
      if (line) line.bits.push(i); else lines.push({ y, size, bits: [i] });
    }
    const text = lines.sort((a, b) => b.y - a.y).map((l) => {
      let end: number | null = null, s = "";
      for (const b of l.bits.sort((p, q) => p.transform[4]! - q.transform[4]!)) {
        const x = b.transform[4]!, gap = end === null ? 0 : x - end;
        s += (gap > l.size * 1.4 ? " | " : gap > l.size * 0.15 && !s.endsWith(" ") ? " " : "") + b.str; end = x + b.width;
      }
      return s.replace(/( \| )(\s*\|\s*)+/g, "$1").trimEnd();
    }).filter((l) => l.trim()).join("\n");
    texts.push(text);
    if (text.replace(/\W/g, "").length < 25) bare.push(n);
  }
  const notes: string[] = [], pictures: Blob[] = [];
  if (bare.length > doc.numPages / 2) {
    for (const n of bare.slice(0, PICTURES)) {
      const page = await doc.getPage(n), size = page.getViewport({ scale: 1 }), view = page.getViewport({ scale: Math.min(2.5, 1600 / Math.max(size.width, size.height)) });
      const canvas = document.createElement("canvas"); canvas.width = view.width; canvas.height = view.height;
      await page.render({ canvasContext: canvas.getContext("2d")!, viewport: view }).promise;
      pictures.push(await new Promise<Blob>((ok, no) => { canvas.toBlob((b) => { if (b) ok(b); else no(new Unreadable("A page couldn't be read as a picture.")); }, "image/jpeg", 0.9); }));
    }
    if (bare.length > PICTURES) notes.push(`Only the first ${PICTURES} pages were read. Upload the rest as another file.`);
  } else if (bare.length) notes.push(`Page ${bare.join(", ")} ${bare.length > 1 ? "have" : "has"} no text to read. If ${bare.length > 1 ? "they are scans" : "it is a scan"}, upload ${bare.length > 1 ? "them" : "it"} as a picture.`);
  const pages: number[] = []; let text = "";
  for (const t of texts) { pages.push(text.length); text += `${t}\n\n`; }
  await doc.destroy();
  return { text: pictures.length ? "" : text.trim(), pictures, pages, notes };
}

/** Reads any policy file. Throws Unreadable, with words for the person, when it can't. */
export async function wordsOf(file: File, onPage: (n: number, of: number) => void = () => {}): Promise<FileWords> {
  if (file.size > 40e6) throw new Unreadable("This file is over 40 MB. Upload a smaller one, or split it.");
  const kind = file.name.toLowerCase().split(".").pop() ?? "", data = new Uint8Array(await file.arrayBuffer());
  let got: FileWords;
  if (kind === "pdf" || strFromU8(data.subarray(0, 5)) === "%PDF-") got = await pdf(data, onPage);
  else if (kind === "docx") got = word(data);
  else if (kind === "xlsx") got = sheet(data);
  else if (/^image\/(png|jpeg|webp)$/.test(file.type)) got = { text: "", pictures: [file], pages: [0], notes: [] };
  else if (kind === "html" || kind === "htm") got = only(new DOMParser().parseFromString(strFromU8(data), "text/html").body.innerText);
  else if (["txt", "md", "csv"].includes(kind)) got = only(strFromU8(data).trim());
  else throw new Unreadable(kind === "doc" || kind === "xls" ? `This is the old .${kind} format. Open it and save it as .${kind}x or PDF, then upload that.` : "This kind of file can't be read. Use PDF, Word, Excel, text or a picture.");
  if (!got.pictures.length && got.text.replace(/\W/g, "").length < 25) throw new Unreadable("There are no words in this file to read.");
  return got;
}
