// Pagina di prova della fase 0 di Mestolo su Android.
// Prova: condivisione dalle altre app, Gemini (testo, foto, video, link), timer, salvataggio.
(() => {
  "use strict";
  const L = window.MestoloLogic;
  const DB = window.MestoloProvaDB;
  const $ = (s) => document.querySelector(s);
  const API = "https://generativelanguage.googleapis.com";
  const DEFAULT_MODEL = "gemini-flash-latest";
  const INLINE_MAX = 14 * 1024 * 1024; // oltre questa misura il video passa dal caricamento file
  let reg = null;

  const esc = (s) =>
    String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const mb = (n) => (n < 1048576 ? Math.max(1, Math.round(n / 1024)) + " KB" : (n / 1048576).toFixed(1) + " MB");
  const when = (t) => new Date(t).toLocaleString("it-IT");
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const isStandalone = () => matchMedia("(display-mode: standalone)").matches;

  function banner(text) {
    const b = $("#banner");
    b.textContent = text;
    b.hidden = false;
    clearTimeout(banner.t);
    banner.t = setTimeout(() => (b.hidden = true), 4000);
  }

  // ---------- report ----------
  async function log(kind, text) {
    await DB.add("log", { at: Date.now(), kind: kind, text: text });
    await renderReport();
  }

  async function renderReport() {
    const items = (await DB.all("log")).sort((a, b) => a.at - b.at);
    const head = [
      "MESTOLO · REPORT PROVE FASE 0",
      "Data: " + when(Date.now()),
      "Browser: " + navigator.userAgent,
      "Aperta come app installata: " + (isStandalone() ? "sì" : "no"),
      "Note di Simone: " + ($("#note").value.trim() || "(nessuna)"),
      "",
    ];
    $("#report").value = head.concat(items.map((e) => "[" + when(e.at) + "] " + String(e.kind).toUpperCase() + "\n" + e.text + "\n")).join("\n");
  }

  function env() {
    const sw = navigator.serviceWorker && navigator.serviceWorker.controller ? "attivo" : reg ? "registrato" : "assente";
    $("#env").textContent = "Installata: " + (isStandalone() ? "sì" : "no, aperta nel browser") + " · Service worker: " + sw;
  }

  // ---------- Gemini ----------
  const keyVal = () => ($("#key").value || "").trim();
  const modelVal = () => ($("#model").value || "").trim() || DEFAULT_MODEL;

  function saveKey() {
    localStorage.setItem("gemini-key", keyVal());
    localStorage.setItem("gemini-model", modelVal());
  }

  // Google answers 503 when a model is overloaded and 429 when a per-minute limit is hit:
  // both usually clear within seconds, so the page retries before giving up.
  const RETRY_WAITS = [3, 8, 15];
  const HINTS = {
    UNAVAILABLE: "il modello è sovraccarico in questo momento: riprova tra qualche minuto o scegli gemini-flash-lite-latest",
    RESOURCE_EXHAUSTED: "hai superato un limite del piano gratuito: se è quello giornaliero, si azzera alle 9 del mattino",
    INVALID_ARGUMENT: "la richiesta non va bene a Google (chiave sbagliata o modello inesistente)",
    PERMISSION_DENIED: "la chiave non ha il permesso di usare questo modello",
    NOT_FOUND: "il nome del modello non esiste",
  };

  async function gemini(body, onWait) {
    const key = keyVal();
    if (!key) throw new Error("manca la chiave: incollala nella sezione 1");
    const t0 = performance.now();
    for (let attempt = 0; ; attempt++) {
      const res = await fetch(API + "/v1beta/models/" + encodeURIComponent(modelVal()) + ":generateContent", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify(body),
      });
      let data = null;
      try {
        data = await res.json();
      } catch (e) {
        data = null;
      }
      if (res.ok) return { data: data, ms: Math.round(performance.now() - t0), attempts: attempt + 1 };
      const status = data && data.error && data.error.status ? data.error.status : "HTTP " + res.status;
      const retryable = res.status === 503 || res.status === 429 || res.status === 500;
      if (retryable && attempt < RETRY_WAITS.length) {
        const wait = RETRY_WAITS[attempt];
        if (onWait) onWait("Google risponde " + status + ": riprovo tra " + wait + " secondi (tentativo " + (attempt + 2) + " di " + (RETRY_WAITS.length + 1) + ")…");
        await sleep(wait * 1000);
        continue;
      }
      const err = new Error(status + (data && data.error ? ": " + data.error.message : ""));
      err.hint = HINTS[status] || "";
      err.attempts = attempt + 1;
      throw err;
    }
  }

  const textOf = (data) =>
    ((data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts) || [])
      .map((p) => (p.thought ? "" : p.text || ""))
      .join("")
      .trim();

  function usage(data) {
    const u = data.usageMetadata || {};
    return "token in " + (u.promptTokenCount || "?") + ", out " + (u.candidatesTokenCount || "?") + (u.thoughtsTokenCount ? ", ragionamento " + u.thoughtsTokenCount : "");
  }

  async function testKey() {
    const out = $("#key-out");
    saveKey();
    out.innerHTML = '<p class="hint">Provo…</p>';
    try {
      const r = await gemini({ contents: [{ parts: [{ text: "Rispondi solo con la parola: ok" }] }] }, (m) => (out.innerHTML = '<p class="hint">' + esc(m) + "</p>"));
      const t = textOf(r.data);
      out.innerHTML = '<p class="ok">La chiave funziona.</p><p class="hint">Risposta: ' + esc(t) + " · " + r.ms + " ms · tentativi " + r.attempts + " · " + esc(usage(r.data)) + "</p>";
      await log("chiave", "ok · modello " + modelVal() + " · " + r.ms + " ms · tentativi " + r.attempts + " · risposta: " + t);
    } catch (e) {
      out.innerHTML = '<p class="bad">Non funziona: ' + esc(e.message) + "</p>" + (e.hint ? '<p class="hint">' + esc(e.hint) + ".</p>" : "");
      await log("chiave", "errore · modello " + modelVal() + " · tentativi " + (e.attempts || 1) + " · " + e.message);
    }
  }

  // ---------- materiale da mandare ----------
  function toBase64(blob) {
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result).split(",")[1]);
      r.onerror = () => reject(r.error);
      r.readAsDataURL(blob);
    });
  }

  async function imageParts(blob, maxTiles) {
    const bmp = await createImageBitmap(blob);
    const w = bmp.width;
    const h = bmp.height;
    const out = [];
    for (const t of L.tilePlan(w, h, maxTiles)) {
      const s = Math.min(1, 1600 / w);
      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(w * s));
      c.height = Math.max(1, Math.round(t.h * s));
      const ctx = c.getContext("2d");
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(bmp, 0, t.y, w, t.h, 0, 0, c.width, c.height);
      const jpg = await new Promise((r) => c.toBlob(r, "image/jpeg", 0.9));
      out.push({ inline_data: { mime_type: "image/jpeg", data: await toBase64(jpg) } });
    }
    if (bmp.close) bmp.close();
    return out;
  }

  async function uploadVideo(blob, note) {
    const key = keyVal();
    const type = blob.type || "video/mp4";
    const start = await fetch(API + "/upload/v1beta/files", {
      method: "POST",
      headers: {
        "x-goog-api-key": key,
        "X-Goog-Upload-Protocol": "resumable",
        "X-Goog-Upload-Command": "start",
        "X-Goog-Upload-Header-Content-Length": String(blob.size),
        "X-Goog-Upload-Header-Content-Type": type,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ file: { display_name: "mestolo-prova" } }),
    });
    const upUrl = start.headers.get("x-goog-upload-url");
    if (!start.ok || !upUrl) throw new Error("caricamento del video non avviato (HTTP " + start.status + (upUrl ? "" : ", indirizzo di caricamento non leggibile") + ")");
    note("Carico il video (" + mb(blob.size) + ")…");
    const up = await fetch(upUrl, { method: "POST", headers: { "X-Goog-Upload-Offset": "0", "X-Goog-Upload-Command": "upload, finalize" }, body: blob });
    if (!up.ok) throw new Error("caricamento del video fallito (HTTP " + up.status + ")");
    let file = (await up.json()).file;
    for (let i = 0; i < 90 && file && file.state === "PROCESSING"; i++) {
      note("Google sta preparando il video…");
      await sleep(2000);
      const r = await fetch(API + "/v1beta/" + file.name, { headers: { "x-goog-api-key": key } });
      file = await r.json();
    }
    if (!file || file.state !== "ACTIVE") throw new Error("video non pronto: " + (file && file.state));
    return { file_data: { mime_type: file.mimeType || type, file_uri: file.uri } };
  }

  const URL_RE = /https?:\/\/[^\s<>"]+/i;

  function kindOf(url) {
    try {
      const h = new URL(url).hostname.replace(/^(www|m|vm|vt)\./, "");
      if (/(^|\.)youtube\.com$/.test(h) || h === "youtu.be") return "youtube";
      if (/(^|\.)instagram\.com$/.test(h)) return "instagram";
      if (/(^|\.)facebook\.com$/.test(h) || h === "fb.watch") return "facebook";
      if (/(^|\.)tiktok\.com$/.test(h)) return "tiktok";
      if (/(^|\.)pinterest\.[a-z.]+$/.test(h) || h === "pin.it") return "pinterest";
      return "sito";
    } catch (e) {
      return "sito";
    }
  }

  // Gemini recognises a YouTube video only from its canonical address; the share sheet sends
  // variants (no "www", youtu.be, shorts, tracking parameters) that it would fetch as a web page.
  function youtubeId(url) {
    try {
      const u = new URL(url);
      const h = u.hostname.replace(/^(www|m|music)\./, "");
      let id = "";
      if (h === "youtu.be") id = u.pathname.split("/")[1] || "";
      else if (h === "youtube.com" || h === "youtube-nocookie.com") {
        id = u.searchParams.get("v") || "";
        const m = u.pathname.match(/^\/(shorts|live|embed|v)\/([^/?#]+)/);
        if (!id && m) id = m[2];
      }
      return /^[A-Za-z0-9_-]{6,20}$/.test(id) ? id : "";
    } catch (e) {
      return "";
    }
  }

  function recipeText(r) {
    const n = r.nutrition || {};
    const ing = r.ingredients.map((i) => {
      const q = i.qty == null ? "q.b." : L.formatQty(i.qty, i.unit);
      return "- " + (i.group ? "[" + i.group + "] " : "") + q + " " + i.name + (i.note ? ", " + i.note : "");
    });
    return [
      "Titolo: " + r.title,
      "Autore: " + (r.author || "(nessuno)"),
      "Portata: " + r.course + " · porzioni " + r.servings + " · preparazione " + (r.prepMin || "–") + " min · cottura " + (r.cookMin || "–") + " min",
      "Ingredienti (" + r.ingredients.length + "):",
    ]
      .concat(ing)
      .concat(["Passaggi (" + r.steps.length + "):"])
      .concat(r.steps.map((s, i) => i + 1 + ". " + s))
      .concat(["Nutrizione per porzione: " + (n.kcal || "–") + " kcal, proteine " + (n.protein || "–") + " g, carboidrati " + (n.carbs || "–") + " g, grassi " + (n.fat || "–") + " g"])
      .concat(r.notes ? ["Note: " + r.notes] : [])
      .join("\n");
  }

  async function transcribe(input, out) {
    const note = (m) => (out.innerHTML = '<p class="hint">' + esc(m) + "</p>");
    let text = String(input.text || "").trim();
    let url = String(input.url || "").trim();
    if (!url) {
      const m = text.match(URL_RE);
      if (m) url = m[0];
    }
    const files = input.files || [];
    const imgs = files.filter((f) => /^image\//.test(f.type));
    const vids = files.filter((f) => /^video\//.test(f.type));
    const parts = [];
    const lines = [];
    const what = [];
    let tools = null;
    let imageCount = 0;
    try {
      if (!keyVal()) throw new Error("manca la chiave: incollala nella sezione 1");
      saveKey();
      for (const f of imgs) {
        note("Preparo le immagini…");
        const p = await imageParts(f.blob || f, 10);
        imageCount += p.length;
        parts.push.apply(parts, p);
      }
      if (imgs.length) what.push(imgs.length + " immagini (" + imageCount + " pezzi)");
      for (const f of vids) {
        const b = f.blob || f;
        if (b.size <= INLINE_MAX) {
          note("Preparo il video…");
          parts.push({ inline_data: { mime_type: b.type || "video/mp4", data: await toBase64(b) } });
          what.push("video " + mb(b.size) + " mandato insieme alla richiesta");
        } else {
          parts.push(await uploadVideo(b, note));
          what.push("video " + mb(b.size) + " caricato a parte");
        }
      }
      if (vids.length) lines.push("C'è un video allegato: ascolta l'audio e guarda le immagini, compresi i testi in sovrimpressione.");
      if (url) {
        const k = kindOf(url);
        what.push("link " + k);
        if (k === "youtube") {
          const id = youtubeId(url);
          if (!id) throw new Error("nel link di YouTube non trovo il codice del video");
          parts.push({ file_data: { file_uri: "https://www.youtube.com/watch?v=" + id } });
          what.push("video " + id);
          lines.push("Il video YouTube allegato contiene la ricetta: ascolta l'audio e guarda le immagini.");
        } else {
          tools = [{ url_context: {} }];
          const urls = [url];
          if (k === "tiktok") urls.push("https://www.tiktok.com/oembed?url=" + encodeURIComponent(url));
          lines.push("Leggi la ricetta da " + (urls.length > 1 ? "questi indirizzi" : "questo indirizzo") + ": " + urls.join(" "));
        }
      }
      if (text && text !== url) what.push("testo di " + text.length + " caratteri");
      if (!parts.length && !url && !text) throw new Error("niente da trascrivere");
      parts.push({ text: (lines.length ? lines.join("\n") + "\n" : "") + L.buildTranscribePrompt(text, imageCount) });
      note("Gemini sta trascrivendo…");
      const body = { contents: [{ role: "user", parts: parts }] };
      if (tools) body.tools = tools;
      else body.generationConfig = { responseMimeType: "application/json" };
      const r = await gemini(body, note);
      const raw = textOf(r.data);
      const cand = r.data.candidates && r.data.candidates[0];
      const meta = cand && (cand.urlContextMetadata || cand.url_context_metadata);
      const list = meta && (meta.urlMetadata || meta.url_metadata);
      const urlStatus = list ? list.map((u) => (u.retrievedUrl || u.retrieved_url || "") + " → " + (u.urlRetrievalStatus || u.url_retrieval_status || "")).join("; ") : "";
      const head = what.join(", ") + " · " + modelVal() + " · " + r.ms + " ms · tentativi " + r.attempts + " · " + usage(r.data) + (urlStatus ? "\nLettura link: " + urlStatus : "");
      let json = null;
      try {
        json = JSON.parse(raw.replace(/^\s*```(?:json)?\s*/i, "").replace(/\s*```\s*$/, ""));
      } catch (e) {
        json = null;
      }
      if (!json) {
        out.innerHTML = '<p class="bad">Gemini non ha risposto in JSON.</p><pre>' + esc(raw.slice(0, 2000)) + "</pre>";
        await log("trascrizione", "risposta non valida · " + head + "\n" + raw.slice(0, 1500));
        return;
      }
      // A link Gemini could not open, with nothing else to read, can still yield a plausible recipe:
      // that recipe is invented, so the page says so instead of reporting a success.
      const linkOk = !!tools && !!list && list.some((u) => /SUCCESS/i.test(String(u.urlRetrievalStatus || u.url_retrieval_status || "")));
      const onlyLink = !!tools && !imgs.length && !vids.length && text.replace(URL_RE, "").trim().length < 40;
      const linkLine = tools ? '<p class="hint">Link aperto da Gemini: ' + (linkOk ? "sì" : "no") + "</p>" : "";
      const warn = tools && !linkOk ? (onlyLink ? "Gemini non è riuscito ad aprire il link: questa ricetta è quasi certamente inventata." : "Gemini non è riuscito ad aprire il link: la ricetta viene solo dal resto del materiale.") : "";
      if (json.error) {
        out.innerHTML = '<p class="bad">Nessuna ricetta: ' + esc(json.error) + "</p>" + linkLine;
        await log("trascrizione", "nessuna ricetta: " + json.error + " · " + head);
        return;
      }
      const rec = L.normalizeRecipe(json, Date.now());
      const txt = recipeText(rec);
      out.innerHTML =
        (warn ? '<p class="bad">' + esc(warn) + "</p>" : "") +
        '<p class="' + (warn && onlyLink ? "hint" : "ok") + '">Ricetta trascritta: ' + esc(rec.title) + "</p>" + linkLine +
        '<p class="hint">' + esc(rec.ingredients.length + " ingredienti · " + rec.steps.length + " passaggi · " + r.ms + " ms") + "</p>" +
        "<details><summary>Vedi la ricetta</summary><pre>" + esc(txt) + "</pre></details>";
      await log("trascrizione", (warn ? "ATTENZIONE: " + warn + "\n" : "") + "ok · " + head + "\n" + txt);
    } catch (e) {
      out.innerHTML = '<p class="bad">Errore: ' + esc(e.message) + "</p>" + (e.hint ? '<p class="hint">' + esc(e.hint) + ".</p>" : "");
      await log("trascrizione", "errore · " + (what.join(", ") || "nessun materiale") + " · " + modelVal() + " · tentativi " + (e.attempts || 1) + " · " + e.message);
    }
  }

  // ---------- condivisioni ----------
  async function renderShares() {
    const box = $("#shares");
    const items = (await DB.all("shares")).sort((a, b) => b.at - a.at).slice(0, 6);
    if (!items.length) {
      box.innerHTML = '<p class="hint">Ancora niente.</p>';
      return;
    }
    box.innerHTML = "";
    for (const it of items) {
      const files = it.files || [];
      const card = document.createElement("div");
      card.className = "card";
      card.innerHTML =
        '<p class="hint">' + esc(when(it.at)) + "</p>" +
        (it.title ? "<p><b>Titolo:</b> " + esc(it.title) + "</p>" : "") +
        (it.url ? "<p><b>Link:</b> " + esc(it.url) + "</p>" : "") +
        (it.text ? "<p><b>Testo:</b></p><pre>" + esc(it.text.slice(0, 1500)) + "</pre>" : "") +
        (files.length ? "<p><b>File:</b> " + files.map((f) => esc((f.type || "tipo sconosciuto") + ", " + mb(f.size))).join(" · ") + "</p>" : "") +
        '<div class="thumbs"></div><div class="row"><button class="primary">Trascrivi con Gemini</button><button>Elimina</button></div><div class="out"></div>';
      const thumbs = card.querySelector(".thumbs");
      for (const f of files) {
        if (!f.blob) continue;
        const u = URL.createObjectURL(f.blob);
        if (/^image\//.test(f.type)) {
          const im = document.createElement("img");
          im.src = u;
          im.alt = "";
          thumbs.appendChild(im);
        } else if (/^video\//.test(f.type)) {
          const v = document.createElement("video");
          v.src = u;
          v.controls = true;
          v.preload = "metadata";
          thumbs.appendChild(v);
        }
      }
      const [go, del] = card.querySelectorAll(".row button");
      go.onclick = () => transcribe({ text: [it.title, it.text].filter(Boolean).join("\n"), url: it.url, files: files }, card.querySelector(".out"));
      del.onclick = async () => {
        await DB.del("shares", it.id);
        renderShares();
      };
      box.appendChild(card);
    }
  }

  async function onArrival() {
    const params = new URLSearchParams(location.search);
    if (!params.has("condiviso")) return;
    history.replaceState(null, "", location.pathname);
    const items = (await DB.all("shares")).sort((a, b) => b.at - a.at);
    const it = items[0];
    if (!it) return;
    banner("Arrivato qualcosa: lo trovi nella sezione 2.");
    const files = (it.files || []).map((f) => (f.type || "tipo sconosciuto") + " " + mb(f.size));
    await log(
      "condivisione",
      "titolo: " + (it.title || "(vuoto)") + "\nlink: " + (it.url || "(vuoto)") + "\ntesto: " + (it.text ? it.text.slice(0, 600) : "(vuoto)") + "\nfile: " + (files.join(", ") || "nessuno")
    );
  }

  // ---------- timer ----------
  let timer = null;
  let wakeLock = null;

  const tStatus = (m) => ($("#t-status").textContent = m);

  async function setWake(on) {
    try {
      if (on && !wakeLock) {
        wakeLock = await navigator.wakeLock.request("screen");
        wakeLock.addEventListener("release", () => (wakeLock = null));
      } else if (!on && wakeLock) {
        await wakeLock.release();
        wakeLock = null;
      }
    } catch (e) {
      await log("timer", "schermo sempre acceso non disponibile: " + e.message);
    }
  }

  function startTimer(sec) {
    const due = Date.now() + sec * 1000;
    let ctx = null;
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      ctx.resume();
      for (let i = 0; i < 3; i++) {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.frequency.value = 880;
        g.gain.value = 0.3;
        o.connect(g);
        g.connect(ctx.destination);
        const t = ctx.currentTime + sec + i * 0.6;
        o.start(t);
        o.stop(t + 0.35);
      }
    } catch (e) {
      ctx = null;
    }
    timer = { sec: sec, due: due, fired: false, ctx: ctx };
    setTimeout(() => fire("timer della pagina"), sec * 1000);
    tStatus("Timer di " + sec + " secondi avviato alle " + new Date().toLocaleTimeString("it-IT") + ".");
    log("timer", "avviato da " + sec + " s · notifiche " + (typeof Notification === "undefined" ? "non disponibili" : Notification.permission) + " · schermo acceso " + (wakeLock ? "sì" : "no"));
  }

  function fire(how) {
    if (!timer || timer.fired) return;
    timer.fired = true;
    const late = Math.round((Date.now() - timer.due) / 1000);
    try {
      if (navigator.vibrate) navigator.vibrate([300, 120, 300, 120, 300]);
    } catch (e) {}
    if (reg && typeof Notification !== "undefined" && Notification.permission === "granted") {
      reg.showNotification("Timer finito", { body: "Il timer di prova da " + timer.sec + " secondi è scaduto.", tag: "timer", requireInteraction: true, vibrate: [300, 120, 300], icon: "icon-192.png" });
    }
    tStatus("Timer scaduto (" + how + ", " + late + " s di ritardo).");
    log("timer", "scaduto con " + how + " · ritardo " + late + " s · pagina " + (document.visibilityState === "visible" ? "visibile" : "in secondo piano") + " · schermo acceso " + (wakeLock ? "sì" : "no"));
    const ctx = timer.ctx;
    setTimeout(() => {
      try {
        if (ctx) ctx.close();
      } catch (e) {}
    }, 4000);
  }

  // ---------- salvataggio ----------
  async function storage(record) {
    if (record) await DB.add("visits", { at: Date.now() });
    const v = (await DB.all("visits")).sort((a, b) => b.at - a.at);
    let persisted = "non disponibile";
    if (navigator.storage && navigator.storage.persisted) persisted = (await navigator.storage.persisted()) ? "sì" : "no";
    let est = "";
    if (navigator.storage && navigator.storage.estimate) {
      const e = await navigator.storage.estimate();
      est = mb(e.usage || 0) + " usati su " + mb(e.quota || 0);
    }
    $("#st-status").innerHTML =
      "Aperture salvate: " + v.length + " (ultime: " + v.slice(0, 3).map((x) => esc(when(x.at))).join(", ") + ")<br>Archiviazione persistente: " + persisted + "<br>Spazio: " + esc(est);
    return { visits: v.length, persisted: persisted };
  }

  // ---------- avvio ----------
  $("#key").value = localStorage.getItem("gemini-key") || "";
  $("#model").value = localStorage.getItem("gemini-model") || DEFAULT_MODEL;
  $("#note").value = localStorage.getItem("note") || "";
  $("#key-save").onclick = () => {
    saveKey();
    banner("Salvato in questo telefono.");
  };
  $("#key-test").onclick = testKey;
  $("#m-go").onclick = () =>
    transcribe(
      { text: $("#m-text").value, url: "", files: Array.from($("#m-files").files).map((f) => ({ type: f.type, size: f.size, blob: f })) },
      $("#m-out")
    );
  $("#t-notif").onclick = async () => {
    if (typeof Notification === "undefined") return log("timer", "notifiche non disponibili");
    const p = await Notification.requestPermission();
    await log("timer", "permesso notifiche: " + p);
  };
  $("#t-wake").onchange = (e) => setWake(e.target.checked);
  $("#t-30").onclick = () => startTimer(30);
  $("#t-180").onclick = () => startTimer(180);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") return;
    if ($("#t-wake").checked) setWake(true);
    if (timer && !timer.fired && Date.now() >= timer.due) fire("ritorno nell'app");
  });
  $("#st-persist").onclick = async () => {
    const ok = navigator.storage && navigator.storage.persist ? await navigator.storage.persist() : false;
    await log("salvataggio", "archiviazione persistente " + (ok ? "concessa" : "negata"));
    storage(false);
  };
  $("#note").oninput = () => {
    localStorage.setItem("note", $("#note").value);
    renderReport();
  };
  $("#r-copy").onclick = async () => {
    await renderReport();
    try {
      await navigator.clipboard.writeText($("#report").value);
      banner("Report copiato: incollalo nella chat con Claude.");
    } catch (e) {
      $("#report").select();
      document.execCommand("copy");
      banner("Report copiato.");
    }
  };
  $("#r-share").onclick = async () => {
    await renderReport();
    try {
      await navigator.share({ title: "Report Mestolo", text: $("#report").value });
    } catch (e) {}
  };
  $("#r-clear").onclick = async () => {
    await DB.clear("log");
    renderReport();
  };

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker
      .register("sw.js")
      .then((r) => {
        reg = r;
        env();
      })
      .catch((e) => log("service worker", "errore: " + e.message));
    navigator.serviceWorker.addEventListener("controllerchange", env);
  }

  (async () => {
    env();
    await onArrival();
    await renderShares();
    const s = await storage(true);
    await log("salvataggio", "apertura n. " + s.visits + " · persistente " + s.persisted + " · installata " + (isStandalone() ? "sì" : "no"));
  })();
})();
