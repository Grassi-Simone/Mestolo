const { test } = require("node:test");
const assert = require("node:assert/strict");
const S = require("../src/share.js");

test("finds the link in shared text and names its source", () => {
  const p = S.parse({ text: "Guarda questo video su YouTube: https://youtu.be/AbC123xyz_0?si=xx" });
  assert.deepEqual(p, { link: "https://youtu.be/AbC123xyz_0?si=xx", kind: "youtube", words: "Guarda questo video su YouTube:" });
});
test("YouTube ids from every link shape", () => {
  for (const u of ["https://www.youtube.com/watch?v=AbC123xyz_0&t=5s", "https://m.youtube.com/watch?v=AbC123xyz_0", "https://youtu.be/AbC123xyz_0",
    "https://youtube.com/shorts/AbC123xyz_0?si=q", "https://www.youtube.com/live/AbC123xyz_0"]) assert.equal(S.youtubeId(u), "AbC123xyz_0", u);
  assert.equal(S.youtubeId("https://www.youtube.com/@canale"), null);
});
test("sources of the four apps", () => {
  const k = { "https://www.instagram.com/reel/C1x/?igsh=abc": "instagram", "https://instagram.com/p/C1x/": "instagram",
    "https://www.facebook.com/share/r/1AbC/": "facebook", "https://fb.watch/abc/": "facebook", "https://m.facebook.com/story.php?id=1": "facebook",
    "https://share.google/AbCd": "sito", "https://www.example.it/ricetta": "sito" };
  for (const [u, kind] of Object.entries(k)) assert.equal(S.kindOf(u), kind, u);
});
test("Chrome puts the page in url and its title in title", () =>
  assert.deepEqual(S.parse({ title: "Torta di mele", url: "https://www.example.it/torta" }), { link: "https://www.example.it/torta", kind: "sito", words: "" }));
test("plain text has no link", () =>
  assert.deepEqual(S.parse({ text: "200 g farina\n2 uova" }), { link: null, kind: null, words: "200 g farina\n2 uova" }));
test("an Instagram or Facebook link alone needs more", () => {
  const it = (text, files) => ({ id: "a", at: 0, title: "", text, url: "", files: files || [] });
  const video = [{ name: "v.mp4", type: "video/mp4", size: 9 }];
  assert.equal(S.needsMore(it("https://www.instagram.com/reel/C1x/")), true);
  assert.equal(S.needsMore(it("https://www.facebook.com/share/r/1AbC/")), true);
  assert.equal(S.needsMore(it("https://www.instagram.com/reel/C1x/", video)), false);
  assert.equal(S.needsMore(it("Ricetta: 2 uova https://www.instagram.com/reel/C1x/")), false);
  assert.equal(S.needsMore(it("https://youtu.be/AbC123xyz_0")), false);
});
test("what comes within 30 minutes completes a waiting link, and only that", () => {
  const wait = { id: "a", at: 1000, title: "", text: "https://www.instagram.com/reel/C1x/", url: "", files: [] };
  const video = { id: "b", at: 1000 + 29 * 60000, title: "", text: "", url: "", files: [{ name: "v.mp4", type: "video/mp4", size: 9 }] };
  assert.equal(S.canMerge(wait, video), true);
  assert.equal(S.canMerge(wait, Object.assign({}, video, { at: 1000 + 31 * 60000 })), false);
  assert.equal(S.canMerge(wait, Object.assign({}, video, { text: "https://youtu.be/AbC123xyz_0" })), false);
  assert.equal(S.canMerge(Object.assign({}, wait, { files: video.files }), video), false);
  const m = S.merge(wait, video);
  assert.equal(m.id, "a");
  assert.equal(S.parse(m).link, "https://www.instagram.com/reel/C1x/");
  assert.equal(m.files.length, 1);
});
test("a link at the end of a sentence leaves its punctuation in the words", () => {
  assert.deepEqual(S.parse({ text: "La ricetta è qui: https://www.example.it/torta." }), { link: "https://www.example.it/torta", kind: "sito", words: "La ricetta è qui:" });
  assert.equal(S.parse({ text: "(vedi https://youtu.be/AbC123xyz_0)" }).link, "https://youtu.be/AbC123xyz_0");
  assert.equal(S.parse({ text: "https://it.wikipedia.org/wiki/Pasta_(cibo)" }).link, "https://it.wikipedia.org/wiki/Pasta_(cibo)");
});
test("text that only looks like a link is not a link", () => {
  assert.deepEqual(S.parse({ text: "vedi https://[rotto e poi" }), { link: null, kind: null, words: "vedi https://[rotto e poi" });
  assert.equal(S.parse({ text: "https://[rotto https://www.example.it/r" }).link, "https://www.example.it/r");
});
test("every Instagram and Facebook address is theirs, and only theirs", () => {
  const k = {
    "https://web.facebook.com/share/p/1AbC/": "facebook", "https://mbasic.facebook.com/story.php?id=1": "facebook",
    "https://business.facebook.com/x": "facebook", "https://l.facebook.com/l.php?u=x": "facebook", "https://fb.com/x": "facebook",
    "https://fb.me/x": "facebook", "https://m.instagram.com/reel/C1x/": "instagram", "https://instagr.am/p/C1x/": "instagram",
    "https://notfacebook.com/x": "sito", "https://facebook.com.example.it/x": "sito", "https://www.giallozafferano.it/x": "sito",
  };
  for (const [u, kind] of Object.entries(k)) assert.equal(S.kindOf(u), kind, u);
});
test("a share that asked for more takes what comes within 30 minutes of the request", () => {
  const T = 5000000;
  const wait = { id: "a", at: 1000, title: "", text: "https://www.instagram.com/reel/C1x/", url: "",
    files: [{ name: "v.mp4", type: "video/mp4", size: 9 }], state: { text: "Il video è troppo grande…", more: true, noVideo: true, at: T } };
  const shot = { id: "b", at: T + 10 * 60000, title: "", text: "", url: "", files: [{ name: "a.png", type: "image/png", size: 4 }] };
  assert.equal(S.canMerge(wait, shot), true);
  assert.equal(S.canMerge(wait, Object.assign({}, shot, { at: T + 31 * 60000 })), false);
  assert.equal(S.canMerge(wait, Object.assign({}, shot, { text: "https://youtu.be/AbC123xyz_0" })), false);
  assert.equal(S.canMerge(Object.assign({}, wait, { state: { text: "Chiave sbagliata", at: T } }), shot), false);
  const m = S.merge(wait, shot);
  assert.equal(m.files.length, 2);
  assert.deepEqual(m.state, { noVideo: true });
  assert.equal(S.merge(Object.assign({}, wait, { state: { text: "x", more: true, at: T } }), shot).state, null);
});
