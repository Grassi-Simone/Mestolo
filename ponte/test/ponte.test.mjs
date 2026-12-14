import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";
import { extract, decodeEntities } from "../src/estrai.js";

const APP = "https://grassi-simone.github.io";
const GZ = `<!doctype html><html><head><title>Ricetta Lasagne con la zucca - La ricetta di GialloZafferano</title>
<script type="application/ld+json">{"@context":"https://schema.org","@type":"BreadcrumbList","itemListElement":[]}</script>
<script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"WebPage","name":"x"},{"@type":["Recipe"],"name":"Lasagne con la zucca","author":{"@type":"Person","name":"GialloZafferano"},
"recipeYield":"6","prepTime":"PT40M","cookTime":"PT1H20M","recipeCategory":"Primi piatti",
"recipeIngredient":["Zucca 1 kg","Lasagne all&#039;uovo 250 g","Latte intero 1 l"],
"recipeInstructions":[{"@type":"HowToSection","name":"Per la besciamella","itemListElement":[{"@type":"HowToStep","text":"Scaldate il latte."}]},{"@type":"HowToStep","text":"Cuocete la zucca &amp; la cipolla."}],
"nutrition":{"@type":"NutritionInformation","calories":"420 kcal"},"image":["https://img.example/lasagne.jpg"]}]}</script>
</head><body><p>Pubblicità</p></body></html>`;
const BLOG = "<html><head><title>Blog</title></head><body><h1>Torta</h1><p>200 g di farina<br>2 uova</p></body></html>";

function req(url, origin, method) {
  const headers = origin ? { Origin: origin } : {};
  return new Request("https://mestolo-ponte.example.workers.dev/?url=" + encodeURIComponent(url), { method: method || "GET", headers });
}

async function withFetch(impl, fn) {
  const real = globalThis.fetch;
  globalThis.fetch = impl;
  try {
    await fn();
  } finally {
    globalThis.fetch = real;
  }
}

const page = (body, type) => async () => new Response(body, { status: 200, headers: { "content-type": type || "text/html; charset=utf-8" } });

test("extracts the schema.org recipe from a @graph, with sections and entities decoded", () => {
  const out = extract(GZ);
  assert.equal(out.title, "Ricetta Lasagne con la zucca - La ricetta di GialloZafferano");
  assert.equal(out.recipe.name, "Lasagne con la zucca");
  assert.equal(out.recipe.author, "GialloZafferano");
  assert.deepEqual(out.recipe.recipeIngredient, ["Zucca 1 kg", "Lasagne all'uovo 250 g", "Latte intero 1 l"]);
  assert.deepEqual(out.recipe.recipeInstructions, [{ section: "Per la besciamella", steps: ["Scaldate il latte."] }, "Cuocete la zucca & la cipolla."]);
  assert.equal(out.recipe.cookTime, "PT1H20M");
  assert.equal(out.recipe.nutrition.calories, "420 kcal");
  assert.equal(out.recipe.image, "https://img.example/lasagne.jpg");
});

test("reports no recipe when the page has no recipe data", () => {
  assert.deepEqual(extract(BLOG), { title: "Blog", recipe: null });
});

test("decodes numeric and named entities", () => {
  assert.equal(decodeEntities("all&#039;uovo &amp; zucca &#x20AC;&nbsp;ok"), "all'uovo & zucca € ok");
});

test("answers the app with the recipe and CORS headers, without the page", async () => {
  await withFetch(async (url, init) => {
    assert.equal(url, "https://ricette.giallozafferano.it/Lasagne-con-la-zucca.html");
    assert.match(init.headers["User-Agent"], /Mestolo\/1\.0/);
    return page(GZ)();
  }, async () => {
    const res = await worker.fetch(req("https://ricette.giallozafferano.it/Lasagne-con-la-zucca.html", APP));
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("Access-Control-Allow-Origin"), APP);
    const body = await res.json();
    assert.equal(body.ok, true);
    assert.equal(body.recipe.name, "Lasagne con la zucca");
    assert.equal(body.html, undefined);
  });
});

test("hands the page back to the app when there is no recipe data", async () => {
  await withFetch(page(BLOG), async () => {
    const body = await (await worker.fetch(req("https://blog.example/torta", APP))).json();
    assert.equal(body.ok, true);
    assert.equal(body.recipe, null);
    assert.equal(body.html, BLOG);
  });
});

test("also hands the page back when the recipe data lists no ingredients", async () => {
  const thin = '<html><head><script type="application/ld+json">{"@type":"Recipe","name":"Video ricetta"}</script></head><body><p>200 g di farina</p></body></html>';
  await withFetch(page(thin), async () => {
    const body = await (await worker.fetch(req("https://video.example/r", APP))).json();
    assert.equal(body.recipe.name, "Video ricetta");
    assert.equal(body.html, thin);
  });
});

test("decodes pages that declare a Latin-1 charset", async () => {
  const latin1 = Uint8Array.from("<p>Città</p>", (c) => c.charCodeAt(0));
  await withFetch(page(latin1, "text/html; charset=ISO-8859-1"), async () => {
    const body = await (await worker.fetch(req("https://vecchio.example/", APP))).json();
    assert.equal(body.html, "<p>Città</p>");
  });
});

test("refuses requests that do not come from the app", async () => {
  assert.equal((await worker.fetch(req("https://example.com/", ""))).status, 403);
  const other = await worker.fetch(req("https://example.com/", "https://evil.example"));
  assert.equal(other.status, 403);
  assert.equal(other.headers.get("Access-Control-Allow-Origin"), null);
});

test("answers the browser preflight only for the app", async () => {
  assert.equal((await worker.fetch(req("https://example.com/", APP, "OPTIONS"))).status, 204);
  assert.equal((await worker.fetch(req("https://example.com/", "https://evil.example", "OPTIONS"))).status, 403);
});

test("rejects bad addresses, site errors and non-HTML content", async () => {
  assert.equal((await worker.fetch(new Request("https://p.example/?url=nonsense", { headers: { Origin: APP } }))).status, 400);
  assert.equal((await worker.fetch(req("ftp://example.com/x", APP))).status, 400);
  await withFetch(async () => new Response("no", { status: 403, headers: { "content-type": "text/html" } }), async () => {
    const res = await worker.fetch(req("https://blocked.example/r", APP));
    assert.equal(res.status, 502);
    const body = await res.json();
    assert.equal(body.status, 403);
    assert.match(body.error, /403/);
  });
  await withFetch(page("%PDF", "application/pdf"), async () => {
    assert.equal((await worker.fetch(req("https://cdn.example/a.pdf", APP))).status, 415);
  });
});

test("never reads Instagram or Facebook, asked directly or through a redirect", async () => {
  const asked = [];
  const fake = async (url) => {
    asked.push(url);
    if (url === "https://www.example.it/vai") return new Response(null, { status: 302, headers: { location: "https://www.facebook.com/share/p/1AbC/" } });
    if (url === "http://www.example.it/r") return new Response(null, { status: 301, headers: { location: "https://www.example.it/r" } });
    return new Response(BLOG, { status: 200, headers: { "content-type": "text/html" } });
  };
  await withFetch(fake, async () => {
    for (const u of ["https://www.instagram.com/reel/C1x/", "https://web.facebook.com/x", "https://fb.watch/abc/", "https://instagr.am/p/x"]) {
      const res = await worker.fetch(req(u, APP));
      const body = await res.json();
      assert.equal(res.status, 403, u);
      assert.equal(body.ok, false, u);
    }
    assert.deepEqual(asked, []);
    const res = await worker.fetch(req("https://www.example.it/vai", APP));
    assert.equal(res.status, 403);
    assert.deepEqual(asked, ["https://www.example.it/vai"]);
    const ok = await (await worker.fetch(req("http://www.example.it/r", APP))).json();
    assert.equal(ok.ok, true);
    assert.equal(ok.finalUrl, "https://www.example.it/r");
  });
});
