"""Smoke test of dist/index.html in headless Chromium with a mocked runtime.

Usage: python3 test/ui_check.py [task ...]   (default: every task)
Screenshots go to test/shots/.
"""
import json
import pathlib
import re
import sys

from playwright.sync_api import expect, sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
URL = (ROOT / "dist" / "index.html").as_uri()
MOCK = (ROOT / "test" / "mock-runtime.js").read_text()
SHOTS = ROOT / "test" / "shots"
SHOTS.mkdir(exist_ok=True)
errors = []


def open_page(browser, w=390, h=844, scheme="light", opts=None, hash_=""):
    ctx = browser.new_context(viewport={"width": w, "height": h}, color_scheme=scheme, device_scale_factor=2)
    page = ctx.new_page()
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" and "fonts.g" not in m.text and "ERR_" not in m.text else None)
    page.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))
    page.route(re.compile(r"https://fonts\.(googleapis|gstatic)\.com/.*"), lambda r: r.abort())
    page.add_init_script("window.__MOCK = " + json.dumps(opts or {}) + ";")
    page.add_init_script(MOCK)
    page.goto(URL + hash_)
    return page


def shot(page, name):
    page.screenshot(path=str(SHOTS / f"{name}.png"))


def task5(browser):
    page = open_page(browser)
    cards = page.locator(".card")
    expect(cards).to_have_count(4, timeout=5000)
    shot(page, "5-ricette")
    page.fill("#search", "carbonara")
    expect(cards).to_have_count(1)
    page.fill("#search", "")
    expect(cards).to_have_count(4)
    page.click(".chip[data-course='Dolce']")
    expect(cards).to_have_count(1)
    page.click(".chip[data-course='']")
    page.click("text=Spaghetti alla carbonara")
    expect(page.locator("h1.r-title")).to_have_text("Spaghetti alla carbonara")
    expect(page.locator(".ing-row", has_text="guanciale")).to_contain_text("150 g")
    page.click("[data-act='serv-plus']")
    expect(page.locator(".ing-row", has_text="guanciale")).to_contain_text("225 g")
    expect(page.locator(".nutri")).to_contain_text("780")
    shot(page, "5-dettaglio")
    page.click("[data-act='edit']")
    expect(page.locator("#ed-title")).to_have_value("Spaghetti alla carbonara")
    page.fill("#ed-title", "Carbonara di casa")
    page.click("[data-act='ing-add']")
    rows = page.locator(".ed-ing")
    expect(rows).to_have_count(6)
    rows.nth(5).locator(".ed-name").fill("sale grosso")
    shot(page, "5-modifica")
    page.click("[data-act='save']")
    expect(page.locator("h1.r-title")).to_have_text("Carbonara di casa")
    saved = page.evaluate("JSON.stringify(window.__mockStore.get('ricette/rcarbonara1'))")
    data = json.loads(saved)
    assert data["title"] == "Carbonara di casa", data["title"]
    assert data["ingredients"][-1]["name"] == "sale grosso", data["ingredients"][-1]
    assert data["favorite"] is True
    page.click("[data-act='fav']")
    page.wait_for_function("window.__mockStore.get('ricette/rcarbonara1').favorite === false")
    page.click("[data-act='back']")
    expect(cards).to_have_count(4)

    dark = open_page(browser, scheme="dark")
    expect(dark.locator(".card")).to_have_count(4, timeout=5000)
    shot(dark, "5-ricette-scuro")
    wide = open_page(browser, w=760, h=900)
    expect(wide.locator(".card")).to_have_count(4, timeout=5000)
    shot(wide, "5-ricette-760")
    sw = wide.evaluate("document.documentElement.scrollWidth")
    assert sw <= 760, f"horizontal overflow at 760: {sw}"

    empty = open_page(browser, opts={"empty": True})
    expect(empty.locator(".empty")).to_contain_text("Il ricettario è vuoto", timeout=5000)
    shot(empty, "5-vuoto")

    ro = open_page(browser, opts={"readOnly": True}, hash_="#r-rceci2")
    expect(ro.locator("h1.r-title")).to_have_text("Pasta e ceci", timeout=5000)
    expect(ro.locator("[data-act='edit']")).to_have_count(0)
    expect(ro.locator("[data-tab='importa']")).to_be_hidden()

    out = open_page(browser, opts={"signedOut": True})
    expect(out.locator(".notice")).to_contain_text("Chrome", timeout=5000)


def make_png(path, w, h):
    import struct, zlib
    rows = b"".join(b"\x00" + bytes(((x * 7 + y) % 256 if (y // 40) % 2 else 245) for x in range(w) for _ in range(3)) for y in range(h))
    def chunk(t, d):
        c = struct.pack(">I", len(d)) + t + d
        return c + struct.pack(">I", zlib.crc32(t + d) & 0xFFFFFFFF)
    png = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(rows)) + chunk(b"IEND", b"")
    path.write_bytes(png)


def task6(browser):
    page = open_page(browser, hash_="#importa")
    expect(page.locator("#imp-text")).to_be_visible(timeout=5000)
    shot(page, "6-importa")
    page.click("[data-act='transcribe']")
    expect(page.locator("#imp-err")).to_contain_text("Incolla")
    page.fill("#imp-text", "VELLUTATA DI ZUCCA\n800 g zucca, 1 cipolla, mezzo litro di brodo. Frulla tutto. #autunno")
    expect(page.locator("#work")).to_be_hidden()
    page.click("[data-act='transcribe']")
    expect(page.locator("#work")).to_be_visible()
    expect(page.locator("[data-act='transcribe']")).to_be_hidden()
    shot(page, "6-lavoro")
    expect(page.locator("h1.r-title")).to_have_text("Vellutata di zucca", timeout=5000)
    expect(page.locator("#toast")).to_contain_text("Ricetta salvata")
    assert "<<<\nVELLUTATA DI ZUCCA" in page.evaluate("window.__lastPrompt")
    entries = json.loads(page.evaluate("JSON.stringify([...window.__mockStore.entries()].filter(([k, v]) => v.title === 'Vellutata di zucca'))"))
    assert len(entries) == 1, entries
    path, doc = entries[0]
    assert re.match(r"^ricette/r[a-z0-9]+$", path), path
    assert doc["source"] == "testo" and doc["course"] == "Primo" and doc["servings"] == 4, doc
    assert doc["ingredients"][2]["qty"] == 0.5 and doc["ingredients"][2]["unit"] == "l", doc["ingredients"]
    assert doc["steps"][0] == "Soffriggi la cipolla.", doc["steps"]
    shot(page, "6-salvata")

    tall = SHOTS / "tall.png"
    make_png(tall, 400, 1600)
    shots = open_page(browser, hash_="#importa")
    expect(shots.locator("#imp-files")).to_be_attached(timeout=5000)
    shots.set_input_files("#imp-files", str(tall))
    expect(shots.locator(".thumb")).to_have_count(1)
    shots.click("[data-act='transcribe']")
    expect(shots.locator("h1.r-title")).to_have_text("Vellutata di zucca", timeout=8000)
    n = shots.evaluate("window.__lastImages")
    assert n == 3, f"expected 3 tiles for a 400x1600 screenshot, got {n}"

    link = open_page(browser, hash_="#importa")
    expect(link.locator("#imp-text")).to_be_visible(timeout=5000)
    link.fill("#imp-text", "https://www.tiktok.com/@chef/video/123")
    link.click("[data-act='transcribe']")
    expect(link.locator("#imp-err")).to_contain_text("link")
    assert link.evaluate("window.__lastPrompt === undefined"), "a bare link must not reach Gemini"

    bad = open_page(browser, hash_="#importa", opts={"sampleReply": {"error": "Non vedo una ricetta."}})
    expect(bad.locator("#imp-text")).to_be_visible(timeout=5000)
    bad.fill("#imp-text", "ciao")
    bad.click("[data-act='transcribe']")
    expect(bad.locator("#imp-err")).to_contain_text("Non vedo una ricetta.")
    expect(bad.locator("#imp-text")).to_have_value("ciao")

    lim = open_page(browser, hash_="#importa", opts={"sampleError": {"code": "rate_limited", "reason": "usage_limit", "message": "x"}})
    expect(lim.locator("#imp-text")).to_be_visible(timeout=5000)
    lim.fill("#imp-text", "pasta")
    lim.click("[data-act='transcribe']")
    expect(lim.locator("#imp-err")).to_contain_text("trascrizioni gratuite di oggi")

    off = open_page(browser, hash_="#importa", opts={"noSample": True})
    expect(off.locator(".imp-off")).to_contain_text("non è disponibile", timeout=5000)
    expect(off.locator(".imp-off a[href='#nuova']")).to_be_visible()


def stored_plan(page, offset_weeks=0):
    return json.loads(page.evaluate(
        "JSON.stringify(window.__mockStore.get('piani/' + MestoloLogic.addDays(MestoloLogic.mondayOf(new Date()), %d)) || null)" % (7 * offset_weeks)))


def task7(browser):
    page = open_page(browser, hash_="#piano")
    days = page.locator("#plan .day")
    expect(days).to_have_count(7, timeout=5000)
    days.nth(0).click()
    expect(page.locator(".meal[data-meal='cena'] .pitem")).to_contain_text("Spaghetti alla carbonara")
    expect(page.locator(".day-k")).to_contain_text("780")
    days.nth(1).click()
    expect(page.locator(".day-k")).to_contain_text("830")
    days.nth(2).click()
    expect(page.locator(".meal[data-meal='cena'] .gone")).to_be_visible()
    page.click(".meal[data-meal='cena'] [data-act='plan-del']")
    expect(page.locator(".meal[data-meal='cena'] .pitem")).to_have_count(0)
    page.click(".meal[data-meal='cena'] [data-act='plan-add']")
    expect(page.locator(".pick button")).to_have_count(4)
    page.fill("#pick-q", "torta")
    expect(page.locator(".pick button")).to_have_count(1)
    page.click(".pick button")
    item = page.locator(".meal[data-meal='cena'] .pitem")
    expect(item).to_contain_text("Torta di mele della nonna")
    expect(item.locator("output")).to_have_text("8")
    item.locator("[data-act='plan-plus']").click()
    expect(item.locator("output")).to_have_text("9")
    shot(page, "7-piano")
    wed = page.evaluate("MestoloLogic.weekDays(MestoloLogic.mondayOf(new Date()))[2]")
    page.wait_for_timeout(300)
    items = stored_plan(page)["items"]
    torta = [i for i in items if i["recipeId"] == "rtorta3"]
    assert len(torta) == 1 and torta[0]["servings"] == 9 and torta[0]["day"] == wed and torta[0]["meal"] == "cena", torta
    assert not any(i["recipeId"] == "rgone" for i in items), items
    page.click("[data-act='week-next']")
    expect(page.locator("#plan .pitem")).to_have_count(0)
    expect(page.locator("[data-act='week-today']")).to_be_visible()
    page.click("[data-act='week-today']")
    expect(page.locator("[data-act='week-today']")).to_have_count(0)

    d = open_page(browser, hash_="#r-rceci2")
    expect(d.locator("h1.r-title")).to_have_text("Pasta e ceci", timeout=5000)
    d.click("[data-act='add-plan']")
    expect(d.locator(".sheet-h")).to_contain_text("Aggiungi al piano")
    d.locator(".sheet-days .day").nth(4).click()
    d.click(".meals button[data-meal='pranzo']")
    d.click("[data-act='sh-next']")
    d.locator(".sheet-days .day").nth(4).click()
    shot(d, "7-aggiungi")
    d.click("[data-act='plan-confirm']")
    expect(d.locator("#toast")).to_contain_text("Aggiunta al piano")
    d.wait_for_timeout(300)
    nxt = stored_plan(d, 1)["items"]
    fri = d.evaluate("MestoloLogic.weekDays(MestoloLogic.addDays(MestoloLogic.mondayOf(new Date()), 7))[4]")
    assert any(i["recipeId"] == "rceci2" and i["day"] == fri and i["meal"] == "pranzo" and i["servings"] == 2 for i in nxt), nxt


def task8(browser):
    page = open_page(browser, hash_="#spesa")
    row = lambda t: page.locator(".g-row").filter(has=page.locator(".nm", has_text=re.compile("^" + re.escape(t), re.I)))
    expect(row("spaghetti")).to_contain_text("180 g", timeout=5000)
    expect(row("olio extravergine")).to_contain_text("2 cucchiai")
    expect(row("latte")).to_contain_text("400 ml")
    expect(row("pepe nero")).to_contain_text("q.b.")
    row("spaghetti").locator("[data-act='g-check']").click()
    expect(page.locator(".g-row.done", has_text="spaghetti")).to_have_count(1)
    page.fill("#g-new", "carta forno")
    page.press("#g-new", "Enter")
    expect(page.locator(".g-row.extra", has_text="carta forno")).to_have_count(1)
    page.wait_for_timeout(800)
    stored = json.loads(page.evaluate("JSON.stringify(window.__mockStore.get('spesa/' + MestoloLogic.mondayOf(new Date())))"))
    assert stored["checked"].get("spaghetti|g") is True, stored
    assert [e["text"] for e in stored["extras"]] == ["carta forno"], stored
    shot(page, "8-spesa")
    page.click(".seg button[data-group='ricetta']")
    expect(page.locator(".g-group h3", has_text="Spaghetti alla carbonara")).to_be_visible()
    expect(page.locator(".g-row.done", has_text="spaghetti")).to_have_count(1)
    shot(page, "8-spesa-ricetta")
    page.click(".seg button[data-group='reparto']")
    page.click("[data-act='g-copy']")
    done = page.locator("#toast:has-text('copiata'), .copybox").first
    expect(done).to_be_visible()
    if page.locator(".copybox").count():
        text = page.locator(".copybox").input_value()
        assert text.startswith("Lista della spesa"), text
        assert "carta forno" in text and "spaghetti" not in text, text
        page.click("#sheet [data-act='close-sheet'] >> nth=-1")
    page.click("[data-act='g-reset']")
    expect(page.locator(".g-row.done")).to_have_count(0)

    empty = open_page(browser, opts={"empty": True}, hash_="#spesa")
    expect(empty.locator(".empty")).to_contain_text("piano", timeout=5000)


def task9(browser):
    page = open_page(browser, hash_="#r-rtorta3")
    groups = page.locator(".ing-group")
    expect(groups).to_have_count(2, timeout=5000)
    expect(groups.nth(0).locator("h3")).to_have_text("Per l'impasto")
    expect(groups.nth(1).locator("h3")).to_have_text("Per la copertura")
    expect(groups.nth(1).locator(".ing-row")).to_have_count(2)
    expect(groups.nth(1)).to_contain_text("zucchero di canna")
    expect(page.locator(".ing-row small", has_text="per la copertura")).to_have_count(0)
    shot(page, "9-gruppi")
    page.click("[data-act='edit']")
    blocks = page.locator(".ed-group")
    expect(blocks).to_have_count(2)
    expect(blocks.nth(1).locator(".ed-group-name")).to_have_value("Per la copertura")
    expect(blocks.nth(1).locator(".ed-ing")).to_have_count(2)
    page.click("[data-act='group-add']")
    expect(blocks).to_have_count(3)
    blocks.nth(2).locator(".ed-group-name").fill("Per servire")
    blocks.nth(2).locator(".ed-name").fill("zucchero a velo")
    blocks.nth(0).locator("[data-act='ing-add']").click()
    expect(blocks.nth(0).locator(".ed-ing")).to_have_count(4)
    blocks.nth(0).locator(".ed-ing").nth(3).locator(".ed-name").fill("lievito")
    shot(page, "9-modifica")
    page.click("[data-act='save']")
    expect(page.locator(".ing-group")).to_have_count(3)
    data = json.loads(page.evaluate("JSON.stringify(window.__mockStore.get('ricette/rtorta3'))"))
    by = {i["name"]: i for i in data["ingredients"]}
    assert by["zucchero di canna"]["group"] == "Per la copertura" and by["zucchero di canna"]["note"] == "", by["zucchero di canna"]
    assert by["zucchero a velo"]["group"] == "Per servire", by["zucchero a velo"]
    assert by["lievito"]["group"] == "Per l'impasto", by["lievito"]
    assert [i["name"] for i in data["ingredients"]][:4] == ["farina 00", "zucchero", "uova", "lievito"], data["ingredients"]
    page.click("[data-act='edit']")
    page.locator(".ed-group").nth(2).locator("[data-act='group-del']").click()
    expect(page.locator(".ed-group")).to_have_count(2)
    page.click("[data-act='save']")
    expect(page.locator(".ing-group")).to_have_count(2)


def task10(browser):
    page = open_page(browser)
    expect(page.locator(".card")).to_have_count(4, timeout=5000)
    expect(page.locator(".chip[data-course='']")).to_contain_text("4")
    expect(page.locator(".chip[data-course='Primo']")).to_contain_text("2")
    expect(page.locator(".chip[data-course='Dolce']")).to_contain_text("1")
    expect(page.locator(".chip[data-act='fav-chip']")).to_contain_text("1")
    page.fill("#search", "francioni")
    expect(page.locator(".card")).to_have_count(2)
    page.fill("#search", "")
    shot(page, "10-filtri")
    expect(page.locator("#tabs a")).to_have_count(5)
    page.click("#tabs a[data-tab='autori']")
    folders = page.locator(".author")
    expect(folders).to_have_count(3)
    expect(folders.nth(0)).to_contain_text("Simone Francioni")
    expect(folders.nth(0)).to_contain_text("2 ricette")
    expect(folders.nth(1)).to_contain_text("Nonna Pina")
    expect(folders.nth(2)).to_contain_text("Senza autore")
    shot(page, "10-autori")
    folders.nth(0).click()
    expect(page.locator("h1")).to_have_text("Simone Francioni")
    expect(page.locator(".card")).to_have_count(2)
    page.click("[data-act='author-rename']")
    page.fill("#rename-author", "Simone Francioni Chef")
    page.click("[data-act='author-rename-save']")
    expect(page.locator("h1")).to_have_text("Simone Francioni Chef")
    page.wait_for_timeout(400)
    a1 = json.loads(page.evaluate("JSON.stringify(window.__mockStore.get('ricette/rcarbonara1'))"))["author"]
    a2 = json.loads(page.evaluate("JSON.stringify(window.__mockStore.get('ricette/rceci2'))"))["author"]
    assert a1 == a2 == "Simone Francioni Chef", (a1, a2)
    shot(page, "10-cartella")
    page.locator(".card").nth(0).click()
    expect(page.locator(".by a")).to_contain_text("Simone Francioni Chef")
    page.click(".by a")
    expect(page.locator("h1")).to_have_text("Simone Francioni Chef")
    page.click("[data-act='go-authors']")
    expect(page.locator(".author")).to_have_count(3)

    d = open_page(browser, hash_="#modifica-rtorta3")
    expect(d.locator("#ed-author")).to_have_value("Nonna Pina", timeout=5000)
    d.fill("#ed-author", "Nonna Pina Rossi")
    d.click("[data-act='save']")
    expect(d.locator(".by a")).to_contain_text("Nonna Pina Rossi")

    imp = open_page(browser, hash_="#importa")
    expect(imp.locator("#imp-author")).to_be_visible(timeout=5000)
    imp.fill("#imp-text", "zuppa")
    imp.fill("#imp-author", "Mario Rossi")
    imp.click("[data-act='transcribe']")
    expect(imp.locator(".by a")).to_contain_text("Mario Rossi", timeout=5000)
    imp2 = open_page(browser, hash_="#importa")
    expect(imp2.locator("#imp-text")).to_be_visible(timeout=5000)
    imp2.fill("#imp-text", "zuppa")
    imp2.click("[data-act='transcribe']")
    expect(imp2.locator(".by a")).to_contain_text("Chef Pinco", timeout=5000)

    ro = open_page(browser, opts={"readOnly": True}, hash_="#autore-nonnapina")
    expect(ro.locator("h1")).to_have_text("Nonna Pina", timeout=5000)
    expect(ro.locator("[data-act='author-rename']")).to_have_count(0)


def task11(browser):
    page = open_page(browser)
    card = page.locator(".card", has_text="Spaghetti alla carbonara")
    expect(card.locator(".t-prep")).to_contain_text("10 min", timeout=5000)
    expect(card.locator(".t-cook")).to_contain_text("12 min")
    expect(card.locator(".t-kcal")).to_contain_text("780 kcal")
    expect(card.locator(".t-prep use")).to_have_attribute("href", "#i-knife")
    expect(card.locator(".t-cook use")).to_have_attribute("href", "#i-pot")
    expect(card.locator(".t-kcal use")).to_have_attribute("href", "#i-flame")
    shot(page, "11-schede")
    card.click()
    expect(page.locator(".facts .t-prep")).to_contain_text("Preparazione 10 min")
    expect(page.locator(".facts .t-cook")).to_contain_text("Cottura 12 min")
    expect(page.locator(".facts .t-prep use")).to_have_attribute("href", "#i-knife")
    expect(page.locator(".facts .t-cook use")).to_have_attribute("href", "#i-pot")
    shot(page, "11-dettaglio")

    ed = open_page(browser, hash_="#modifica-rporridge4")
    expect(ed.locator("#ed-prep")).to_have_value("2", timeout=5000)
    ed.fill("#ed-prep", "")
    ed.click("[data-act='save']")
    expect(ed.locator("h1.r-title")).to_have_text("Porridge alla cannella")
    expect(ed.locator(".facts .t-prep")).to_have_count(0)
    expect(ed.locator(".facts .t-cook")).to_contain_text("Cottura 5 min")
    ed.click("[data-act='back']")
    porr = ed.locator(".card", has_text="Porridge")
    expect(porr.locator(".t-cook")).to_contain_text("5 min")
    expect(porr.locator(".t-prep b")).to_have_text("–")

    plan = open_page(browser, hash_="#piano")
    expect(plan.locator("#plan .day")).to_have_count(7, timeout=5000)
    plan.locator(".meal[data-meal='spuntino'] [data-act='plan-add']").click()
    expect(plan.locator(".pick button", has_text="carbonara").locator(".t-prep")).to_contain_text("10 min")


def assert_quadrants(card):
    """2x2 grid of equal cells: preparation | ingredients on top, cooking | calories below."""
    box = lambda cls: card.locator(".stats ." + cls).evaluate("e => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; }")
    prep, ingr, cook, kcal = box("t-prep"), box("t-ingr"), box("t-cook"), box("t-kcal")
    near = lambda a, b: abs(a - b) <= 1.5
    assert near(prep[1], ingr[1]) and near(cook[1], kcal[1]) and cook[1] > prep[1] + 10, f"rows wrong: {prep, ingr, cook, kcal}"
    assert near(prep[0], cook[0]) and near(ingr[0], kcal[0]) and ingr[0] > prep[0] + 10, f"columns wrong: {prep, ingr, cook, kcal}"
    assert all(near(b[2], prep[2]) and near(b[3], prep[3]) for b in (ingr, cook, kcal)), f"unequal cells: {prep, ingr, cook, kcal}"


def task12(browser):
    page = open_page(browser, w=360, h=780)
    card = page.locator(".card", has_text="Spaghetti alla carbonara")
    cells = card.locator(".stats .st")
    expect(cells).to_have_count(4, timeout=5000)
    classes = [cells.nth(i).get_attribute("class").split()[1] for i in range(4)]
    assert classes == ["t-prep", "t-cook", "t-ingr", "t-kcal"], classes
    expect(card.locator(".t-cook b")).to_have_text("12'")
    expect(card.locator(".t-prep b")).to_have_text("10'")
    expect(card.locator(".t-ingr b")).to_have_text("5")
    expect(card.locator(".t-kcal b")).to_have_text("780")
    assert_quadrants(card)
    over = page.evaluate("[...document.querySelectorAll('.st b, .st small')].filter(e => e.scrollWidth > e.clientWidth + 1).length")
    assert over == 0, f"{over} stat texts overflow at 360px"
    assert page.evaluate("document.documentElement.scrollWidth") <= 360
    tops = page.evaluate("[...document.querySelectorAll('.card')].slice(0, 2).map(c => Math.round(c.querySelector('.stats').getBoundingClientRect().bottom))")
    assert tops[0] == tops[1], f"stats rows not aligned in the first row: {tops}"
    shot(page, "12-schede-360")

    ed = open_page(browser, hash_="#modifica-rceci2")
    expect(ed.locator("#ed-cook")).to_have_value("25", timeout=5000)
    ed.fill("#ed-cook", "")
    ed.fill("#ed-prep", "65")
    ed.click("[data-act='save']")
    expect(ed.locator("h1.r-title")).to_have_text("Pasta e ceci")
    ed.click("[data-act='back']")
    ceci_card = ed.locator(".card", has_text="Pasta e ceci")
    ceci = ceci_card.locator(".stats .st")
    expect(ceci).to_have_count(4)
    expect(ceci_card.locator(".t-cook b")).to_have_text("–")
    expect(ceci_card.locator(".t-prep b")).to_have_text("1h05")
    assert_quadrants(ceci_card)
    shot(ed, "12-dato-mancante")
    dark = open_page(browser, scheme="dark")
    expect(dark.locator(".card .stats").first).to_be_visible(timeout=5000)
    shot(dark, "12-schede-scuro")

    slow = open_page(browser, hash_="#piano", opts={"slowMs": 1500})
    expect(slow.locator("#plan .day")).to_have_count(7, timeout=5000)
    slow.locator(".meal[data-meal='spuntino'] [data-act='plan-add']").click()
    expect(slow.locator("#pick")).to_contain_text("caricando")
    expect(slow.locator(".pick button")).to_have_count(4, timeout=5000)


def hue_sat(rgb):
    import colorsys
    nums = [int(x) for x in re.findall(r"\d+", rgb)[:3]]
    h, l, s = colorsys.rgb_to_hls(*(n / 255 for n in nums))
    return h * 360, s


def task13(browser):
    page = open_page(browser)
    expect(page.locator(".card")).to_have_count(4, timeout=5000)
    expect(page.locator(".band h1")).to_have_text("Ricettario")
    sections = {"ricette": "#ricette", "autori": "#autori", "importa": "#importa", "piano": "#piano", "spesa": "#spesa"}
    hues = {}
    for sec, h in sections.items():
        page.evaluate("h => { location.hash = h }", h)
        expect(page.locator("body")).to_have_attribute("data-sec", sec)
        expect(page.locator("#appbar")).to_contain_text("Mestolo")
        band = page.locator(".band").first
        expect(band).to_be_visible()
        band_bg = band.evaluate("e => getComputedStyle(e).backgroundColor")
        tab_color = page.locator("#tabs a[data-tab='" + sec + "']").evaluate("e => getComputedStyle(e).color")
        bar_bg = page.locator("#appbar").evaluate("e => getComputedStyle(e).backgroundColor")
        assert bar_bg == band_bg, (sec, bar_bg, band_bg)
        (hb, sb), (ht, st) = hue_sat(band_bg), hue_sat(tab_color)
        if sec == "importa":
            assert sb < 0.25 and st < 0.25, (sec, band_bg, tab_color)
        else:
            d = min(abs(hb - ht), 360 - abs(hb - ht))
            assert sb > 0.3 and st > 0.3 and d < 15, (sec, band_bg, tab_color)
            hues[sec] = hb
        shot(page, "13-" + sec)
    names = list(hues)
    for i in range(len(names)):
        for j in range(i + 1, len(names)):
            d = min(abs(hues[names[i]] - hues[names[j]]), 360 - abs(hues[names[i]] - hues[names[j]]))
            assert d > 30, (names[i], names[j], hues)
    page.evaluate("location.hash = 'r-rcarbonara1'")
    expect(page.locator("h1.r-title")).to_have_text("Spaghetti alla carbonara")
    expect(page.locator("body")).to_have_attribute("data-sec", "ricette")
    expect(page.locator("#appbar")).to_contain_text("Mestolo")
    shot(page, "13-ricetta")
    page.evaluate("location.hash = 'modifica-rcarbonara1'")
    expect(page.locator("#ed-title")).to_be_visible()
    expect(page.locator("#appbar")).to_contain_text("Mestolo")
    page.evaluate("location.hash = 'autore-nonnapina'")
    expect(page.locator("body")).to_have_attribute("data-sec", "autori")
    expect(page.locator(".band h1")).to_have_text("Nonna Pina")
    shot(page, "13-autore")
    dark = open_page(browser, scheme="dark", hash_="#piano")
    expect(dark.locator("#plan .day")).to_have_count(7, timeout=5000)
    shot(dark, "13-piano-scuro")


TASKS = {"5": task5, "6": task6, "7": task7, "8": task8, "9": task9, "10": task10, "11": task11, "12": task12, "13": task13}


def task_gemini(browser):
    cases = [
        ({"code": "no_key"}, "Per trascrivere serve la chiave di Gemini"),
        ({"code": "rate_limited", "reason": "usage_limit"}, "Hai finito le trascrizioni gratuite di oggi"),
        ({"code": "bad_key"}, "La chiave di Gemini non è valida"),
        ({"code": "busy"}, "Gemini è sovraccarico"),
    ]
    for err, msg in cases:
        page = open_page(browser, hash_="#importa", opts={"sampleError": err})
        expect(page.locator("#imp-text")).to_be_visible(timeout=5000)
        page.fill("#imp-text", "Pasta al pomodoro: 200 g di spaghetti, 300 g di pomodoro. Cuoci e condisci.")
        page.click("[data-act='transcribe']")
        expect(page.locator("#imp-err")).to_contain_text(msg, timeout=5000)
        expect(page.locator("#imp-text")).to_have_value(re.compile("Pasta al pomodoro"))
        if err["code"] in ("no_key", "bad_key"):
            expect(page.locator("#imp-err a[href='#impostazioni']")).to_have_count(1)
        page.context.close()
    s = open_page(browser, hash_="#impostazioni")
    expect(s.locator("#set-key")).to_be_visible(timeout=5000)
    s.fill("#set-key", " CHIAVE-DI-PROVA ")
    s.fill("#set-model", "gemini-flash-latest")
    s.click("[data-act='settings-save']")
    assert s.evaluate("localStorage.getItem('gemini-key')") == "CHIAVE-DI-PROVA"
    assert s.evaluate("localStorage.getItem('gemini-model')") == "gemini-flash-latest"
    s.click("[data-act='key-test']")
    expect(s.locator("#set-out")).to_contain_text("La chiave funziona", timeout=5000)
    shot(s, "gemini-impostazioni")
    s.context.close()
    page = open_page(browser)
    expect(page.locator(".card")).to_have_count(4, timeout=5000)
    page.click("#appbar a[href='#impostazioni']")
    expect(page.locator("h1", has_text="Impostazioni")).to_be_visible()
    page.context.close()


TASKS["gemini"] = task_gemini


def main():
    wanted = sys.argv[1:] or list(TASKS)
    with sync_playwright() as p:
        browser = p.chromium.launch()
        for t in wanted:
            TASKS[t](browser)
            print(f"task {t}: ok")
        browser.close()
    if errors:
        print("console errors:", *errors, sep="\n  ")
        sys.exit(1)
    print("no console errors")


if __name__ == "__main__":
    main()
