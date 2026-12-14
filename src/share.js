// What another app shared with Mestolo: where its link points, what words came with it, and whether a
// link from Instagram or Facebook is still waiting for the video or the screenshots that carry the recipe.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.MestoloShare = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  const MERGE_MS = 30 * 60 * 1000;
  // A host is a source's when it is one of its domains or under one (m., web., www., l. …).
  const DOMAINS = {
    youtube: ["youtube.com", "youtu.be"],
    instagram: ["instagram.com", "instagr.am"],
    facebook: ["facebook.com", "fb.com", "fb.me", "fb.watch"],
  };
  const LINKS = /https?:\/\/\S+/gi;

  function host(url) {
    try {
      return new URL(url).hostname.toLowerCase();
    } catch (e) {
      return "";
    }
  }

  function kindOf(url) {
    const h = host(url);
    for (const k of Object.keys(DOMAINS)) if (DOMAINS[k].some((d) => h === d || h.endsWith("." + d))) return k;
    return "sito";
  }

  // Only what the browser can open is a link: "http://..." or a cut address stays among the words.
  function webUrl(s) {
    try {
      const u = new URL(s);
      return (u.protocol === "https:" || u.protocol === "http:") && !!u.hostname;
    } catch (e) {
      return false;
    }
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
      for (const m of String(field == null ? "" : field).matchAll(LINKS)) {
        const clean = trimLink(m[0]);
        if (webUrl(clean)) {
          raw = m[0];
          link = clean;
          break;
        }
      }
      if (link) break;
    }
    let words = text;
    if (link) words = words.split(raw).join(" ").split(link).join(" ");
    return { link: link, kind: link ? kindOf(link) : null, words: tidy(words) };
  }

  function needsMore(item) {
    const p = parse(item);
    return (p.kind === "instagram" || p.kind === "facebook") && !(item.files && item.files.length) && !p.words;
  }

  // A share without a link completes, within 30 minutes, a link that waits for more, or a share whose
  // last try asked for more (state.more: the video was too big, the page could not be read, …),
  // counting from that request.
  function canMerge(waiting, next) {
    if (parse(next).link) return false;
    const s = waiting.state;
    const gap = s && s.more ? next.at - s.at : next.at - waiting.at;
    return (needsMore(waiting) || !!(s && s.more)) && gap >= 0 && gap <= MERGE_MS;
  }

  // The new material starts a new try: the message goes, the choice to leave the video out stays.
  function merge(waiting, next) {
    return {
      id: waiting.id,
      at: waiting.at,
      title: waiting.title,
      url: waiting.url,
      text: [waiting.text, next.text].filter((t) => t && String(t).trim()).join("\n"),
      files: (waiting.files || []).concat(next.files || []),
      state: waiting.state && waiting.state.noVideo ? { noVideo: true } : null,
    };
  }

  return { MERGE_MS: MERGE_MS, kindOf: kindOf, youtubeId: youtubeId, parse: parse, needsMore: needsMore, canMerge: canMerge, merge: merge };
});
