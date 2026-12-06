// Finds the recipe a page publishes for search engines (schema.org Recipe in JSON-LD).
// Pure functions, kept apart from the Worker entry so the entry module exports only its handler.

export function decodeEntities(s) {
  return String(s == null ? "" : s)
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => safeChar(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => safeChar(parseInt(d, 10)))
    .replace(/&nbsp;/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

function safeChar(code) {
  try {
    return String.fromCodePoint(code);
  } catch (e) {
    return "";
  }
}

const clean = (s) => decodeEntities(String(s == null ? "" : s).replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();

function isRecipe(node) {
  const t = node && node["@type"];
  const one = (x) => /^(schema:)?Recipe$/i.test(String(x || ""));
  return Array.isArray(t) ? t.some(one) : one(t);
}

function findRecipe(node, depth) {
  if (!node || typeof node !== "object" || depth > 6) return null;
  if (Array.isArray(node)) {
    for (const n of node) {
      const r = findRecipe(n, depth + 1);
      if (r) return r;
    }
    return null;
  }
  if (isRecipe(node)) return node;
  for (const key of ["@graph", "mainEntity", "mainEntityOfPage", "itemListElement", "item"]) {
    const r = findRecipe(node[key], depth + 1);
    if (r) return r;
  }
  return null;
}

function names(v) {
  if (!v) return [];
  if (Array.isArray(v)) return v.flatMap(names);
  if (typeof v === "string" || typeof v === "number") return [clean(v)];
  if (typeof v === "object") return v.name ? [clean(v.name)] : [];
  return [];
}

// recipeInstructions can be a string, a list of strings, HowToStep objects or HowToSection groups.
function steps(v) {
  if (!v) return [];
  if (typeof v === "string") return clean(v) ? [clean(v)] : [];
  if (Array.isArray(v)) return v.flatMap(steps);
  if (typeof v === "object") {
    if (/HowToSection/i.test(String(v["@type"] || "")) || Array.isArray(v.itemListElement)) {
      const inner = steps(v.itemListElement);
      const title = clean(v.name);
      return title ? [{ section: title, steps: inner }] : inner;
    }
    const t = clean(v.text || v.name || v.description);
    return t ? [t] : [];
  }
  return [];
}

export function slimRecipe(r) {
  const img = Array.isArray(r.image) ? r.image[0] : r.image;
  const n = r.nutrition && typeof r.nutrition === "object" ? r.nutrition : null;
  const list = Array.isArray(r.recipeIngredient) ? r.recipeIngredient : r.recipeIngredient ? [r.recipeIngredient] : [];
  return {
    name: clean(r.name),
    description: clean(r.description).slice(0, 600),
    author: names(r.author).join(", "),
    recipeYield: names(r.recipeYield).join(", "),
    prepTime: clean(r.prepTime),
    cookTime: clean(r.cookTime),
    totalTime: clean(r.totalTime),
    recipeCategory: names(r.recipeCategory).join(", "),
    recipeIngredient: list.map(clean).filter(Boolean),
    recipeInstructions: steps(r.recipeInstructions),
    nutrition: n ? Object.fromEntries(Object.entries(n).filter(([k]) => k.charAt(0) !== "@").map(([k, v]) => [k, clean(v)])) : undefined,
    image: typeof img === "string" ? img : img && img.url ? String(img.url) : "",
  };
}

export function extract(html) {
  const t = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = t ? clean(t[1]) : "";
  const re = /<script[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = re.exec(html))) {
    let data;
    try {
      data = JSON.parse(m[1].trim().replace(/^<!\[CDATA\[|\]\]>$/g, ""));
    } catch (e) {
      continue;
    }
    const r = findRecipe(data, 0);
    if (r) return { title: title, recipe: slimRecipe(r) };
  }
  return { title: title, recipe: null };
}
