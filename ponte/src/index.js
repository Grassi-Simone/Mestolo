// Ponte di Mestolo.
// The app cannot download other sites' pages itself, because the browser forbids it: it asks this
// Worker, which downloads one page per request, on demand, and returns the recipe the site publishes
// in schema.org form. When the page has none, it returns the page itself and the phone reads the text.
import { extract } from "./estrai.js";

const ALLOWED_ORIGINS = ["https://grassi-simone.github.io"];
const UA = "Mozilla/5.0 (Linux; Android 14; Mobile) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36 Mestolo/1.0 (+https://grassi-simone.github.io/Mestolo/)";
// The free plan allows 10 ms of CPU per request: 1.5 MB keeps decoding and the reply well under it.
const MAX_BYTES = 1536 * 1024;
const TIMEOUT_MS = 12000;

function json(body, status, headers) {
  return new Response(JSON.stringify(body), { status: status, headers: Object.assign({ "Content-Type": "application/json; charset=utf-8" }, headers) });
}

async function readLimited(res) {
  if (!res.body) return new Uint8Array(0);
  const reader = res.body.getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    size += value.byteLength;
    if (size >= MAX_BYTES) {
      try {
        await reader.cancel();
      } catch (e) {}
      break;
    }
  }
  const all = new Uint8Array(Math.min(size, MAX_BYTES));
  let off = 0;
  for (const c of chunks) {
    const part = c.subarray(0, all.length - off);
    all.set(part, off);
    off += part.byteLength;
    if (off >= all.length) break;
  }
  return all;
}

function decode(bytes, contentType) {
  const m = /charset\s*=\s*["']?([\w-]+)/i.exec(contentType || "");
  try {
    return new TextDecoder(m ? m[1] : "utf-8").decode(bytes);
  } catch (e) {
    return new TextDecoder("utf-8").decode(bytes);
  }
}

// Instagram and Facebook posts are never read: Meta forbids collecting them with a program. The check
// covers the address asked for and every redirect, before the page is requested.
const META = ["instagram.com", "instagr.am", "facebook.com", "fb.com", "fb.me", "fb.watch"];
const MAX_REDIRECTS = 5;
const isMeta = (u) => {
  const h = u.hostname.toLowerCase();
  return META.some((d) => h === d || h.endsWith("." + d));
};
const META_REFUSED = "Instagram e Facebook non si leggono dal link";

export default {
  async fetch(request) {
    const origin = request.headers.get("Origin") || "";
    const allowed = ALLOWED_ORIGINS.includes(origin);
    const cors = allowed ? { "Access-Control-Allow-Origin": origin, Vary: "Origin", "Access-Control-Allow-Methods": "GET, OPTIONS", "Access-Control-Max-Age": "86400" } : {};
    if (request.method === "OPTIONS") return new Response(null, { status: allowed ? 204 : 403, headers: cors });
    if (!allowed) return json({ ok: false, error: "richiesta non ammessa: il ponte risponde solo all'app Mestolo" }, 403, cors);
    if (request.method !== "GET") return json({ ok: false, error: "metodo non ammesso" }, 405, cors);
    let target;
    try {
      target = new URL(new URL(request.url).searchParams.get("url") || "");
    } catch (e) {
      return json({ ok: false, error: "indirizzo non valido" }, 400, cors);
    }
    if (target.protocol !== "https:" && target.protocol !== "http:") return json({ ok: false, error: "indirizzo non valido" }, 400, cors);
    if (isMeta(target)) return json({ ok: false, error: META_REFUSED }, 403, cors);
    const t0 = Date.now();
    const signal = AbortSignal.timeout(TIMEOUT_MS);
    let url = target;
    let res;
    for (let hop = 0; ; hop++) {
      try {
        res = await fetch(url.toString(), {
          headers: { "User-Agent": UA, Accept: "text/html,application/xhtml+xml", "Accept-Language": "it-IT,it;q=0.9,en;q=0.5" },
          redirect: "manual",
          signal: signal,
        });
      } catch (e) {
        return json({ ok: false, ms: Date.now() - t0, error: "pagina non raggiungibile: " + (e && e.message ? e.message : e) }, 502, cors);
      }
      const location = res.status >= 300 && res.status < 400 ? res.headers.get("location") : null;
      if (!location) break;
      let next;
      try {
        next = new URL(location, url);
      } catch (e) {
        return json({ ok: false, ms: Date.now() - t0, error: "rimando non valido" }, 502, cors);
      }
      if (next.protocol !== "https:" && next.protocol !== "http:") return json({ ok: false, ms: Date.now() - t0, error: "rimando non valido" }, 502, cors);
      if (isMeta(next)) return json({ ok: false, ms: Date.now() - t0, finalUrl: next.toString(), error: META_REFUSED }, 403, cors);
      if (hop >= MAX_REDIRECTS) return json({ ok: false, ms: Date.now() - t0, error: "troppi rimandi" }, 502, cors);
      url = next;
    }
    const ms = Date.now() - t0;
    const finalUrl = url.toString();
    if (!res.ok) return json({ ok: false, status: res.status, ms: ms, finalUrl: finalUrl, error: "il sito ha risposto " + res.status }, 502, cors);
    const type = res.headers.get("content-type") || "";
    if (!/html/i.test(type)) return json({ ok: false, status: res.status, ms: ms, finalUrl: finalUrl, error: "non è una pagina web (" + type + ")" }, 415, cors);
    const html = decode(await readLimited(res), type);
    const found = extract(html);
    const out = { ok: true, status: res.status, ms: ms, finalUrl: finalUrl, chars: html.length, title: found.title, recipe: found.recipe };
    // Some pages publish a recipe object without ingredients (video recipes): the page text is needed then.
    if (!found.recipe || !found.recipe.recipeIngredient.length) out.html = html;
    return json(out, 200, cors);
  },
};
