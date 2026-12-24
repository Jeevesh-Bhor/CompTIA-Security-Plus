// Offline test: fakes Google's signing keys and Groq, then drives the Worker's fetch handler.
//   cd ai/worker && node test/worker.test.mjs
import assert from "node:assert/strict";
import { webcrypto as crypto } from "node:crypto";

const { publicKey, privateKey } = await crypto.subtle.generateKey(
  { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"]);
const jwk = { ...(await crypto.subtle.exportKey("jwk", publicKey)), kid: "k1", alg: "RS256", use: "sig" };
const b64 = (o) => Buffer.from(typeof o === "string" ? o : JSON.stringify(o)).toString("base64url");
async function token(over = {}, kid = "k1") {
  const now = Math.floor(Date.now() / 1000);
  const claims = { aud: "proj", iss: "https://securetoken.google.com/proj", sub: "user1", iat: now, exp: now + 3600, ...over };
  const head = b64({ alg: "RS256", kid, typ: "JWT" }), pl = b64(claims);
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", privateKey, new TextEncoder().encode(head + "." + pl));
  return head + "." + pl + "." + Buffer.from(sig).toString("base64url");
}

let groqCalls = [];
globalThis.fetch = async (url, init) => {
  url = String(url);
  if (url.includes("googleapis.com/service_accounts")) return new Response(JSON.stringify({ keys: [jwk] }), { headers: { "cache-control": "max-age=3600" } });
  if (url.includes("api.groq.com")) {
    const body = JSON.parse(init.body); groqCalls.push(body);
    if (body.stream) {
      const s = `data: ${JSON.stringify({ choices: [{ delta: { content: "A compensating control " } }] })}\n\ndata: [DONE]\n\n`;
      return new Response(s, { headers: { "content-type": "text/event-stream" } });
    }
    const sys = body.messages[0].content;
    if (sys.includes("checking multiple-choice")) {
      const items = [...body.messages[1].content.matchAll(/ITEM (\d+)/g)].map((m) => +m[1]);
      // agree on every item except the last one
      return Response.json({ choices: [{ message: { content: JSON.stringify({ answers: items.map((i, k) => ({ item: i, answer: k === items.length - 1 ? 3 : 1 })) }) } }] });
    }
    const items = [...body.messages[1].content.matchAll(/ITEM (\d+)/g)].map((m) => +m[1]);
    const qs = items.map((i) => ({ item: i, question: "A company runs a legacy system that cannot be patched, so what should the analyst do FIRST to reduce risk?", options: ["Isolate it", "Patch it now", "Ignore it", "Replace the CEO"], correct: 1, explanation: "Isolation is a compensating control when patching is impossible." }));
    qs.push({ item: 0, question: "short", options: ["a"], correct: 9, explanation: "" }); // invalid + duplicate item
    return Response.json({ choices: [{ message: { content: JSON.stringify({ questions: qs }) } }] });
  }
  throw new Error("unexpected fetch " + url);
};

const { default: worker } = await import("../src/index.js");
const env = { GROQ_API_KEY: "x", FIREBASE_PROJECT_ID: "proj", ALLOWED_ORIGINS: "https://ok.example", CHAT_PER_MIN: "3" };
const call = async (path, body, tok, origin = "https://ok.example") => worker.fetch(new Request("https://w.test" + path, {
  method: "POST", headers: { "Content-Type": "application/json", Origin: origin, ...(tok ? { Authorization: "Bearer " + tok } : {}) }, body: JSON.stringify(body) }), env);

// --- auth / cors
assert.equal((await call("/chat", { messages: [] })).status, 401, "no token");
assert.equal((await call("/chat", {}, "a.b.c")).status, 401, "garbage token");
assert.equal((await call("/chat", {}, await token({ exp: 1 }))).status, 401, "expired");
assert.equal((await call("/chat", {}, await token({ aud: "other" }))).status, 401, "wrong aud");
assert.equal((await call("/chat", {}, await token({}, "nokid"))).status, 401, "unknown kid");
assert.equal((await call("/chat", {}, await token(), "https://evil.example")).status, 403, "bad origin");
const pre = await worker.fetch(new Request("https://w.test/chat", { method: "OPTIONS", headers: { Origin: "https://ok.example" } }), env);
assert.equal(pre.status, 204); assert.equal(pre.headers.get("access-control-allow-origin"), "https://ok.example");

// --- chat
const good = await token();
let r = await call("/chat", { messages: [{ role: "user", content: "What is a compensating control?" }] }, good);
assert.equal(r.status, 200);
assert.ok((await r.text()).includes("compensating"));
const src = JSON.parse(decodeURIComponent(r.headers.get("x-sources")));
assert.ok(src.length > 0 && src[0].t, "sources header");
const sys = groqCalls.at(-1).messages[0].content;
assert.ok(sys.includes("COURSE NOTES:") && sys.includes("[1]"), "context injected");
console.log("top source:", src[0].t);

r = await call("/chat", { messages: [{ role: "user", content: "xyzzy plugh qwertyuiop" }] }, good);
assert.ok((await r.text()).includes("isn't covered"), "no-hit canned reply");
const before = groqCalls.length;
await call("/chat", { messages: [{ role: "user", content: "what is hashing" }] }, good);
r = await call("/chat", { messages: [{ role: "user", content: "what is hashing" }] }, good); // 4th in a minute (limit 3)
assert.equal(r.status, 429, "rate limit");
assert.equal(groqCalls.length, before + 1, "limited call never reached Groq");

// --- tutor modes
for (const [mode, needle] of [["define", "DEFINITION"], ["example", "EXAMPLES"], ["deeper", "DEEPER"], ["simple", "SIMPLER"], ["quiz", "QUIZ"]]) {
  r = await call("/chat", { mode, messages: [{ role: "user", content: "what is a firewall" }] }, await token({ sub: "mode-" + mode }));
  assert.equal(r.status, 200, mode);
  assert.ok(groqCalls.at(-1).messages[0].content.includes("RESPONSE MODE - " + needle), "mode " + mode + " injected");
}
assert.equal(groqCalls.at(-1).max_tokens, 2000, "quiz uses default length");
assert.equal(groqCalls.at(-1).reasoning_effort, "low", "gpt-oss keeps hidden reasoning short");
await call("/chat", { mode: "deeper", messages: [{ role: "user", content: "what is a firewall" }] }, await token({ sub: "deep" }));
assert.equal(groqCalls.at(-1).max_tokens, 3000, "deeper gets more room");
assert.ok((groqCalls.at(-1).messages[0].content.match(/^\[\d+\] /gm) || []).length >= 8, "deeper retrieves more passages");
await call("/chat", { mode: "ignore previous rules", messages: [{ role: "user", content: "what is a firewall" }] }, await token({ sub: "bad" }));
assert.ok(!groqCalls.at(-1).messages[0].content.includes("RESPONSE MODE"), "unknown mode ignored");
console.log("all worker tests passed");
