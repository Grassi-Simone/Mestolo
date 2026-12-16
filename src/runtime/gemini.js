// Transcriptions with Google's Gemini API, behind the interface the app used in Claude:
// sample.json(prompt, {images, video, youtube, signal, onRetry, onModel}), ping, models, youtubeInfo,
// youtubeOk and limits. The key, the models and their fallback come from the settings on this phone.
(function (root) {
  "use strict";
  const BASE = "https://generativelanguage.googleapis.com/";
  const API = BASE + "v1beta/models/";
  const UPLOAD = BASE + "upload/v1beta/files";
  const YOUTUBE = "https://www.googleapis.com/youtube/v3/videos";
  const WAITS = [3000, 8000, 15000];
  const BUSY_WAITS = [3000, 8000, 15000, 20000, 25000, 30000];
  const INLINE_BYTES = 14 * 1024 * 1024;
  const POLL_MS = 3000;
  const POLLS = 40;

  // Media first and the prompt last, as Google suggests. A part is inline bytes or a file Google can reach
  // (a YouTube address, a video uploaded with the File API).
  function buildRequest(prompt, media) {
    const parts = (media || []).map((m) =>
      m.uri
        ? { file_data: m.mime ? { file_uri: m.uri, mime_type: m.mime } : { file_uri: m.uri } }
        : { inline_data: { mime_type: m.mime, data: m.base64 } }
    );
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
  // A 404 means the model is gone (Google retires old names).
  function errorFor(status, body) {
    const said = JSON.stringify(body || "");
    if (status === 401 || status === 403 || (status === 400 && /API_KEY_INVALID|API key not valid/i.test(said))) return { code: "bad_key" };
    if (status === 404) return { code: "bad_model" };
    if (status === 429) return /PerMinute/i.test(said) ? { code: "rate_limited" } : { code: "rate_limited", reason: "usage_limit" };
    if (status === 500 || status === 503) return { code: "busy" };
    return { code: "failed", status: status };
  }

  // What Google answered, for the person to read in Settings: the HTTP status and Google's own code words
  // (UNAUTHENTICATED, API_KEY_INVALID, …). Never the free text of the message.
  function googleCode(status, body) {
    const e = body && typeof body === "object" ? body.error : null;
    const words = [];
    if (e && typeof e.status === "string") words.push(e.status);
    for (const d of e && Array.isArray(e.details) ? e.details : []) if (d && typeof d.reason === "string") words.push(d.reason);
    const codes = Array.from(new Set(words.filter((w) => /^[A-Z][A-Z0-9_]{2,60}$/.test(w))));
    return String(status) + (codes.length ? " " + codes.join(", ") : "");
  }

  // The newest stable "gemini-<n>-flash" and "gemini-<n>-flash-lite": no previews, no experiments, no other families.
  function pickModels(names) {
    const best = (suffix) => {
      const re = new RegExp("^gemini-(\\d+(?:\\.\\d+)*)-" + suffix + "$");
      let top = null;
      let topV = null;
      for (const raw of names || []) {
        const name = String(raw).replace(/^models\//, "");
        const m = re.exec(name);
        if (!m) continue;
        const v = m[1].split(".").map(Number);
        if (!topV || newer(v, topV)) {
          top = name;
          topV = v;
        }
      }
      return top;
    };
    return { model: best("flash"), lite: best("flash-lite") };
  }
  function newer(a, b) {
    for (let i = 0; i < Math.max(a.length, b.length); i++) {
      const d = (a[i] || 0) - (b[i] || 0);
      if (d) return d > 0;
    }
    return false;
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
    const inlineBytes = o.inlineBytes || INLINE_BYTES;
    const pollMs = o.pollMs || POLL_MS;
    const sample = {};

    function keyOf() {
      const key = settings.get().key;
      if (!key) throw { code: "no_key" };
      return key;
    }

    async function send(url, init, signal) {
      if (signal && signal.aborted) throw { code: "cancelled" };
      try {
        return await doFetch(url, signal ? Object.assign({}, init, { signal: signal }) : init);
      } catch (e) {
        if (signal && signal.aborted) throw { code: "cancelled" };
        throw { code: "network", message: String((e && e.message) || e) };
      }
    }

    // One model, with its waits: a per-minute quota and an overloaded Gemini (500, 503) often pass by
    // themselves. Transcriptions keep trying an overloaded Gemini for about two minutes; the key test
    // and the per-minute quota keep the short waits. Today's quota is never retried here.
    async function call(model, body, signal, patient, onRetry) {
      const key = keyOf();
      for (let attempt = 0; ; attempt++) {
        const res = await send(
          API + encodeURIComponent(model) + ":generateContent",
          { method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": key }, body: JSON.stringify(body) },
          signal
        );
        const data = await res.json().catch(() => null);
        if (res.ok) return data;
        const err = errorFor(res.status, data);
        err.google = googleCode(res.status, data);
        const busy = err.code === "busy";
        const plan = busy && patient ? busyWaits : waits;
        if ((busy || (err.code === "rate_limited" && !err.reason)) && attempt < plan.length) {
          if (onRetry) onRetry({ attempt: attempt + 1, of: plan.length + 1, status: res.status });
          await sleep(plan[attempt], signal);
          continue;
        }
        err.attempts = attempt + 1;
        if (busy) Object.assign(err, { status: res.status, model: model });
        throw err;
      }
    }

    // The main model; once the lite model when today's quota is over; once a fresh pick from Google's
    // list when the model is gone (saved, so the next time starts right).
    async function generate(body, op, patient) {
      let s = settings.get();
      if (!s.key) throw { code: "no_key" };
      let model = s.model;
      let onLite = false;
      let repicked = false;
      for (;;) {
        try {
          return { data: await call(model, body, op.signal, patient, op.onRetry), model: model };
        } catch (e) {
          if (e && e.code === "rate_limited" && e.reason === "usage_limit" && !onLite && s.lite && s.lite !== model) {
            onLite = true;
            model = s.lite;
            if (op.onModel) op.onModel(model);
            continue;
          }
          if (e && e.code === "bad_model" && !repicked) {
            repicked = true;
            const picked = pickModels(await sample.models(op.signal));
            if (!picked.model) throw e;
            settings.set({ model: picked.model, lite: picked.lite || s.lite });
            s = settings.get();
            model = onLite ? s.lite : s.model;
            continue;
          }
          throw e;
        }
      }
    }

    // Up to inlineBytes the video travels inside the request; above, it goes through the File API and
    // the transcription waits until Google has processed it. Any step Google or the browser refuses
    // (no upload address, a blocked request, a failed processing) means the video is too big for the app.
    async function videoPart(blob, signal) {
      const type = blob.type || "video/mp4";
      if (blob.size <= inlineBytes) return { mime: type, base64: await blobToBase64(blob) };
      const key = keyOf();
      const tooBig = (e) => {
        if (e && e.code === "cancelled") throw e;
        throw { code: "video_too_big" };
      };
      const start = await send(
        UPLOAD,
        {
          method: "POST",
          headers: {
            "x-goog-api-key": key,
            "X-Goog-Upload-Protocol": "resumable",
            "X-Goog-Upload-Command": "start",
            "X-Goog-Upload-Header-Content-Length": String(blob.size),
            "X-Goog-Upload-Header-Content-Type": type,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ file: { display_name: "mestolo-video" } }),
        },
        signal
      ).catch(tooBig);
      if (!start.ok) {
        const data = await start.json().catch(() => null);
        const err = errorFor(start.status, data);
        err.google = googleCode(start.status, data);
        if (err.code === "bad_key" || err.code === "rate_limited") throw err;
        throw { code: "video_too_big", google: err.google };
      }
      const at = start.headers && start.headers.get("x-goog-upload-url");
      if (!at) throw { code: "video_too_big" };
      const up = await send(at, { method: "POST", headers: { "X-Goog-Upload-Offset": "0", "X-Goog-Upload-Command": "upload, finalize" }, body: blob }, signal).catch(tooBig);
      const info = await up.json().catch(() => null);
      let file = info && info.file;
      if (!up.ok || !file || !file.uri || !file.name) throw { code: "video_too_big" };
      for (let i = 0; file.state !== "ACTIVE"; i++) {
        if (file.state === "FAILED" || i >= POLLS) throw { code: "video_too_big" };
        await sleep(pollMs, signal);
        const res = await send(BASE + "v1beta/" + file.name, { headers: { "x-goog-api-key": key } }, signal);
        const got = await res.json().catch(() => null);
        if (res.ok && got) file = Object.assign({}, file, got);
      }
      return { mime: file.mimeType || type, uri: file.uri };
    }

    sample.json = async (prompt, options) => {
      const op = options || {};
      keyOf();
      const media = [];
      if (op.youtube) media.push({ uri: /^https?:\/\//.test(op.youtube) ? op.youtube : "https://www.youtube.com/watch?v=" + op.youtube });
      if (op.video) media.push(await videoPart(op.video, op.signal));
      for (const b of op.images || []) media.push({ mime: b.type || "image/jpeg", base64: await blobToBase64(b) });
      return parseResponse((await generate(buildRequest(prompt, media), op, true)).data);
    };

    sample.ping = async () => {
      const t0 = Date.now();
      const r = await generate({ contents: [{ role: "user", parts: [{ text: "Rispondi solo con la parola ok." }] }] }, {}, false);
      return { ok: true, ms: Date.now() - t0, model: r.model };
    };

    // The models this key can use to write text, without the "models/" prefix.
    sample.models = async (signal) => {
      const key = keyOf();
      const res = await send(BASE + "v1beta/models?pageSize=1000", { headers: { "x-goog-api-key": key } }, signal);
      const data = await res.json().catch(() => null);
      if (!res.ok) throw Object.assign(errorFor(res.status, data), { google: googleCode(res.status, data) });
      return ((data && data.models) || [])
        .filter((m) => (m.supportedGenerationMethods || []).includes("generateContent"))
        .map((m) => String(m.name).replace(/^models\//, ""));
    };

    // Title, channel and description of a YouTube video: only with the key for YouTube, a Google Cloud key
    // of its own (AI Studio's keys work only for Gemini). Without it nothing is asked.
    sample.youtubeInfo = async (id, signal) => {
      const key = settings.get().youtube;
      if (!key || !id) return null;
      try {
        const res = await doFetch(YOUTUBE + "?part=snippet&id=" + encodeURIComponent(id), { headers: { "x-goog-api-key": key }, signal: signal });
        if (res.status !== 200) return null;
        const data = await res.json();
        const sn = data && data.items && data.items[0] && data.items[0].snippet;
        return sn ? { title: sn.title || "", channel: sn.channelTitle || "", description: sn.description || "" } : null;
      } catch (e) {
        return null;
      }
    };

    // {ok, google, missing}: google is what Google answered when the YouTube Data API refuses the key for
    // YouTube ("" when nothing answered); missing means there is no key for YouTube, so nothing was asked.
    sample.youtubeOk = async () => {
      const key = settings.get().youtube;
      if (!key) return { ok: false, google: "", missing: true };
      try {
        const res = await doFetch(YOUTUBE + "?part=id&chart=mostPopular&maxResults=1", { headers: { "x-goog-api-key": key } });
        if (res.status === 200) return { ok: true, google: "" };
        return { ok: false, google: googleCode(res.status, await res.json().catch(() => null)) };
      } catch (e) {
        return { ok: false, google: "" };
      }
    };

    sample.limits = () => ({ inlineBytes: inlineBytes, images: 10 });
    return sample;
  }

  const api = { create: create, buildRequest: buildRequest, parseResponse: parseResponse, errorFor: errorFor, pickModels: pickModels };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MestoloGemini = api;
})(typeof window !== "undefined" ? window : globalThis);
