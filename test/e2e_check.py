"""End-to-end check of the real app (dist/) with its real local runtime; only Gemini is replaced.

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
TEXT = "Vellutata di zucca di Chef Pinco: 500 g di zucca, 1 cipolla, 2 cucchiai d'olio. Soffriggi, cuoci 30 minuti e frulla."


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


def gemini_ok(calls):
    def handle(route):
        calls.append(json.loads(route.request.post_data or "{}"))
        body = {"candidates": [{"content": {"parts": [{"text": json.dumps(RECIPE)}]}, "finishReason": "STOP"}]}
        route.fulfill(status=200, content_type="application/json", body=json.dumps(body))
    return handle


def new_page(browser, base, gemini, ignore=()):
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2)
    page = ctx.new_page()
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" and not any(x in m.text for x in ("ERR_", "fonts.g") + tuple(ignore)) else None)
    page.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))
    page.route(FONTS, lambda r: r.abort())
    page.route(GEMINI, gemini)
    return ctx, page


def task_flow(browser, base):
    calls = []
    ctx, page = new_page(browser, base, gemini_ok(calls))
    page.goto(base)
    expect(page.locator(".empty")).to_contain_text("Il ricettario è vuoto", timeout=8000)
    page.wait_for_function("!!navigator.serviceWorker.controller", timeout=8000)

    # no key: a clear message, nothing sent to Gemini, the pasted text and the screenshot stay
    shot = SHOTS / "e2e-screenshot.png"
    png(shot, 60, 90)
    page.goto(base + "#importa")
    page.fill("#imp-text", TEXT)
    page.set_input_files("#imp-files", str(shot))
    expect(page.locator("#thumbs .thumb")).to_have_count(1, timeout=5000)
    page.click("[data-act='transcribe']")
    expect(page.locator("#imp-err")).to_contain_text("Per trascrivere serve la chiave di Gemini", timeout=5000)
    expect(page.locator("#imp-text")).to_have_value(TEXT)
    assert calls == [], calls

    # ... and they are still there after the trip to Settings
    page.click("#imp-err a[href='#impostazioni']")
    page.fill("#set-key", "CHIAVE-DI-PROVA")
    page.click("[data-act='settings-save']")
    page.goto(base + "#importa")
    expect(page.locator("#imp-text")).to_have_value(TEXT)
    expect(page.locator("#thumbs .thumb")).to_have_count(1)
    page.click("[data-act='transcribe']")
    expect(page.locator("h1.r-title")).to_have_text("Vellutata di zucca", timeout=8000)
    assert len(calls) == 1 and TEXT in calls[0]["contents"][0]["parts"][-1]["text"], calls
    assert "inline_data" in calls[0]["contents"][0]["parts"][0] or "inlineData" in calls[0]["contents"][0]["parts"][0], calls[0]["contents"][0]["parts"][0].keys()
    # 500 g zucca (the dose, not Gemini's 10 g) + 100 g cipolla + 20 g olio, for 2 servings
    expect(page.locator(".nutri")).to_contain_text("calcolate dagli ingredienti")
    expect(page.locator(".nutri .kcal")).to_contain_text("173")

    page.reload()
    expect(page.locator("h1.r-title")).to_have_text("Vellutata di zucca", timeout=8000)

    # a photo added from Modifica survives a reload
    photo = SHOTS / "e2e-foto.png"
    png(photo, 120, 80)
    page.click("[data-act='edit']")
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


def task_quota(browser, base):
    calls = []

    def always_429(route):
        calls.append(1)
        route.fulfill(status=429, content_type="application/json", body=json.dumps({"error": {"code": 429, "status": "RESOURCE_EXHAUSTED"}}))

    ctx, page = new_page(browser, base, always_429, ignore=("429",))
    page.clock.install()
    page.goto(base + "#importa")
    page.evaluate("localStorage.setItem('gemini-key', 'CHIAVE-DI-PROVA')")
    page.reload()
    page.fill("#imp-text", TEXT)
    page.click("[data-act='transcribe']")
    for n in range(1, 4):
        for _ in range(200):
            if len(calls) >= n:
                break
            page.wait_for_timeout(25)
        page.clock.run_for(16000)
    expect(page.locator("#imp-err")).to_contain_text("Hai finito le trascrizioni gratuite di oggi", timeout=8000)
    expect(page.locator("#imp-text")).to_have_value(TEXT)
    assert len(calls) == 4, calls
    ctx.close()


def task_busy(browser, base):
    calls = []

    def always_503(route):
        calls.append(1)
        route.fulfill(status=503, content_type="application/json", body=json.dumps({"error": {"code": 503, "status": "UNAVAILABLE"}}))

    ctx, page = new_page(browser, base, always_503, ignore=("503",))
    page.clock.install()
    page.goto(base + "#importa")
    page.evaluate("localStorage.setItem('gemini-key', 'CHIAVE-DI-PROVA')")
    page.reload()
    page.fill("#imp-text", TEXT)
    page.click("[data-act='transcribe']")
    # an overloaded Gemini gets 7 tries over about two minutes, and the screen says which one is next
    for n in range(1, 7):
        for _ in range(200):
            if len(calls) >= n:
                break
            page.wait_for_timeout(25)
        if n == 1:
            expect(page.locator("#work-sub")).to_contain_text("Tentativo 2 di 7")
        page.clock.run_for(31000)
    expect(page.locator("#imp-err")).to_contain_text("Gemini è sovraccarico", timeout=8000)
    expect(page.locator("#imp-err")).to_contain_text("503 con gemini-flash-lite-latest")
    expect(page.locator("#imp-err")).to_contain_text("trascriverla con Claude")
    expect(page.locator("#imp-text")).to_have_value(TEXT)
    assert len(calls) == 7, calls
    ctx.close()


def task_claude(browser, base):
    """A recipe Claude has already transcribed is saved without Gemini, and without a key."""
    calls = []
    ctx, page = new_page(browser, base, gemini_ok(calls))
    page.goto(base + "#importa")
    expect(page.locator("#imp-text")).to_be_visible(timeout=8000)
    ready = dict(RECIPE, title="Vellutata di zucca di Claude", mestolo=1)
    page.fill("#imp-text", "Ecco la ricetta per Mestolo:\n```json\n" + json.dumps(ready, ensure_ascii=False) + "\n```")
    page.click("[data-act='transcribe']")
    expect(page.locator("h1.r-title")).to_have_text("Vellutata di zucca di Claude", timeout=8000)
    assert calls == [], calls
    expect(page.locator(".nutri")).to_contain_text("calcolate dagli ingredienti")
    expect(page.locator(".nutri .kcal")).to_contain_text("173")
    expect(page.get_by_text("Trascritta con Claude")).to_be_visible()
    ctx.close()


TASKS = {"flow": task_flow, "quota": task_quota, "busy": task_busy, "claude": task_claude}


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
    if errors:
        print("console errors:", *errors, sep="\n  ")
        sys.exit(1)
    print("no console errors")


if __name__ == "__main__":
    main()
