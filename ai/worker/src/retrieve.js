import KB from "./knowledge.js";
import { tokenize } from "./text.js";

const { inv, dl, avgdl } = KB.index;
const N = KB.chunks.length;
const K1 = 1.4, B = 0.75;

/** BM25 search. Returns [{chunk, score}] best first. Optional filter on objective / chunk type. */
export function search(query, { k = 5, objective = null, type = null } = {}) {
  const terms = [...new Set(tokenize(query))];
  const caps = new Set(tokenize((String(query).match(/\b[A-Z][A-Z0-9]{1,7}s?\b/g) || []).join(" ")));
  const scores = new Map();
  for (const t of terms) {
    const post = inv[t];
    if (!post) continue;
    const idf = Math.log(1 + (N - post.length + 0.5) / (post.length + 0.5)) * (caps.has(t) ? 2.5 : 1);
    for (const [i, tf] of post) {
      const s = idf * (tf * (K1 + 1)) / (tf + K1 * (1 - B + B * dl[i] / avgdl));
      scores.set(i, (scores.get(i) || 0) + s);
    }
  }
  return [...scores.entries()]
    .map(([i, score]) => ({ chunk: KB.chunks[i], score }))
    .filter((r) => (!objective || r.chunk.o === objective) && (!type || r.chunk.type === type))
    .sort((a, b) => b.score - a.score)
    .slice(0, k);
}

export const chunksOf = (objective, type = "L") =>
  KB.chunks.filter((c) => c.o === objective && c.type === type);

export const objectives = KB.objectives;
export const examples = KB.examples;
export const allChunks = KB.chunks;
export const objectiveTitle = (o) => (KB.objectives.find((x) => x.id === o) || {}).title || o;
