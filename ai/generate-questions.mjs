#!/usr/bin/env node
// OFFLINE helper to draft MORE hard questions with Groq. Nothing here runs on the website.
//
//   GROQ_API_KEY=gsk_... node ai/generate-questions.mjs [--per 2] [--objective 4.8] [--delay 25]
//
// For each objective it asks Groq (openai/gpt-oss-120b) to write questions grounded in your lesson text,
// then asks a second call to answer them without seeing the key and drops any disagreement.
// Results go to ai/candidates.json. REVIEW them, copy the good ones into ai/hard-questions.json,
// then run `node ai/apply-hard-questions.mjs`. Because you run it once, rate limits do not matter:
// it paces itself and waits when Groq says "slow down".

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { makeQuestions, GroqError } from "./worker/src/exam.js";
import { objectives } from "./worker/src/retrieve.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (n, d) => { const i = process.argv.indexOf("--" + n); return i > 0 ? process.argv[i + 1] : d; };
const per = +arg("per", 2), only = arg("objective", null), delay = +arg("delay", 25) * 1000;
if (!process.env.GROQ_API_KEY) { console.error("Set GROQ_API_KEY first (it is only used on your machine)."); process.exit(1); }

const read = (f, d) => { try { return JSON.parse(fs.readFileSync(path.join(here, f), "utf8")); } catch { return d; } };
const have = new Set([...read("hard-questions.json", []), ...read("candidates.json", [])].map((q) => q.q));
const out = read("candidates.json", []);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const env = { GROQ_API_KEY: process.env.GROQ_API_KEY };

const todo = objectives.filter((o) => !only || o.id === only);
for (const o of todo) {
  let tries = 0;
  for (;;) {
    try {
      const { questions } = await makeQuestions(env, { items: Array.from({ length: per }, () => ({ o: o.id })), difficulty: "hard" });
      let added = 0;
      for (const q of questions) {
        if (have.has(q.q)) continue;
        have.add(q.q); added++;
        out.push({ o: q.o, q: q.q, opts: q.opts, c: q.c, x: q.x.replace(/^[A-D]\.\s*/, ""), src: q.src });
      }
      fs.writeFileSync(path.join(here, "candidates.json"), JSON.stringify(out, null, 1));
      console.log(`${o.id} ${o.title}: +${added}`);
      break;
    } catch (e) {
      if (e instanceof GroqError && e.status === 429 && ++tries <= 4) {
        const wait = Math.max(e.retryAfter || 0, 30) * 1000;
        console.log(`  rate limited, waiting ${wait / 1000}s…`);
        await sleep(wait);
      } else { console.error(`${o.id}: ${e.message}`); break; }
    }
  }
  await sleep(delay);
}
console.log(`Done. ${out.length} candidates in ai/candidates.json. Review them before use.`);
