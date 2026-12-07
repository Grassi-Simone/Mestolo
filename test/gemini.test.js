const test = require("node:test");
const assert = require("node:assert/strict");
const G = require("../src/runtime/gemini.js");

const recipe = { title: "Pasta al pomodoro", ingredients: [], steps: [] };
const okBody = { candidates: [{ content: { parts: [{ text: JSON.stringify(recipe) }] }, finishReason: "STOP" }] };
const settings = (key) => ({ get: () => ({ key: key, model: "gemini-flash-lite-latest" }) });

function fakeFetch(statuses, calls) {
  return async (url, init) => {
    calls.push({ url: url, init: init });
    const status = statuses.shift();
    return { ok: status === 200, status: status, json: async () => (status === 200 ? okBody : { error: { code: status } }) };
  };
}

test("buildRequest puts the images before the prompt and asks for JSON", () => {
  const b = G.buildRequest("Trascrivi", [{ mime: "image/jpeg", base64: "AAA" }, { mime: "image/png", base64: "BBB" }]);
  assert.equal(b.contents[0].parts.length, 3);
  assert.deepEqual(b.contents[0].parts[0], { inline_data: { mime_type: "image/jpeg", data: "AAA" } });
  assert.equal(b.contents[0].parts[2].text, "Trascrivi");
  assert.equal(b.generationConfig.responseMimeType, "application/json");
});

test("parseResponse returns the object Gemini wrote", () => {
  assert.deepEqual(G.parseResponse(okBody), recipe);
});

test("parseResponse refuses blocked answers and text that is not JSON", () => {
  assert.throws(() => G.parseResponse({ promptFeedback: { blockReason: "SAFETY" } }), { code: "refused" });
  assert.throws(() => G.parseResponse({ candidates: [{ finishReason: "SAFETY", content: { parts: [] } }] }), { code: "refused" });
  assert.throws(() => G.parseResponse({ candidates: [{ content: { parts: [{ text: "non è json" }] } }] }), { code: "invalid_json" });
});

test("errorFor maps Gemini's answers to the app's codes", () => {
  assert.equal(G.errorFor(400, { error: { details: [{ reason: "API_KEY_INVALID" }] } }).code, "bad_key");
  assert.equal(G.errorFor(403, {}).code, "bad_key");
  assert.deepEqual(G.errorFor(429, null), { code: "rate_limited", reason: "usage_limit" });
  assert.deepEqual(G.errorFor(429, { error: { details: [{ violations: [{ quotaId: "GenerateRequestsPerMinutePerProjectPerModel-FreeTier" }] }] } }), { code: "rate_limited" });
  assert.equal(G.errorFor(503, {}).code, "busy");
  assert.equal(G.errorFor(404, {}).code, "failed");
});

test("json retries 503 twice, waiting 3 and 8 seconds, then returns the recipe", async () => {
  const calls = [];
  const waits = [];
  const s = G.create(settings("K"), { fetch: fakeFetch([503, 503, 200], calls), sleep: async (ms) => waits.push(ms) });
  assert.deepEqual(await s.json("Trascrivi", {}), recipe);
  assert.deepEqual(waits, [3000, 8000]);
  assert.equal(calls.length, 3);
  assert.equal(calls[0].init.headers["x-goog-api-key"], "K");
  assert.match(calls[0].url, /\/models\/gemini-flash-lite-latest:generateContent$/);
});

test("json gives up after the third wait with the quota error", async () => {
  const waits = [];
  const s = G.create(settings("K"), { fetch: fakeFetch([429, 429, 429, 429], []), sleep: async (ms) => waits.push(ms) });
  await assert.rejects(s.json("Trascrivi", {}), { code: "rate_limited", reason: "usage_limit" });
  assert.deepEqual(waits, [3000, 8000, 15000]);
});

test("json without a key fails with no_key and sends nothing", async () => {
  const calls = [];
  const s = G.create(settings(""), { fetch: fakeFetch([200], calls) });
  await assert.rejects(s.json("Trascrivi", {}), { code: "no_key" });
  assert.equal(calls.length, 0);
});

test("an aborted signal stops the transcription with cancelled", async () => {
  const ctl = new AbortController();
  ctl.abort();
  const s = G.create(settings("K"), { fetch: fakeFetch([200], []) });
  await assert.rejects(s.json("Trascrivi", { signal: ctl.signal }), { code: "cancelled" });
});

test("limits allow ten images of the formats Gemini reads", async () => {
  const s = G.create(settings("K"), { fetch: fakeFetch([], []) });
  const l = await s.limits();
  assert.equal(l.images.maxCount, 10);
  assert.deepEqual(l.images.mediaTypes, ["image/jpeg", "image/png", "image/webp"]);
});

test("json keeps retrying an overloaded Gemini for about two minutes, reporting each retry", async () => {
  const waits = [];
  const retries = [];
  const s = G.create(settings("K"), { fetch: fakeFetch([503, 503, 500, 503, 503, 503, 200], []), sleep: async (ms) => waits.push(ms) });
  assert.deepEqual(await s.json("Trascrivi", { onRetry: (r) => retries.push([r.attempt, r.of, r.status]) }), recipe);
  assert.deepEqual(waits, [3000, 8000, 15000, 20000, 25000, 30000]);
  assert.deepEqual(retries, [[1, 7, 503], [2, 7, 503], [3, 7, 500], [4, 7, 503], [5, 7, 503], [6, 7, 503]]);
});

test("a Gemini still overloaded after the last retry fails with busy, naming the status and the model", async () => {
  const s = G.create(settings("K"), { fetch: fakeFetch([503, 503, 503, 503, 503, 503, 503], []), sleep: async () => {} });
  await assert.rejects(s.json("Trascrivi", {}), { code: "busy", status: 503, model: "gemini-flash-lite-latest", attempts: 7 });
});

test("the key test does not wait two minutes: it gives up on an overloaded Gemini after the short retries", async () => {
  const waits = [];
  const s = G.create(settings("K"), { fetch: fakeFetch([503, 503, 503, 503], []), sleep: async (ms) => waits.push(ms) });
  await assert.rejects(s.ping(), { code: "busy" });
  assert.deepEqual(waits, [3000, 8000, 15000]);
});
