#!/usr/bin/env node
// Builds the Worker's knowledge base straight from ../index.html.
//
//   node ai/build-knowledge.mjs
//
// Reads the lesson text, glossary cards and sample questions that live inside index.html,
// splits them into passages, builds a BM25 inverted index and writes
// ai/worker/src/knowledge.js. Re-run it whenever you change lesson content.
//
// No dependencies: Node 18+ only.

import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { tokenize } from "./worker/src/text.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const htmlPath = path.join(here, "..", "index.html");
const outPath = path.join(here, "worker", "src", "knowledge.js");

const html = fs.readFileSync(htmlPath, "utf8");
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
// The content script is the one that defines OBJECTIVES, LESSONS, CARD_SRC and QUESTIONS.
const dataScript = scripts.find((s) => s.includes("const OBJECTIVES") && s.includes("const QUESTIONS"));
if (!dataScript) throw new Error("Could not find the content <script> block in index.html");

const data = vm.runInNewContext(
  dataScript + "\n;({DOMAINS,OBJECTIVES,LESSONS,CARD_SRC,CARD_EXTRA,QUESTIONS})",
  {},
  { timeout: 10000 }
);

/* ---------- mini-markup -> readable plain text ---------- */
function clean(s) {
  return s
    .split("\n")
    .map((l) => {
      if (/^\|.*\|\s*$/.test(l)) return l.replace(/^\||\|\s*$/g, "").split("|").map((c) => c.trim()).join(" — ");
      if (l.startsWith("! ")) return "Exam trap: " + l.slice(2);
      if (l.startsWith("> ")) return "Memory trick: " + l.slice(2);
      if (l.startsWith("- ")) return "• " + l.slice(2);
      return l;
    })
    .join("\n")
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/\*(.+?)\*/g, "$1")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

const MAX = 1400; // characters per passage
const objTitle = Object.fromEntries(data.OBJECTIVES.map((o) => [o.id, o.title]));
const chunks = [];

function addChunk(type, o, title, text) {
  text = text.trim();
  if (text.length < 40) return;
  const id = `${type}${o}-${chunks.filter((c) => c.o === o && c.type === type).length}`;
  chunks.push({ id, type, o, t: title, x: text });
}

/* Lessons: split on "## heading", then pack paragraphs up to MAX characters. */
for (const o of Object.keys(data.LESSONS)) {
  const sections = data.LESSONS[o].split(/^## /m);
  sections.forEach((sec, i) => {
    let head = "Overview", body = sec;
    if (i > 0) {
      const nl = sec.indexOf("\n");
      head = sec.slice(0, nl).trim();
      body = sec.slice(nl + 1);
    }
    const text = clean(body);
    const title = `${o} ${objTitle[o]} › ${head}`;
    if (text.length <= MAX) return addChunk("L", o, title, text);
    let buf = "";
    for (const para of text.split(/\n(?=• |\n)/)) {
      if (buf && (buf + "\n" + para).length > MAX) { addChunk("L", o, title, buf); buf = ""; }
      buf += (buf ? "\n" : "") + para;
    }
    addChunk("L", o, title, buf);
  });
}

/* Glossary cards: "Term | definition" lines, grouped ~8 per passage. */
for (const o of Object.keys(data.CARD_SRC)) {
  const seen = new Set();
  const lines = (data.CARD_SRC[o] + "\n" + ((data.CARD_EXTRA && data.CARD_EXTRA[o]) || ""))
    .split("\n").map((l) => l.trim()).filter((l) => l.includes(" | "))
    .filter((l) => (seen.has(l) ? false : seen.add(l)))
    .map((l) => l.replace(" | ", ": "));
  for (let i = 0; i < lines.length; i += 8)
    addChunk("G", o, `${o} ${objTitle[o]} › Glossary`, lines.slice(i, i + 8).join("\n"));
}

/* Practice questions + explanations: they cover facts the lessons only touch on (RAID levels,
   Kerberos, ports...). Each passage holds ~6 questions from one objective, answer and why. */
{
  const L = "ABCDEF";
  const byObj = {};
  for (const q of data.QUESTIONS) {
    if (!q.opts || !q.c || !q.x || q.pbq) continue;
    const ans = q.c.map((k) => q.opts[k]).join(" and ");
    const why = String(q.x).replace(/^[A-F](?:,? and [A-F])?[.:]?\s*/, "").trim();
    (byObj[q.o] = byObj[q.o] || []).push(`Q: ${q.q}\nAnswer: ${ans}. ${why}`);
  }
  for (const o of Object.keys(byObj)) {
    const items = byObj[o];
    for (let i = 0; i < items.length; i += 6)
      addChunk("Q", o, `${o} ${objTitle[o]} › Practice questions`, items.slice(i, i + 6).join("\n\n"));
  }
}

/* ---------- BM25 inverted index ---------- */
const inv = {}; // term -> [[chunkIndex, termFrequency], ...]
const dl = [];
chunks.forEach((c, i) => {
  const toks = [...tokenize(c.t), ...tokenize(c.t), ...tokenize(c.x)]; // title counts double
  dl.push(toks.length);
  const tf = {};
  for (const t of toks) tf[t] = (tf[t] || 0) + 1;
  for (const t in tf) (inv[t] = inv[t] || []).push([i, tf[t]]);
});
const avgdl = dl.reduce((a, b) => a + b, 0) / dl.length;

/* ---------- style examples for the exam generator ---------- */
const examples = data.QUESTIONS.filter((q) => !q.pbq && q.opts && q.opts.length === 4 && q.c.length === 1 && q.q.length > 110)
  .map((q) => ({ o: q.o, q: q.q, opts: q.opts, c: q.c[0] }));

const kb = {
  built: new Date().toISOString(),
  domains: data.DOMAINS.map((d) => ({ id: d.id, name: d.name, weight: d.weight })),
  objectives: data.OBJECTIVES.map((o) => ({ id: o.id, title: o.title })),
  chunks,
  index: { inv, dl, avgdl: +avgdl.toFixed(2) },
  examples,
};

fs.writeFileSync(outPath, "// AUTO-GENERATED by ai/build-knowledge.mjs. Do not edit.\nexport default " + JSON.stringify(kb) + ";\n");
const kb2 = (fs.statSync(outPath).size / 1024).toFixed(0);
console.log(`${chunks.length} passages (${chunks.filter((c) => c.type === "L").length} lesson, ${chunks.filter((c) => c.type === "G").length} glossary, ${chunks.filter((c) => c.type === "Q").length} practice-question), ${Object.keys(inv).length} terms, ${examples.length} style examples -> ${path.relative(process.cwd(), outPath)} (${kb2} KB)`);
