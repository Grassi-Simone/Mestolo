// Transcriptions with Google's Gemini API, behind the interface the app used in Claude:
// sample.json(prompt, {images, signal, onText}) and sample.limits().
(function (root) {
  "use strict";
  const API = "https://generativelanguage.googleapis.com/v1beta/models/";
  const RETRY = [429, 500, 503];
  const WAITS = [3000, 8000, 15000];
  const BUSY_WAITS = [3000, 8000, 15000, 20000, 25000, 30000];

  // Images first and the prompt last, as Google suggests for image questions.
  function buildRequest(prompt, images) {
    const parts = (images || []).map((im) => ({ inline_data: { mime_type: im.mime, data: im.base64 } }));
    parts.push({ text: prompt });
    return { contents: [{ role: "user", parts: parts }], generationConfig: { responseMimeType: "application/json" } };
  }

  function parseResponse(json) {
    if (json && json.promptFeedback && json.promptFeedback.blockReason) throw { code: "refused" };
    const cand = json && json.candidates && json.candidates[0];
    if (!cand) throw { code: "invalid_json" };
    if (["SAFETY", "PROHIBITED_CONTENT", "BLOCKLIST", "SPII", "RECITATION"].includes(cand.finishReason)) throw { code: "refused" };
    const text = ((cand.content && cand.content.parts) || []).map((p) => p.text || "").join("");
    try {
      return JSON.parse(text);
    } catch (e) {
      throw { code: "invalid_json" };
    }
  }

  // A 429 that names a per-minute quota passes by itself; any other 429 means today's free quota is over.
  function errorFor(status, body) {
    const said = JSON.stringify(body || "");
    if (status === 401 || status === 403 || (status === 400 && /API_KEY_INVALID|API key not valid/i.test(said))) return { code: "bad_key" };
    if (status === 429) return /PerMinute/i.test(said) ? { code: "rate_limited" } : { code: "rate_limited", reason: "usage_limit" };
    if (status === 500 || status === 503) return { code: "busy" };
    return { code: "failed", status: status };
  }

  async function blobToBase64(blob) {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let s = "";
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(s);
  }

  function defaultSleep(ms, signal) {
    return new Promise((resolve, reject) => {
      const t = setTimeout(resolve, ms);
      if (signal) signal.addEventListener("abort", () => (clearTimeout(t), reject({ code: "cancelled" })), { once: true });
    });
  }

  function create(settings, opts) {
    const o = opts || {};
    const doFetch = o.fetch || ((url, init) => fetch(url, init));
    const waits = o.waits || WAITS;
    const busyWaits = o.busyWaits || BUSY_WAITS;
    const sleep = o.sleep || defaultSleep;

    // An overloaded Gemini (500, 503) often answers a later try: transcriptions keep trying for about
    // two minutes; the key test and the quota (429) keep the short waits.
    async function call(body, signal, patient, onRetry) {
      const s = settings.get();
      if (!s.key) throw { code: "no_key" };
      for (let attempt = 0; ; attempt++) {
        if (signal && signal.aborted) throw { code: "cancelled" };
        let res;
        try {
          res = await doFetch(API + encodeURIComponent(s.model) + ":generateContent", {
            method: "POST",
            headers: { "Content-Type": "application/json", "x-goog-api-key": s.key },
            body: JSON.stringify(body),
            signal: signal,
          });
        } catch (e) {
          if (signal && signal.aborted) throw { code: "cancelled" };
          throw { code: "network", message: String((e && e.message) || e) };
        }
        const data = await res.json().catch(() => null);
        if (res.ok) return data;
        const busy = res.status === 500 || res.status === 503;
        const plan = busy && patient ? busyWaits : waits;
        if (RETRY.includes(res.status) && attempt < plan.length) {
          if (onRetry) onRetry({ attempt: attempt + 1, of: plan.length + 1, status: res.status });
          await sleep(plan[attempt], signal);
          continue;
        }
        const err = Object.assign(errorFor(res.status, data), { attempts: attempt + 1 });
        if (busy) Object.assign(err, { status: res.status, model: s.model });
        throw err;
      }
    }

    const sample = {};
    sample.json = async (prompt, options) => {
      const op = options || {};
      const images = [];
      for (const b of op.images || []) images.push({ mime: b.type || "image/jpeg", base64: await blobToBase64(b) });
      const data = await call(buildRequest(prompt, images), op.signal, true, op.onRetry);
      if (op.onText) op.onText({ text: "", delta: "" });
      return parseResponse(data);
    };
    sample.limits = async () => ({
      maxPromptBytes: 262144,
      images: { maxCount: 10, maxInputBytes: 20000000, mediaTypes: ["image/jpeg", "image/png", "image/webp"] },
    });
    sample.ping = async () => {
      const t0 = Date.now();
      await call({ contents: [{ role: "user", parts: [{ text: "Rispondi solo con la parola ok." }] }] });
      return { ok: true, ms: Date.now() - t0 };
    };
    return sample;
  }

  const api = { create: create, buildRequest: buildRequest, parseResponse: parseResponse, errorFor: errorFor };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MestoloGemini = api;
})(typeof window !== "undefined" ? window : globalThis);
