const test = require("node:test");
const assert = require("node:assert/strict");
const G = require("../src/runtime/gemini.js");

const recipe = { mestolo: 1, title: "Pasta al pomodoro", ingredients: [], steps: [] };
const okBody = { candidates: [{ content: { parts: [{ text: JSON.stringify(recipe) }] }, finishReason: "STOP" }] };
const DAILY = { error: { code: 429, details: [{ violations: [{ quotaId: "GenerateRequestsPerDayPerProjectPerModel-FreeTier" }] }] } };
const MINUTE = { error: { code: 429, details: [{ violations: [{ quotaId: "GenerateRequestsPerMinutePerProjectPerModel-FreeTier" }] }] } };
const video = (n) => new Blob([new Uint8Array(n)], { type: "video/mp4" });

function settingsStore(key, youtube) {
  const v = { key: key, youtube: youtube || "", model: "gemini-3.8-flash", lite: "gemini-3.5-flash-lite", ponte: "" };
  return { get: () => Object.assign({}, v), set: (x) => Object.assign(v, x) };
}

// Each answer: {status = 200, body = Gemini's recipe (or an error body), headers = {}}; {throw} rejects like a refused request.
function fake(answers, calls) {
  return async (url, init) => {
    calls.push({ url: url, init: init || {} });
    const a = answers.shift();
    if (!a) throw new Error("unexpected request " + url);
    if (a.throw) throw a.throw;
    const status = a.status || 200;
    const body = a.body !== undefined ? a.body : status === 200 ? okBody : { error: { code: status } };
    const headers = a.headers || {};
    return { ok: status >= 200 && status < 300, status: status, headers: { get: (k) => headers[k.toLowerCase()] || null }, json: async () => body };
  };
}
const make = (answers, calls, more) => G.create(settingsStore("K", "Y"), Object.assign({ fetch: fake(answers, calls), sleep: async () => {} }, more));
const sent = (call) => JSON.parse(call.init.body).contents[0].parts;

test("buildRequest puts the images before the prompt and asks for JSON", () => {
  const b = G.buildRequest("Trascrivi", [{ mime: "image/jpeg", base64: "AAA" }, { mime: "image/png", base64: "BBB" }]);
  assert.equal(b.contents[0].parts.length, 3);
  assert.deepEqual(b.contents[0].parts[0], { inline_data: { mime_type: "image/jpeg", data: "AAA" } });
  assert.equal(b.contents[0].parts[2].text, "Trascrivi");
  assert.equal(b.generationConfig.responseMimeType, "application/json");
});

test("YouTube goes as a file part before the prompt", () => {
  assert.deepEqual(G.buildRequest("P", [{ uri: "https://www.youtube.com/watch?v=AbC123xyz_0" }]).contents[0].parts, [
    { file_data: { file_uri: "https://www.youtube.com/watch?v=AbC123xyz_0" } },
    { text: "P" },
  ]);
});

test("json sends a YouTube video by its address", async () => {
  const calls = [];
  assert.deepEqual(await make([{}], calls).json("P", { youtube: "AbC123xyz_0" }), recipe);
  assert.deepEqual(sent(calls[0])[0], { file_data: { file_uri: "https://www.youtube.com/watch?v=AbC123xyz_0" } });
});

test("a small video travels inside the request", async () => {
  const calls = [];
  await make([{}], calls).json("P", { video: video(10) });
  const part = sent(calls[0])[0];
  assert.equal(part.inline_data.mime_type, "video/mp4");
  assert.equal(Buffer.from(part.inline_data.data, "base64").length, 10);
  assert.equal(calls.length, 1);
});

test("a big video is uploaded with the File API and waited for", async () => {
  const calls = [];
  const waits = [];
  const s = make(
    [
      { headers: { "x-goog-upload-url": "https://upload.example/u1" } },
      { body: { file: { name: "files/v1", uri: "U", mimeType: "video/mp4", state: "PROCESSING" } } },
      { body: { name: "files/v1", uri: "U", mimeType: "video/mp4", state: "ACTIVE" } },
      {},
    ],
    calls,
    { inlineBytes: 5, sleep: async (ms) => waits.push(ms) }
  );
  assert.deepEqual(await s.json("P", { video: video(10) }), recipe);
  assert.equal(calls[0].url, "https://generativelanguage.googleapis.com/upload/v1beta/files");
  assert.equal(calls[0].init.headers["x-goog-api-key"], "K");
  assert.equal(calls[0].init.headers["X-Goog-Upload-Protocol"], "resumable");
  assert.equal(calls[0].init.headers["X-Goog-Upload-Header-Content-Length"], "10");
  assert.equal(calls[1].url, "https://upload.example/u1");
  assert.match(calls[1].init.headers["X-Goog-Upload-Command"], /finalize/);
  assert.equal(calls[2].url, "https://generativelanguage.googleapis.com/v1beta/files/v1");
  assert.deepEqual(waits, [3000]);
  assert.equal(sent(calls[3])[0].file_data.file_uri, "U");
});

test("without the upload address the big video stops with video_too_big", async () => {
  const calls = [];
  await assert.rejects(make([{ headers: {} }], calls, { inlineBytes: 5 }).json("P", { video: video(10) }), { code: "video_too_big" });
  assert.equal(calls.length, 1);
});

test("a refused upload, or a video Google cannot process, stops with video_too_big", async () => {
  await assert.rejects(make([{ throw: new TypeError("Failed to fetch") }], [], { inlineBytes: 5 }).json("P", { video: video(10) }), { code: "video_too_big" });
  const failed = [
    { headers: { "x-goog-upload-url": "https://upload.example/u1" } },
    { body: { file: { name: "files/v1", uri: "U", mimeType: "video/mp4", state: "PROCESSING" } } },
    { body: { name: "files/v1", uri: "U", mimeType: "video/mp4", state: "FAILED" } },
  ];
  await assert.rejects(make(failed, [], { inlineBytes: 5 }).json("P", { video: video(10) }), { code: "video_too_big" });
});

test("a video still processing after 40 checks stops with video_too_big", async () => {
  const calls = [];
  const answers = [
    { headers: { "x-goog-upload-url": "https://upload.example/u1" } },
    { body: { file: { name: "files/v1", uri: "U", mimeType: "video/mp4", state: "PROCESSING" } } },
  ];
  for (let i = 0; i < 40; i++) answers.push({ body: { name: "files/v1", state: "PROCESSING" } });
  await assert.rejects(make(answers, calls, { inlineBytes: 5 }).json("P", { video: video(10) }), { code: "video_too_big" });
  assert.equal(calls.length, 42);
});

test("daily quota on the main model moves once to the lite model", async () => {
  const calls = [];
  const moved = [];
  assert.deepEqual(await make([{ status: 429, body: DAILY }, {}], calls).json("P", { onModel: (m) => moved.push(m) }), recipe);
  assert.deepEqual(moved, ["gemini-3.5-flash-lite"]);
  assert.match(calls[0].url, /\/models\/gemini-3\.8-flash:generateContent$/);
  assert.match(calls[1].url, /\/models\/gemini-3\.5-flash-lite:generateContent$/);
});

test("daily quota on both models ends with usage_limit and no loop", async () => {
  const calls = [];
  await assert.rejects(make([{ status: 429, body: DAILY }, { status: 429, body: DAILY }], calls).json("P"), { code: "rate_limited", reason: "usage_limit" });
  assert.equal(calls.length, 2);
});

test("a per-minute quota waits 3, 8 and 15 seconds, then gives up without blaming the day", async () => {
  const waits = [];
  const answers = [0, 1, 2, 3].map(() => ({ status: 429, body: MINUTE }));
  const err = await make(answers, [], { sleep: async (ms) => waits.push(ms) }).json("P").catch((e) => e);
  assert.equal(err.code, "rate_limited");
  assert.equal(err.reason, undefined);
  assert.deepEqual(waits, [3000, 8000, 15000]);
});

test("a model that no longer exists is replaced from the list once", async () => {
  const calls = [];
  const st = settingsStore("K");
  const list = {
    models: [
      { name: "models/gemini-4-flash", supportedGenerationMethods: ["generateContent", "countTokens"] },
      { name: "models/gemini-4-flash-lite", supportedGenerationMethods: ["generateContent"] },
      { name: "models/embedding-001", supportedGenerationMethods: ["embedContent"] },
    ],
  };
  const s = G.create(st, { fetch: fake([{ status: 404, body: { error: { code: 404, status: "NOT_FOUND" } } }, { body: list }, {}], calls), sleep: async () => {} });
  assert.deepEqual(await s.json("P"), recipe);
  assert.match(calls[1].url, /^https:\/\/generativelanguage\.googleapis\.com\/v1beta\/models\?/);
  assert.equal(calls[1].init.headers["x-goog-api-key"], "K");
  assert.match(calls[2].url, /\/models\/gemini-4-flash:generateContent$/);
  assert.equal(st.get().model, "gemini-4-flash");
  assert.equal(st.get().lite, "gemini-4-flash-lite");
});

test("a model missing again after the new list ends with bad_model", async () => {
  const calls = [];
  const list = { models: [{ name: "models/gemini-4-flash", supportedGenerationMethods: ["generateContent"] }] };
  await assert.rejects(make([{ status: 404 }, { body: list }, { status: 404 }], calls).json("P"), { code: "bad_model" });
  assert.equal(calls.length, 3);
});

test("models lists the names that write text, without models/", async () => {
  const list = {
    models: [
      { name: "models/gemini-3.8-flash", supportedGenerationMethods: ["generateContent"] },
      { name: "models/text-embedding-004", supportedGenerationMethods: ["embedContent"] },
    ],
  };
  assert.deepEqual(await make([{ body: list }], []).models(), ["gemini-3.8-flash"]);
});

test("pickModels prefers the newest stable flash and flash-lite", () => {
  const names = ["gemini-2.5-flash", "gemini-3.8-flash", "gemini-3.5-flash-lite", "gemini-3.1-flash-lite", "gemini-4-hydrogen", "gemini-3-flash-preview", "embedding-001"];
  assert.deepEqual(G.pickModels(names), { model: "gemini-3.8-flash", lite: "gemini-3.5-flash-lite" });
  assert.deepEqual(G.pickModels([]), { model: null, lite: null });
  assert.deepEqual(G.pickModels(["gemini-3.10-flash", "gemini-3.9-flash", "gemini-4-flash-lite-exp"]), { model: "gemini-3.10-flash", lite: null });
});

test("youtubeInfo asks with the YouTube key, and is null when YouTube refuses it", async () => {
  const calls = [];
  assert.equal(await make([{ status: 403 }], calls).youtubeInfo("AbC123xyz_0"), null);
  assert.equal(calls[0].url, "https://www.googleapis.com/youtube/v3/videos?part=snippet&id=AbC123xyz_0");
  assert.equal(calls[0].init.headers["x-goog-api-key"], "Y");
  const snippet = { title: "Torta", channelTitle: "Canale di prova", description: "Dosi: 3 uova" };
  assert.deepEqual(await make([{ body: { items: [{ snippet: snippet }] } }], []).youtubeInfo("AbC123xyz_0"), {
    title: "Torta",
    channel: "Canale di prova",
    description: "Dosi: 3 uova",
  });
  assert.equal(await make([{ body: { items: [] } }], []).youtubeInfo("AbC123xyz_0"), null);
  assert.equal(await make([{ throw: new TypeError("Failed to fetch") }], []).youtubeInfo("AbC123xyz_0"), null);
});

test("without a YouTube key there are no descriptions and no request to YouTube", async () => {
  const calls = [];
  const noKey = G.create(settingsStore("K", ""), { fetch: fake([], calls), sleep: async () => {} });
  assert.equal(await noKey.youtubeInfo("AbC123xyz_0"), null);
  assert.deepEqual(await noKey.youtubeOk(), { ok: false, google: "", missing: true });
  assert.equal(calls.length, 0, calls.map((c) => c.url).join(" "));
});

test("youtubeOk asks for one popular video with the YouTube key, and says what Google answered", async () => {
  const calls = [];
  assert.deepEqual(await make([{ body: { items: [] } }], calls).youtubeOk(), { ok: true, google: "" });
  assert.equal(calls[0].url, "https://www.googleapis.com/youtube/v3/videos?part=id&chart=mostPopular&maxResults=1");
  assert.equal(calls[0].init.headers["x-goog-api-key"], "Y");
  const blocked = { error: { code: 403, message: "Requests to this API are blocked.", status: "PERMISSION_DENIED", details: [{ reason: "API_KEY_SERVICE_BLOCKED" }] } };
  assert.deepEqual(await make([{ status: 403, body: blocked }], []).youtubeOk(), { ok: false, google: "403 PERMISSION_DENIED, API_KEY_SERVICE_BLOCKED" });
  assert.deepEqual(await make([{ throw: new TypeError("Failed to fetch") }], []).youtubeOk(), { ok: false, google: "" });
});

test("an error carries Google's code: the status and Google's own words, never its free text", async () => {
  const body = { error: { code: 401, message: "Request had invalid authentication credentials. Expected OAuth 2 access token CHIAVE-SEGRETA",
    status: "UNAUTHENTICATED", details: [{ "@type": "type.googleapis.com/google.rpc.ErrorInfo", reason: "ACCESS_TOKEN_TYPE_UNSUPPORTED",
    metadata: { service: "generativelanguage.googleapis.com" } }, { reason: "ACCESS_TOKEN_TYPE_UNSUPPORTED" }, { reason: "not a code" }] } };
  const err = await make([{ status: 401, body: body }], []).ping().catch((e) => e);
  assert.equal(err.code, "bad_key");
  assert.equal(err.google, "401 UNAUTHENTICATED, ACCESS_TOKEN_TYPE_UNSUPPORTED");
  const busy = [0, 1, 2, 3].map(() => ({ status: 503, body: { error: { code: 503, status: "UNAVAILABLE" } } }));
  assert.equal((await make(busy, []).ping().catch((e) => e)).google, "503 UNAVAILABLE");
  assert.equal((await make([{ status: 400, body: "<html>no</html>" }], []).ping().catch((e) => e)).google, "400");
  const list = await make([{ status: 404 }, { status: 403, body: { error: { status: "PERMISSION_DENIED" } } }], []).json("P").catch((e) => e);
  assert.deepEqual([list.code, list.google], ["bad_key", "403 PERMISSION_DENIED"]);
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
  assert.deepEqual(G.errorFor(429, MINUTE), { code: "rate_limited" });
  assert.equal(G.errorFor(503, {}).code, "busy");
  assert.equal(G.errorFor(404, {}).code, "bad_model");
  assert.equal(G.errorFor(400, {}).code, "failed");
});

test("json retries 503 twice, waiting 3 and 8 seconds, then returns the recipe", async () => {
  const calls = [];
  const waits = [];
  const s = make([{ status: 503 }, { status: 503 }, {}], calls, { sleep: async (ms) => waits.push(ms) });
  assert.deepEqual(await s.json("Trascrivi", {}), recipe);
  assert.deepEqual(waits, [3000, 8000]);
  assert.equal(calls.length, 3);
  assert.equal(calls[0].init.headers["x-goog-api-key"], "K");
  assert.match(calls[0].url, /\/models\/gemini-3\.8-flash:generateContent$/);
});

test("json keeps retrying an overloaded Gemini for about two minutes, reporting each retry", async () => {
  const waits = [];
  const retries = [];
  const answers = [503, 503, 500, 503, 503, 503].map((status) => ({ status: status })).concat([{}]);
  const s = make(answers, [], { sleep: async (ms) => waits.push(ms) });
  assert.deepEqual(await s.json("Trascrivi", { onRetry: (r) => retries.push([r.attempt, r.of, r.status]) }), recipe);
  assert.deepEqual(waits, [3000, 8000, 15000, 20000, 25000, 30000]);
  assert.deepEqual(retries, [[1, 7, 503], [2, 7, 503], [3, 7, 500], [4, 7, 503], [5, 7, 503], [6, 7, 503]]);
});

test("a Gemini still overloaded after the last retry fails with busy, naming the status and the model", async () => {
  const answers = [0, 1, 2, 3, 4, 5, 6].map(() => ({ status: 503 }));
  await assert.rejects(make(answers, []).json("Trascrivi", {}), { code: "busy", status: 503, model: "gemini-3.8-flash", attempts: 7 });
});

test("json without a key fails with no_key and sends nothing", async () => {
  const calls = [];
  const s = G.create(settingsStore(""), { fetch: fake([{}], calls) });
  await assert.rejects(s.json("Trascrivi", {}), { code: "no_key" });
  assert.equal(calls.length, 0);
});

test("an aborted signal stops the transcription with cancelled", async () => {
  const ctl = new AbortController();
  ctl.abort();
  await assert.rejects(make([{}], []).json("Trascrivi", { signal: ctl.signal }), { code: "cancelled" });
});

test("a request that cannot leave the phone fails with network", async () => {
  await assert.rejects(make([{ throw: new TypeError("Failed to fetch") }], []).json("P"), { code: "network" });
});

test("limits: the video inside the request up to 14 MiB, ten images", () => {
  assert.deepEqual(make([], []).limits(), { inlineBytes: 14 * 1024 * 1024, images: 10 });
});

test("ping says which model answered, and does not wait two minutes for an overloaded Gemini", async () => {
  const calls = [];
  const r = await make([{ body: { candidates: [{ content: { parts: [{ text: "ok" }] } }] } }], calls).ping();
  assert.equal(r.ok, true);
  assert.equal(r.model, "gemini-3.8-flash");
  assert.equal(typeof r.ms, "number");
  const waits = [];
  const busy = [0, 1, 2, 3].map(() => ({ status: 503 }));
  await assert.rejects(make(busy, [], { sleep: async (ms) => waits.push(ms) }).ping(), { code: "busy" });
  assert.deepEqual(waits, [3000, 8000, 15000]);
});
