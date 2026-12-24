import { chunksOf, examples, allChunks, objectiveTitle, objectives } from "./retrieve.js";

const GROQ = "https://api.groq.com/openai/v1/chat/completions";
const rnd = (n) => Math.floor(Math.random() * n);
const pick = (a) => a[rnd(a.length)];
const shuffle = (a) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };

export class GroqError extends Error {
  constructor(status, retryAfter, msg) { super(msg); this.status = status; this.retryAfter = retryAfter; }
}

export async function groqJson(env, model, messages, { temperature = 0.7, max_tokens = 6000 } = {}) {
  const r = await fetch(GROQ, {
    method: "POST",
    headers: { Authorization: "Bearer " + env.GROQ_API_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ model, messages, temperature, max_tokens, response_format: { type: "json_object" } }),
  });
  if (!r.ok) throw new GroqError(r.status, +r.headers.get("retry-after") || 0, (await r.text()).slice(0, 300));
  const j = await r.json();
  return JSON.parse(j.choices[0].message.content);
}

/** Pick the source passage(s) for one question on objective `o`. */
function pickSource(o) {
  const lessons = chunksOf(o, "L").filter((c) => c.x.length > 250);
  const primary = lessons.length ? pick(lessons) : pick(allChunks.filter((c) => c.type === "L"));
  // Distractor material: glossary terms from the same domain (real, plausible, but different concepts).
  const dom = o[0];
  const terms = allChunks
    .filter((c) => c.type === "G" && c.o[0] === dom)
    .flatMap((c) => c.x.split("\n").map((l) => l.split(":")[0].trim()))
    .filter((t) => t && t.length < 40);
  return { primary, related: shuffle(terms).slice(0, 10) };
}

const DIFFICULTY = {
  standard: "Typical exam difficulty: one clear concept applied to a short scenario.",
  hard: "HARD: a realistic multi-sentence scenario with distracting detail. Two or three options must be tempting; the candidate must pick the BEST or FIRST/MOST appropriate one by applying the passage, not by recalling a definition.",
};

function buildGenPrompt(items, difficulty) {
  const ex = [];
  for (const it of items) {
    const same = examples.filter((e) => e.o[0] === it.o[0]);
    if (same.length) ex.push(pick(same));
  }
  const styles = shuffle(ex).slice(0, 3).map((e, i) => `Example ${i + 1}: ${e.q}\n  Options: ${e.opts.map((x, k) => "ABCD"[k] + ") " + x).join(" | ")}\n  Correct: ${"ABCD"[e.c]}`).join("\n");

  const system = `You write CompTIA Security+ SY0-701 exam questions for a study site.
For EACH item below you get a PASSAGE from the course notes. Write exactly ONE multiple-choice question per item.

Rules:
- The correct answer MUST be fully supported by that item's PASSAGE. Never rely on facts that are not in the passage.
- ${DIFFICULTY[difficulty] || DIFFICULTY.hard}
- Prefer realistic scenarios (an organisation, what happened, what is needed) and "BEST / FIRST / MOST likely / MOST appropriate" wording, like the real exam.
- Exactly 4 options. Exactly one is correct. The three distractors must be real security concepts that sound plausible for the scenario (use the item's RELATED TERMS where they fit) but are clearly wrong given the passage.
- Options similar in length and style. No "all of the above" / "none of the above". The correct option must not be the longest by default.
- Do not copy the style examples; write new questions.
- explanation: 1-3 sentences saying why the correct answer is right and why the most tempting distractor is wrong. Use only passage facts.

Style examples from the existing bank (for tone and difficulty only):
${styles}

Reply with JSON only: {"questions":[{"item":<number>,"question":"...","options":["...","...","...","..."],"correct":<0-3>,"explanation":"..."}]}`;

  const user = items.map((it, i) =>
    `ITEM ${i}  (objective ${it.o} ${objectiveTitle(it.o)})\nPASSAGE:\n${it.primary.x.slice(0, 1400)}\nRELATED TERMS: ${it.related.join(", ")}`
  ).join("\n\n---\n\n");
  return [{ role: "system", content: system }, { role: "user", content: user }];
}

function valid(q) {
  if (!q || typeof q.question !== "string" || q.question.length < 40 || q.question.length > 900) return false;
  if (!Array.isArray(q.options) || q.options.length !== 4) return false;
  const opts = q.options.map((o) => (typeof o === "string" ? o.trim() : ""));
  if (opts.some((o) => !o || o.length > 300)) return false;
  if (new Set(opts.map((o) => o.toLowerCase())).size !== 4) return false;
  if (opts.some((o) => /^(all|none) of the above$/i.test(o))) return false;
  if (!Number.isInteger(q.correct) || q.correct < 0 || q.correct > 3) return false;
  if (typeof q.explanation !== "string" || q.explanation.trim().length < 15) return false;
  return true;
}

async function generate(env, items, difficulty) {
  const model = env.EXAM_MODEL || "openai/gpt-oss-120b";
  let lastErr;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const out = await groqJson(env, model, buildGenPrompt(items, difficulty), { temperature: 0.8 });
      const list = Array.isArray(out.questions) ? out.questions : [];
      const byItem = new Map();
      for (const q of list) if (valid(q) && items[q.item] && !byItem.has(q.item)) byItem.set(q.item, q);
      if (byItem.size) return byItem;
    } catch (e) {
      lastErr = e;
      if (e instanceof GroqError && e.status === 429) throw e; // do not hammer a rate limit
    }
  }
  if (lastErr) throw lastErr;
  return new Map();
}

/** Second opinion: a separate call answers each question WITHOUT seeing the key. Drop on disagreement. */
async function verify(env, items, byItem) {
  const model = env.VERIFY_MODEL || env.EXAM_MODEL || "openai/gpt-oss-120b";
  const entries = [...byItem.entries()];
  const system = `You are checking multiple-choice questions against course notes.
For each question, decide which option the PASSAGE supports as the single best answer.
If no option, or more than one option, is clearly supported, answer -1.
Reply with JSON only: {"answers":[{"item":<number>,"answer":<0-3 or -1>}]}`;
  const user = entries.map(([i, q]) =>
    `ITEM ${i}\nPASSAGE:\n${items[i].primary.x.slice(0, 1400)}\nQUESTION: ${q.question}\n${q.options.map((o, k) => "ABCD"[k] + ") " + o).join("\n")}`
  ).join("\n\n---\n\n");
  const out = await groqJson(env, model, [{ role: "system", content: system }, { role: "user", content: user }], { temperature: 0, max_tokens: 2000 });
  const ans = new Map((out.answers || []).map((a) => [a.item, a.answer]));
  return entries.filter(([i, q]) => ans.get(i) === q.correct).map(([i]) => i);
}

/**
 * Generate up to 6 questions. `req.items` = [{o:"2.3"}, ...]. Returns {questions, dropped}.
 */
export async function makeQuestions(env, req) {
  const valids = new Set(objectives.map((o) => o.id));
  const items = (Array.isArray(req.items) ? req.items : [])
    .slice(0, 6)
    .filter((it) => it && valids.has(it.o))
    .map((it) => ({ o: it.o, ...pickSource(it.o) }));
  if (!items.length) return { questions: [], dropped: 0 };

  const difficulty = req.difficulty === "standard" ? "standard" : "hard";
  const byItem = await generate(env, items, difficulty);
  if (!byItem.size) return { questions: [], dropped: items.length };

  let keep;
  try { keep = await verify(env, items, byItem); }
  catch (e) {
    if (e instanceof GroqError && e.status === 429) keep = []; // no verification possible -> do not ship unverified keys
    else throw e;
  }

  const questions = keep.map((i) => {
    const q = byItem.get(i);
    return {
      o: items[i].o,
      q: q.question.trim(),
      opts: q.options.map((x) => x.trim()),
      c: [q.correct],
      x: "ABCD"[q.correct] + ". " + q.explanation.trim(),
      src: items[i].primary.id,
    };
  });
  return { questions, dropped: items.length - questions.length };
}
