// What another app shared with Mestolo: where its link points, what words came with it, and whether a
// link from Instagram or Facebook is still waiting for the video or the screenshots that carry the recipe.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.MestoloShare = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  const MERGE_MS = 30 * 60 * 1000;
  const HOSTS = {
    youtube: ["youtube.com", "m.youtube.com", "www.youtube.com", "youtu.be"],
    instagram: ["instagram.com", "www.instagram.com"],
    facebook: ["facebook.com", "m.facebook.com", "www.facebook.com", "fb.watch"],
  };
  const LINK = /https?:\/\/\S+/i;

  function host(url) {
    try {
      return new URL(url).hostname.toLowerCase();
    } catch (e) {
      return "";
    }
  }

  function kindOf(url) {
    const h = host(url);
    for (const k of Object.keys(HOSTS)) if (HOSTS[k].includes(h)) return k;
    return "sito";
  }

  function youtubeId(url) {
    let u;
    try {
      u = new URL(url);
    } catch (e) {
      return null;
    }
    if (kindOf(url) !== "youtube") return null;
    const parts = u.pathname.split("/").filter(Boolean);
    let id = null;
    if (u.hostname.toLowerCase() === "youtu.be") id = parts[0];
    else if (parts[0] === "watch") id = u.searchParams.get("v");
    else if (parts[0] === "shorts" || parts[0] === "live") id = parts[1];
    return id && /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null;
  }

  // A link at the end of a sentence keeps no closing punctuation.
  function trimLink(raw) {
    let s = raw.replace(/[.,;:!?»”"']+$/, "");
    while (s.endsWith(")") && (s.match(/\(/g) || []).length < (s.match(/\)/g) || []).length) s = s.slice(0, -1).replace(/[.,;:!?»”"']+$/, "");
    return s;
  }

  function tidy(text) {
    return text
      .split("\n")
      .map((line) => line.replace(/[ \t ]+/g, " ").trim())
      .join("\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  }

  function parse(s) {
    const o = s || {};
    const text = String(o.text == null ? "" : o.text).replace(/\r\n?/g, "\n");
    let link = null;
    let raw = null;
    for (const field of [o.url, text, o.title]) {
      const m = String(field == null ? "" : field).match(LINK);
      if (m) {
        raw = m[0];
        link = trimLink(raw);
        break;
      }
    }
    let words = text;
    if (link) words = words.split(raw).join(" ").split(link).join(" ");
    return { link: link, kind: link ? kindOf(link) : null, words: tidy(words) };
  }

  function needsMore(item) {
    const p = parse(item);
    return (p.kind === "instagram" || p.kind === "facebook") && !(item.files && item.files.length) && !p.words;
  }

  function canMerge(waiting, next) {
    const gap = next.at - waiting.at;
    return needsMore(waiting) && gap >= 0 && gap <= MERGE_MS && !parse(next).link;
  }

  function merge(waiting, next) {
    return {
      id: waiting.id,
      at: waiting.at,
      title: waiting.title,
      url: waiting.url,
      text: [waiting.text, next.text].filter((t) => t && String(t).trim()).join("\n"),
      files: (waiting.files || []).concat(next.files || []),
    };
  }

  return { MERGE_MS: MERGE_MS, kindOf: kindOf, youtubeId: youtubeId, parse: parse, needsMore: needsMore, canMerge: canMerge, merge: merge };
});
