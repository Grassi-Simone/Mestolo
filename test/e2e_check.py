"""End-to-end check of the real app (dist/) with its real local runtime. Nothing may reach Gemini.

Usage: node build.mjs && python3 test/e2e_check.py [task ...]
"""
import functools
import http.server
import json
import pathlib
import re
import struct
import sys
import threading
import zlib

from playwright.sync_api import expect, sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
DIST = ROOT / "dist"
SHOTS = ROOT / "test" / "shots"
SHOTS.mkdir(exist_ok=True)
GEMINI = re.compile(r"https://generativelanguage\.googleapis\.com/.*")
FONTS = re.compile(r"https://fonts\.(googleapis|gstatic)\.com/.*")
errors = []

RECIPE = {
    "title": "Vellutata di zucca", "author": "Chef Pinco", "course": "Primo", "servings": 2, "prepMin": 15, "cookMin": 30,
    "ingredients": [
        {"qty": 500, "unit": "g", "name": "zucca", "note": "a cubetti", "aisle": "Frutta e verdura", "group": "",
         "grams": 10, "eaten": 1, "per100": {"kcal": 26, "protein": 0, "carbs": 6.5, "fat": 0.1}},
        {"qty": 1, "unit": "", "name": "cipolla", "note": "", "aisle": "Frutta e verdura", "group": "",
         "grams": 100, "eaten": 1, "per100": {"kcal": 40, "protein": 0, "carbs": 9, "fat": 0.1}},
        {"qty": 2, "unit": "cucchiaio", "name": "olio extravergine", "note": "", "aisle": "Dispensa", "group": "",
         "grams": 20, "eaten": 1, "per100": {"kcal": 884, "protein": 0, "carbs": 0, "fat": 100}},
    ],
    "steps": ["Soffriggi la cipolla nell'olio.", "Aggiungi la zucca e cuoci circa 30 minuti.", "Frulla."],
    "nutrition": {"kcal": 999, "protein": 1, "carbs": 1, "fat": 1}, "notes": "",
}
# Claude's answer as the Copy button gives it.
CLAUDE_TEXT = "Ecco la ricetta per Mestolo:\n```json\n" + json.dumps(dict(RECIPE, mestolo=1), ensure_ascii=False) + "\n```"
gemini_calls = []


def serve():
    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(DIST))
    handler.log_message = lambda *a: None
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, "http://127.0.0.1:%d/" % srv.server_address[1]


def png(path, w, h):
    def chunk(t, d):
        return struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d) & 0xFFFFFFFF)
    rows = b"".join(b"\x00" + bytes((200, 120, 40) * w) for _ in range(h))
    path.write_bytes(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(rows)) + chunk(b"IEND", b""))


def new_page(browser, base, clipboard=False):
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2)
    if clipboard:
        ctx.grant_permissions(["clipboard-read", "clipboard-write"], origin=base.rstrip("/"))
    page = ctx.new_page()
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" and not any(x in m.text for x in ("ERR_", "fonts.g")) else None)
    page.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))
    page.route(FONTS, lambda r: r.abort())
    page.route(GEMINI, lambda r: (gemini_calls.append(r.request.url), r.abort()))
    return ctx, page


def task_flow(browser, base):
    ctx, page = new_page(browser, base)
    page.goto(base)
    expect(page.locator(".empty")).to_contain_text("Il ricettario è vuoto", timeout=8000)
    page.wait_for_function("!!navigator.serviceWorker.controller", timeout=8000)

    # Claude's answer pasted in the box becomes a recipe, without any key
    page.goto(base + "#importa")
    page.fill("#imp-text", CLAUDE_TEXT)
    page.click("[data-act='imp-save']")
    expect(page.locator("h1.r-title")).to_have_text("Vellutata di zucca", timeout=8000)
    expect(page.get_by_text("Trascritta con Claude")).to_be_visible()
    # 500 g zucca (the dose, not the 10 g in the answer) + 100 g cipolla + 20 g olio, for 2 servings
    expect(page.locator(".nutri")).to_contain_text("calcolate dagli ingredienti")
    expect(page.locator(".nutri .kcal")).to_contain_text("173")

    page.reload()
    expect(page.locator("h1.r-title")).to_have_text("Vellutata di zucca", timeout=8000)

    # a photo added from Modifica survives a reload
    photo = SHOTS / "e2e-foto.png"
    png(photo, 120, 80)
    page.click("[data-act='r-more']")
    page.click("#r-menu [data-act='edit']")
    page.set_input_files("#ed-photo-file", str(photo))
    expect(page.locator("#ed-photo img[data-photo]")).to_have_count(1, timeout=5000)
    page.click("[data-act='save']")
    expect(page.locator("h1.r-title")).to_have_text("Vellutata di zucca", timeout=5000)
    # editing keeps the calculated values, a zero included (no protein in this test recipe)
    expect(page.locator(".nutri")).to_contain_text("calcolate dagli ingredienti")
    expect(page.locator(".nutri .macro", has_text="Proteine")).to_contain_text("0 g")
    page.reload()
    img = page.locator("img[data-photo]").first
    expect(img).to_be_visible(timeout=8000)
    page.wait_for_function("[...document.querySelectorAll('img[data-photo]')].some((i) => i.complete && i.naturalWidth === 120)", timeout=8000)

    # a meal in the plan and its shopping list survive a reload
    page.click("[data-act='add-plan']")
    page.click(".meals button[data-meal='cena']")
    page.click("[data-act='plan-confirm']")
    expect(page.locator("#toast")).to_contain_text("Aggiunta al piano", timeout=5000)
    page.wait_for_timeout(400)
    page.goto(base + "#spesa")
    page.reload()
    expect(page.locator(".g-row .nm", has_text=re.compile("^zucca", re.I))).to_have_count(1, timeout=8000)
    expect(page.locator(".g-row", has=page.locator(".nm", has_text=re.compile("^zucca", re.I)))).to_contain_text("500 g")
    page.goto(base + "#piano")
    page.reload()
    expect(page.locator("#plan .day")).to_have_count(7, timeout=8000)
    page.screenshot(path=str(SHOTS / "e2e-piano.png"))
    ctx.close()


def task_clipboard(browser, base):
    """The button reads what was copied in Claude; without permission it points to the box."""
    ctx, page = new_page(browser, base, clipboard=True)
    page.goto(base + "#importa")
    expect(page.locator("[data-act='imp-paste']")).to_be_visible(timeout=8000)
    page.evaluate("(t) => navigator.clipboard.writeText(t)", CLAUDE_TEXT.replace("Vellutata di zucca", "Vellutata dagli appunti"))
    page.click("[data-act='imp-paste']")
    expect(page.locator("h1.r-title")).to_have_text("Vellutata dagli appunti", timeout=8000)
    ctx.close()
    ctx, page = new_page(browser, base)
    page.goto(base + "#importa")
    expect(page.locator("[data-act='imp-paste']")).to_be_visible(timeout=8000)
    page.click("[data-act='imp-paste']")
    expect(page.locator("#imp-err")).to_contain_text("tieni premuto nel riquadro", timeout=5000)
    expect(page.locator("#imp-text")).to_be_focused()
    ctx.close()


def task_chiave(browser, base):
    """The keys saved in Settings stay on the phone after a reload and never go into the backup."""
    ctx, page = new_page(browser, base)
    page.goto(base + "#impostazioni")
    page.fill("#set-key", "CHIAVE-DI-PROVA")
    page.fill("#set-yt", "CHIAVE-YT-DI-PROVA")
    page.fill("#set-ponte", "https://ponte.example/")
    page.click("[data-act='settings-save']")
    expect(page.locator("#set-out")).to_have_text("Salvato su questo telefono.")
    page.reload()
    expect(page.locator("#set-key")).to_have_value("CHIAVE-DI-PROVA", timeout=8000)
    expect(page.locator("#set-yt")).to_have_value("CHIAVE-YT-DI-PROVA")
    expect(page.locator("#set-ponte")).to_have_value("https://ponte.example/")
    kept = page.evaluate("[localStorage.getItem('gemini-key'), localStorage.getItem('youtube-key'), localStorage.getItem('ponte-url')]")
    assert kept == ["CHIAVE-DI-PROVA", "CHIAVE-YT-DI-PROVA", "https://ponte.example/"], kept
    text = page.evaluate("""async () => {
      const s = await MestoloDB.open("mestolo");
      await s.doc("ricette/rchiave").set({title: "Torta della chiave", course: "Dolce", servings: 2, ingredients: [], steps: [], createdAt: 1, updatedAt: 1});
      const b = await MestoloRuntime.use("backup");
      return await (await b.export()).blob.text();
    }""")
    assert "Torta della chiave" in text and "CHIAVE-DI-PROVA" not in text and "CHIAVE-YT-DI-PROVA" not in text and "ponte.example" not in text, text[:300]
    ctx.close()


def task_condividi(browser, base):
    """A share kept by the real inbox becomes a recipe: Gemini (answered here) gets the rules and the shared text."""
    ctx, page = new_page(browser, base)
    asked = []

    def gemini(route):
        req = route.request
        cors = {"Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*", "Access-Control-Allow-Methods": "POST, GET, OPTIONS"}
        if req.method == "OPTIONS":
            return route.fulfill(status=204, headers=cors)
        asked.append({"url": req.url, "key": req.headers.get("x-goog-api-key"), "body": req.post_data or ""})
        text = json.dumps(dict(RECIPE, mestolo=1, title="Torta condivisa di prova"), ensure_ascii=False)
        route.fulfill(status=200, content_type="application/json", headers=cors,
                      body=json.dumps({"candidates": [{"content": {"parts": [{"text": text}]}, "finishReason": "STOP"}]}))

    page.goto(base + "#importa")
    page.evaluate("""async () => {
      localStorage.setItem("gemini-key", "CHIAVE-DI-PROVA");
      await MestoloInbox.create(caches, new URL("./", location.href).href).save(
        {id: "se2e", at: Date.now(), title: "", text: "Torta condivisa: 200 g farina, 3 uova. Mescola e cuoci 40 minuti.", url: "", files: []});
    }""")
    page.route(GEMINI, gemini)
    page.reload()
    expect(page.locator("#imp-shares")).to_contain_text("Hai 1 condivisione in attesa.", timeout=8000)
    page.click("#imp-shares a[href='#condividi']")
    expect(page.locator("h1.r-title")).to_have_text("Torta condivisa di prova", timeout=15000)
    assert len(asked) == 1, asked
    assert asked[0]["url"].endswith("/v1beta/models/gemini-3.8-flash:generateContent") and asked[0]["key"] == "CHIAVE-DI-PROVA", asked[0]["url"]
    body = json.loads(asked[0]["body"])
    prompt = body["contents"][0]["parts"][-1]["text"]
    assert "## Regole" in prompt and "Torta condivisa: 200 g farina" in prompt and "non aprirlo" in prompt, prompt[:300]
    stored = page.evaluate("""async () => {
      const s = await MestoloDB.open("mestolo");
      const snap = await s.collection("ricette").get();
      return snap.docs.map((d) => d.data()).filter((r) => r.title === "Torta condivisa di prova").map((r) => [r.source, r.sourceText]);
    }""")
    assert stored == [["gemini", "Torta condivisa: 200 g farina, 3 uova. Mescola e cuoci 40 minuti."]], stored
    left = page.evaluate("""async () => (await MestoloInbox.create(caches, new URL("./", location.href).href).list()).length""")
    assert left == 0, left
    ctx.close()


TASKS = {"flow": task_flow, "clipboard": task_clipboard, "chiave": task_chiave, "condividi": task_condividi}


def main():
    wanted = sys.argv[1:] or list(TASKS)
    srv, base = serve()
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch()
            for t in wanted:
                TASKS[t](browser, base)
                print(f"task {t}: ok")
            browser.close()
    finally:
        srv.shutdown()
    if gemini_calls:
        print("requests to Gemini:", *gemini_calls, sep="\n  ")
        sys.exit(1)
    if errors:
        print("console errors:", *errors, sep="\n  ")
        sys.exit(1)
    print("no console errors, no requests to Gemini")


if __name__ == "__main__":
    main()
