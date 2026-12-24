// Shared by the knowledge builder (build time) and the Worker (request time),
// so queries are tokenised exactly like the indexed text.

const STOP = new Set(
  ("a an the and or but if of to in on at by for with from as is are was were be been being it its this that these those " +
    "what which who whom whose how why when where do does did done can could should would will may might must shall " +
    "i you he she we they me my your our their them his her not no yes so than then also into about over under between " +
    "there here more most some any each other such only own same too very just up down out off again further once all both " +
    "explain tell please give mean means meaning difference vs versus define describe " +
    "one two short shorter long brief briefly quick quickly simple simply detail detailed paragraph paragraphs sentence sentences " +
    "word words term terms using use like really thing things way example examples summary summarise summarize " +
    "help understand know learn study about lot more less better again table list point points")
    .split(" ")
);

export function stem(w) {
  if (w.length > 5 && w.endsWith("ies")) return w.slice(0, -3) + "y";
  if (w.length > 6 && w.endsWith("ing")) return w.slice(0, -3);
  if (w.length > 5 && w.endsWith("ed")) return w.slice(0, -2);
  if (w.length > 5 && w.endsWith("es")) return w.slice(0, -2);
  if (w.length > 3 && w.endsWith("s") && !w.endsWith("ss")) return w.slice(0, -1);
  return w;
}

export function tokenize(s) {
  const out = [];
  for (const m of String(s).toLowerCase().matchAll(/[a-z0-9]+/g)) {
    const w = m[0];
    if (STOP.has(w) || w.length < 2) continue;
    out.push(stem(w));
  }
  return out;
}
