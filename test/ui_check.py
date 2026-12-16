"""Smoke test of dist/index.html in headless Chromium with a mocked runtime.

Usage: python3 test/ui_check.py [task ...]   (default: every task)
Screenshots go to test/shots/.
"""
import base64
import io
import json
import pathlib
import re
import struct
import sys
import zlib

from playwright.sync_api import expect, sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
URL = (ROOT / "dist" / "index.html").as_uri()
MOCK = (ROOT / "test" / "mock-runtime.js").read_text()
SHOTS = ROOT / "test" / "shots"
SHOTS.mkdir(exist_ok=True)
errors = []


def open_page(browser, w=390, h=844, scheme="light", opts=None, hash_="", init=""):
    ctx = browser.new_context(viewport={"width": w, "height": h}, color_scheme=scheme, device_scale_factor=2)
    page = ctx.new_page()
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" and "fonts.g" not in m.text and "ERR_" not in m.text else None)
    page.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))
    page.route(re.compile(r"https://fonts\.(googleapis|gstatic)\.com/.*"), lambda r: r.abort())
    page.add_init_script("window.__MOCK = " + json.dumps(opts or {}) + ";")
    page.add_init_script(MOCK)
    if init:
        page.add_init_script(init)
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
    open_edit(page)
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


CLAUDE = {
    "mestolo": 1, "title": "Vellutata di zucca", "author": "Chef Pinco", "course": "Primo", "servings": 2, "prepMin": 15, "cookMin": 30,
    "ingredients": [
        {"qty": 500, "unit": "g", "name": "zucca", "note": "a cubetti", "aisle": "Frutta e verdura", "group": "",
         "grams": 500, "eaten": 1, "per100": {"kcal": 26, "protein": 1, "carbs": 6.5, "fat": 0.1}},
        {"qty": 1, "unit": "", "name": "cipolla", "note": "", "aisle": "Frutta e verdura", "group": "",
         "grams": 100, "eaten": 1, "per100": {"kcal": 40, "protein": 1, "carbs": 9, "fat": 0.1}},
        {"qty": 2, "unit": "cucchiaio", "name": "olio extravergine", "note": "", "aisle": "Dispensa", "group": "",
         "grams": 20, "eaten": 1, "per100": {"kcal": 884, "protein": 0, "carbs": 0, "fat": 100}},
    ],
    "steps": ["1. Soffriggi la cipolla nell'olio.", "2. Aggiungi la zucca e cuoci circa 30 minuti.", "3. Frulla."],
    "nutrition": {"kcal": 999, "protein": 1, "carbs": 1, "fat": 1}, "notes": "",
}
# Claude's whole answer as the Copy button gives it: a few words around the json block.
CLAUDE_TEXT = "Ecco la ricetta per Mestolo:\n```json\n" + json.dumps(CLAUDE, ensure_ascii=False) + "\n```\nBuon appetito!"


def stored_titled(page, title):
    return json.loads(page.evaluate(
        "JSON.stringify([...window.__mockStore.entries()].filter(([k, v]) => k.startsWith('ricette/') && v.title === %s))" % json.dumps(title)))


def task6(browser):
    page = open_page(browser, hash_="#importa")
    expect(page.locator("[data-act='imp-paste']")).to_be_visible(timeout=5000)
    expect(page.locator("#imp-text")).to_be_visible()
    expect(page.locator("#imp-files")).to_have_count(0)
    expect(page.locator("#imp-author")).to_have_count(0)
    shot(page, "6-importa")
    # the box: empty, any text, a link, Claude's own error
    page.click("[data-act='imp-save']")
    expect(page.locator("#imp-err")).to_contain_text("Incolla prima la risposta di Claude")
    for junk in ("VELLUTATA DI ZUCCA\n800 g zucca, 1 cipolla. Frulla tutto. #autunno", "https://www.instagram.com/p/abc123/"):
        page.fill("#imp-text", junk)
        page.click("[data-act='imp-save']")
        expect(page.locator("#imp-err")).to_contain_text("Non trovo una ricetta di Claude")
        expect(page.locator("#imp-text")).to_have_value(junk)
    page.fill("#imp-text", '```json\n{"mestolo": 1, "error": "Non vedo una ricetta."}\n```')
    page.click("[data-act='imp-save']")
    expect(page.locator("#imp-err")).to_contain_text("Non vedo una ricetta.")
    # what is typed in the box survives a trip to another page
    page.fill("#imp-text", "bozza")
    page.evaluate("location.hash = '#ricette'")
    expect(page.locator(".card").first).to_be_visible(timeout=5000)
    page.evaluate("location.hash = '#importa'")
    expect(page.locator("#imp-text")).to_have_value("bozza", timeout=5000)
    # Claude's answer pasted in the box is saved as it is
    page.fill("#imp-text", CLAUDE_TEXT)
    page.click("[data-act='imp-save']")
    expect(page.locator("h1.r-title")).to_have_text("Vellutata di zucca", timeout=5000)
    expect(page.locator("#toast")).to_contain_text("Ricetta salvata")
    expect(page.get_by_text("Trascritta con Claude")).to_be_visible()
    entries = stored_titled(page, "Vellutata di zucca")
    assert len(entries) == 1, entries
    path, doc = entries[0]
    assert re.match(r"^ricette/r[a-z0-9]+$", path), path
    assert doc["source"] == "claude" and doc["author"] == "Chef Pinco" and doc["course"] == "Primo", doc
    assert doc["nutritionSource"] == "calcolate" and doc["steps"][0] == "Soffriggi la cipolla nell'olio.", doc
    shot(page, "6-salvata")
    page.evaluate("location.hash = '#importa'")
    expect(page.locator("#imp-text")).to_have_value("", timeout=5000)

    # the button reads the clipboard, and two quick taps save one recipe
    clip = open_page(browser, hash_="#importa", opts={"clip": {"text": CLAUDE_TEXT.replace("Vellutata di zucca", "Vellutata dagli appunti")}})
    expect(clip.locator("[data-act='imp-paste']")).to_be_visible(timeout=5000)
    clip.dblclick("[data-act='imp-paste']")
    expect(clip.locator("h1.r-title")).to_have_text("Vellutata dagli appunti", timeout=5000)
    clip.wait_for_timeout(300)
    assert len(stored_titled(clip, "Vellutata dagli appunti")) == 1
    # the same answer again (a clipboard nobody refreshed) asks before saving a copy
    clip.evaluate("location.hash = '#importa'")
    expect(clip.locator("[data-act='imp-paste']")).to_be_visible(timeout=5000)
    clip.click("[data-act='imp-paste']")
    expect(clip.locator(".sheet-q")).to_contain_text("già nel ricettario", timeout=5000)
    clip.click("[data-act='close-sheet']")
    clip.wait_for_timeout(300)
    assert len(stored_titled(clip, "Vellutata dagli appunti")) == 1
    clip.click("[data-act='imp-paste']")
    clip.click("[data-act='confirm-ok']")
    expect(clip.locator("h1.r-title")).to_have_text("Vellutata dagli appunti", timeout=5000)
    clip.wait_for_timeout(300)
    assert len(stored_titled(clip, "Vellutata dagli appunti")) == 2

    # clipboard blocked for good: the message says which button to use, and the big one saves the box too
    blk = open_page(browser, hash_="#importa", opts={"clip": {"deny": True}})
    expect(blk.locator("[data-act='imp-paste']")).to_be_visible(timeout=5000)
    blk.click("[data-act='imp-paste']")
    expect(blk.locator("#imp-err")).to_contain_text("poi tocca Salva la ricetta")
    blk.fill("#imp-text", CLAUDE_TEXT.replace("Vellutata di zucca", "Vellutata dal riquadro"))
    blk.click("[data-act='imp-paste']")
    expect(blk.locator("h1.r-title")).to_have_text("Vellutata dal riquadro", timeout=5000)

    # no permission, or no clipboard API at all: a clear message and the box ready for a long press
    for opt in ({"deny": True}, {"absent": True}):
        no = open_page(browser, hash_="#importa", opts={"clip": opt})
        expect(no.locator("[data-act='imp-paste']")).to_be_visible(timeout=5000)
        no.click("[data-act='imp-paste']")
        expect(no.locator("#imp-err")).to_contain_text("tieni premuto nel riquadro")
        expect(no.locator("#imp-text")).to_be_focused()

    empty = open_page(browser, hash_="#importa", opts={"clip": {"text": "  "}})
    expect(empty.locator("[data-act='imp-paste']")).to_be_visible(timeout=5000)
    empty.click("[data-act='imp-paste']")
    expect(empty.locator("#imp-err")).to_contain_text("Gli appunti sono vuoti")

    hollow = open_page(browser, hash_="#importa", opts={"clip": {"text": json.dumps({"mestolo": 1, "title": "Vuota"})}})
    expect(hollow.locator("[data-act='imp-paste']")).to_be_visible(timeout=5000)
    hollow.click("[data-act='imp-paste']")
    expect(hollow.locator("#imp-err")).to_contain_text("non ci sono ingredienti né passaggi")

    # read only: Importa is not reachable, the recipes show instead
    ro = open_page(browser, hash_="#importa", opts={"readOnly": True})
    expect(ro.locator(".card").first).to_be_visible(timeout=5000)
    expect(ro.locator("[data-act='imp-paste']")).to_have_count(0)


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
    open_edit(page)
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
    open_edit(page)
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

    imp = open_page(browser, hash_="#importa", opts={"clip": {"text": CLAUDE_TEXT.replace("Chef Pinco", "Mario Rossi")}})
    expect(imp.locator("[data-act='imp-paste']")).to_be_visible(timeout=5000)
    imp.click("[data-act='imp-paste']")
    expect(imp.locator(".by a")).to_contain_text("Mario Rossi", timeout=5000)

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
        # every section has its own colour, Importa included (8 December)
        d = min(abs(hb - ht), 360 - abs(hb - ht))
        assert sb > 0.3 and st > 0.3 and d < 15, (sec, band_bg, tab_color)
        hues[sec] = hb
        shot(page, "13-" + sec)
    # Impostazioni is light grey, with dark writing
    page.evaluate("location.hash = '#impostazioni'")
    expect(page.locator("body")).to_have_attribute("data-sec", "impostazioni")
    grey = page.locator(".band").first.evaluate("e => getComputedStyle(e).backgroundColor")
    nums = [int(x) for x in re.findall(r"\d+", grey)[:3]]
    assert max(nums) - min(nums) < 20 and min(nums) > 180, grey
    assert page.locator("#appbar").evaluate("e => getComputedStyle(e).backgroundColor") == grey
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


def task_settings(browser):
    s = open_page(browser, hash_="#impostazioni")
    expect(s.locator("#set-version")).to_be_visible(timeout=5000)
    # Gemini is back for the shares (14 December): key and bridge address, no model to type.
    expect(s.locator("h2", has_text="Importazione con Gemini")).to_be_visible()
    expect(s.locator("#set-key")).to_have_count(1)
    expect(s.locator("#set-model")).to_have_count(0)
    shot(s, "impostazioni")
    s.context.close()
    page = open_page(browser)
    expect(page.locator(".card")).to_have_count(4, timeout=5000)
    page.click("#appbar a[href='#impostazioni']")
    expect(page.locator("h1", has_text="Impostazioni")).to_be_visible()
    # a recipe transcribed before 8 December keeps its labels
    page.evaluate("location.hash = '#r-rcarbonara1'")
    expect(page.get_by_text("Trascritta da testo")).to_be_visible(timeout=5000)
    expect(page.locator(".nutri")).to_contain_text("stimate dall'IA")
    page.context.close()


TASKS["settings"] = task_settings


def rgb(hex_):
    return "rgb(%d, %d, %d)" % tuple(int(hex_[i:i + 2], 16) for i in (1, 3, 5))


THEME = 'meta[name="theme-color"]'
SAME_THEME = "(c) => [...document.querySelectorAll('meta[name=\"theme-color\"]')].every((m) => m.content === c)"


def task_colori(browser):
    """Android's status bar (theme-color) takes the band of each section; Importa is eggplant, Impostazioni light grey."""
    want = {
        "light": {"#ricette": "#cf3227", "#autori": "#2b7448", "#importa": "#6b3fa0", "#piano": "#f4c534", "#spesa": "#1f66c8", "#impostazioni": "#e6e1dc"},
        "dark": {"#ricette": "#8f231b", "#autori": "#1f5a39", "#importa": "#4a2a70", "#piano": "#b88a00", "#spesa": "#1d4b91", "#impostazioni": "#cfc8c2"},
    }
    for scheme, sections in want.items():
        page = open_page(browser, scheme=scheme)
        expect(page.locator(".card").first).to_be_visible(timeout=5000)
        assert page.locator(THEME).count() >= 1
        for h, color in sections.items():
            page.evaluate("(h) => { location.hash = h; }", h)
            page.wait_for_function(SAME_THEME, arg=color, timeout=3000)
            band = page.evaluate("getComputedStyle(document.querySelector('#appbar')).backgroundColor")
            assert band == rgb(color), (scheme, h, band, color)
        pill = page.evaluate("getComputedStyle(document.querySelector('#tabs a.tab-add .ic')).backgroundColor")
        assert pill == rgb(sections["#importa"]), (scheme, pill)
        # a recipe belongs to Ricette, an author's page to Autori
        page.evaluate("location.hash = '#r-rcarbonara1'")
        page.wait_for_function(SAME_THEME, arg=sections["#ricette"], timeout=3000)
        page.evaluate("location.hash = '#autore-nonnapina'")
        page.wait_for_function(SAME_THEME, arg=sections["#autori"], timeout=3000)
        if scheme == "light":
            # the phone switching to dark mode while the app is open
            page.emulate_media(color_scheme="dark")
            page.wait_for_function(SAME_THEME, arg=want["dark"]["#autori"], timeout=3000)
            page.emulate_media(color_scheme="light")
        for h in ("#importa", "#impostazioni"):
            page.evaluate("(h) => { location.hash = h; }", h)
            page.wait_for_timeout(300)
            shot(page, "colori-" + h[1:] + "-" + scheme)
        page.context.close()
    # the navigation bar at the bottom takes the manifest's theme_color, the same on every page: black
    manifest = json.loads((ROOT / "public" / "manifest.webmanifest").read_text())
    assert manifest["theme_color"] == "#1b1513", manifest["theme_color"]


TASKS["colori"] = task_colori


def task_cucina(browser):
    page = open_page(browser, hash_="#r-rtorta3")
    expect(page.locator("h1.r-title")).to_have_text("Torta di mele della nonna", timeout=5000)
    page.click("[data-act='cook']")
    expect(page).to_have_url(re.compile(r"#cucina-rtorta3$"))
    expect(page.locator("#tabs")).to_be_hidden()
    expect(page.locator("#appbar")).to_be_hidden()
    expect(page.locator(".cook-head")).to_contain_text("Torta di mele della nonna")
    # start screen: servings, the whole list by preparation, ticks
    expect(page.locator(".cook-serv output")).to_have_text("8 porzioni")
    rows = page.locator(".cook-list .cook-ing")
    expect(rows).to_have_count(5)
    expect(page.locator(".cook-list h3")).to_have_text(["Per l'impasto", "Per la copertura"])
    farina = rows.filter(has_text="farina 00")
    expect(farina).to_contain_text("250 g")
    farina.click()
    expect(farina).to_have_class(re.compile(r"\bon\b"))
    expect(page.locator(".cook-count")).to_have_text("Ingredienti")
    for _ in range(4):
        page.click("[data-act='cook-minus']")
    expect(page.locator(".cook-serv output")).to_have_text("4 porzioni")
    expect(farina).to_contain_text("125 g")
    shot(page, "cucina-inizio")
    page.click("[data-act='cook-start']")
    # step 1: what the step uses, in text order, for 4 servings
    expect(page.locator(".cook-count")).to_have_text("1 di 3")
    box = page.locator(".cook-box .cook-ing")
    expect(box.locator(".n")).to_have_text(["uova", "zucchero"])
    expect(box.filter(has_text="zucchero")).to_contain_text("75 g")
    # the step number sits between Indietro and Avanti
    prev, count, nxt = (page.locator(s).bounding_box() for s in ("[data-act='cook-prev']", ".cook-count", "[data-act='cook-next']"))
    assert prev["x"] + prev["width"] <= count["x"] and count["x"] + count["width"] <= nxt["x"], (prev, count, nxt)
    shot(page, "cucina-passaggio")
    page.click("[data-act='cook-next']")
    expect(page.locator(".cook-count")).to_have_text("2 di 3")
    expect(box.locator(".n")).to_have_text(["farina 00", "mele"])
    expect(box.filter(has_text="mele")).to_contain_text("a fette")
    page.click("[data-act='cook-next']")
    # last step: no ingredients, time and temperature marked, Avanti becomes Fine
    expect(page.locator(".cook-count")).to_have_text("3 di 3")
    expect(page.locator(".cook-box")).to_have_count(0)
    expect(page.locator(".cook-text mark")).to_have_text(["180 °C", "45 minuti"])
    expect(page.locator("[data-act='cook-next']")).to_have_text("Fine")
    page.click("[data-act='cook-prev']")
    expect(page.locator(".cook-count")).to_have_text("2 di 3")
    page.click("[data-act='cook-next']")
    page.click("[data-act='cook-next']")
    # Fine: back to the recipe, with the servings chosen while cooking
    expect(page).to_have_url(re.compile(r"#r-rtorta3$"))
    expect(page.locator("#tabs")).to_be_visible()
    expect(page.locator(".stepper output").first).to_have_text("4 porzioni")
    page.click("[data-act='cook']")
    expect(page.locator(".cook-count")).to_have_text("Ingredienti")
    page.click("[data-act='cook-close']")
    expect(page).to_have_url(re.compile(r"#r-rtorta3$"))
    # the status bar keeps the colour of the recipes
    tc = lambda: page.locator('meta[name="theme-color"]').first.get_attribute("content")
    page.goto(URL + "#ricette")
    ricette = tc()
    page.goto(URL + "#cucina-rtorta3")
    expect(page.locator(".cook-head")).to_be_visible()
    assert tc() == ricette, (tc(), ricette)
    page.context.close()
    # read-only: cooking still works
    ro = open_page(browser, opts={"readOnly": True}, hash_="#r-rtorta3")
    expect(ro.locator("[data-act='cook']")).to_be_visible(timeout=5000)
    expect(ro.locator("[data-act='edit']")).to_have_count(0)
    ro.context.close()
    # a recipe that does not exist, and one without steps
    gone = open_page(browser, hash_="#cucina-rnope")
    expect(gone.locator("h1")).to_have_text("Ricetta non trovata", timeout=5000)
    gone.goto(URL + "#nuova")
    gone.fill("#ed-title", "Insalata veloce")
    gone.click("[data-act='save']")
    expect(gone.locator("h1.r-title")).to_have_text("Insalata veloce")
    expect(gone.locator("[data-act='cook']")).to_have_count(0)
    gone.context.close()


TASKS["cucina"] = task_cucina

WAKE = """
window.__wl = [];
Object.defineProperty(navigator, "wakeLock", { configurable: true, value: { request: async (type) => {
  const s = new EventTarget(); s.released = false;
  s.release = async () => { if (s.released) return; s.released = true; window.__wl.push("release"); s.dispatchEvent(new Event("release")); };
  window.__wl.push(type); window.__lastLock = s; return s; } } });
"""


def task_cucina_ripresa(browser):
    page = open_page(browser, hash_="#r-rtorta3", init=WAKE)
    wl = lambda: page.evaluate("window.__wl")
    page.click("[data-act='cook']", timeout=5000)
    expect(page.locator(".cook-count")).to_have_text("Ingredienti")
    assert wl() == ["screen"], wl()
    # Chrome drops the lock while Mestolo is in the background: coming back asks again
    page.evaluate("window.__lastLock.release()")
    page.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
    page.wait_for_function("window.__wl.length === 3")
    assert wl() == ["screen", "release", "screen"], wl()
    page.click("[data-act='cook-start']")
    page.click("[data-act='cook-next']")
    expect(page.locator(".cook-count")).to_have_text("2 di 3")
    # Android closes Mestolo while a timer is set elsewhere: it reopens on the same step
    page.reload()
    expect(page.locator(".cook-count")).to_have_text("2 di 3", timeout=5000)
    # leaving lets the screen sleep; Cucina brings back the same step
    page.click("[data-act='cook-close']")
    page.wait_for_function("window.__wl.includes('release')")
    page.click("[data-act='cook']")
    expect(page.locator(".cook-count")).to_have_text("2 di 3")
    # reopening the app on the recipe list offers to resume
    page.goto(URL + "#ricette")
    page.reload()
    nag = page.locator("#cook-nag .nag")
    expect(nag).to_contain_text("Stai cucinando «Torta di mele della nonna»", timeout=5000)
    shot(page, "cucina-striscia")
    nag.locator("[data-act='cook-resume']").click()
    expect(page.locator(".cook-count")).to_have_text("2 di 3")
    # Fine forgets the cooking
    page.click("[data-act='cook-next']")
    page.click("[data-act='cook-next']")
    expect(page).to_have_url(re.compile(r"#r-rtorta3$"))
    page.goto(URL + "#ricette")
    page.reload()
    expect(page.locator(".card").first).to_be_visible(timeout=5000)
    expect(page.locator("#cook-nag .nag")).to_have_count(0)
    # so does the strip's ✕
    page.goto(URL + "#cucina-rtorta3")
    expect(page.locator(".cook-count")).to_have_text("Ingredienti", timeout=5000)
    page.goto(URL + "#ricette")
    page.reload()
    page.locator("#cook-nag [data-act='cook-dismiss']").click(timeout=5000)
    expect(page.locator("#cook-nag .nag")).to_have_count(0)
    page.reload()
    expect(page.locator(".card").first).to_be_visible(timeout=5000)
    expect(page.locator("#cook-nag .nag")).to_have_count(0)
    page.context.close()
    saved = "localStorage.setItem('mestolo-cucina', JSON.stringify(%s));"
    # older than 6 hours: no strip, and Cucina starts again from the list
    old = open_page(browser, hash_="#ricette", init=saved % "{id: 'rtorta3', step: 2, servings: 8, checked: [], at: Date.now() - 7 * 3600 * 1000}")
    expect(old.locator(".card").first).to_be_visible(timeout=5000)
    expect(old.locator("#cook-nag .nag")).to_have_count(0)
    old.goto(URL + "#cucina-rtorta3")
    expect(old.locator(".cook-count")).to_have_text("Ingredienti")
    old.context.close()
    # a saved step the recipe no longer has: the last one
    far = open_page(browser, hash_="#cucina-rtorta3", init=saved % "{id: 'rtorta3', step: 9, servings: 8, checked: [], at: Date.now()}")
    expect(far.locator(".cook-count")).to_have_text("3 di 3", timeout=5000)
    far.context.close()
    # a recipe deleted since: no strip
    lost = open_page(browser, hash_="#ricette", init=saved % "{id: 'rgone', step: 1, servings: 2, checked: [], at: Date.now()}")
    expect(lost.locator(".card").first).to_be_visible(timeout=5000)
    expect(lost.locator("#cook-nag .nag")).to_have_count(0)
    lost.context.close()
    # a phone without the screen lock, or one that refuses it: cooking works, no console errors
    for init in (
        "Object.defineProperty(navigator, 'wakeLock', {configurable: true, value: undefined});",
        "Object.defineProperty(navigator, 'wakeLock', {configurable: true, value: {request: async () => { throw new DOMException('no', 'NotAllowedError'); }}});",
    ):
        p = open_page(browser, hash_="#cucina-rtorta3", init=init)
        p.click("[data-act='cook-start']", timeout=5000)
        expect(p.locator(".cook-count")).to_have_text("1 di 3")
        p.context.close()


TASKS["cucina-ripresa"] = task_cucina_ripresa


DUBBIO = {"rdubbio": {
    "title": "Crostata di prova", "course": "Dolce", "servings": 6,
    "ingredients": [
        {"qty": 100, "unit": "g", "name": "zucchero", "note": "", "aisle": "Dispensa", "group": "Per la frolla"},
        {"qty": 30, "unit": "g", "name": "zucchero", "note": "", "aisle": "Dispensa", "group": "Per la copertura decorativa"},
        {"qty": 20, "unit": "g", "name": "zucchero", "note": "", "aisle": "Dispensa", "group": "Per la glassa"},
    ],
    "steps": ["Pesa lo zucchero."],
}}


def task_cucina_dosi(browser):
    # an uncertain dose: the name stays readable inside the box, one dose per line
    page = open_page(browser, opts={"extra": DUBBIO}, hash_="#cucina-rdubbio")
    page.click("[data-act='cook-start']", timeout=5000)
    box = page.locator(".cook-box")
    name = box.locator(".n")
    expect(name).to_have_text("zucchero")
    b, n = box.bounding_box(), name.bounding_box()
    assert n["width"] >= 60 and n["x"] >= b["x"] and n["x"] + n["width"] <= b["x"] + b["width"], (b, n)
    assert box.evaluate("e => e.scrollWidth <= e.clientWidth"), box.evaluate("e => [e.scrollWidth, e.clientWidth]")
    expect(box.locator(".q li")).to_have_text(["100 g per la frolla", "30 g per la copertura decorativa", "20 g per la glassa"])
    shot(page, "cucina-dosi")
    page.context.close()


def task_cucina_fine(browser):
    # «Fine», then Android back: cooking stays closed and nothing is saved
    page = open_page(browser, hash_="#ricette")
    page.click("text=Torta di mele della nonna", timeout=5000)
    page.click("[data-act='cook']")
    page.click("[data-act='cook-start']")
    for _ in range(3):
        page.click("[data-act='cook-next']")
    expect(page).to_have_url(re.compile(r"#r-rtorta3$"))
    page.go_back()
    expect(page).to_have_url(re.compile(r"#ricette$"))
    assert page.evaluate("localStorage.getItem('mestolo-cucina')") is None
    # ✕ does not leave the cooking behind the recipe either
    page.click("text=Torta di mele della nonna")
    page.click("[data-act='cook']")
    page.click("[data-act='cook-close']")
    expect(page).to_have_url(re.compile(r"#r-rtorta3$"))
    page.go_back()
    expect(page).to_have_url(re.compile(r"#ricette$"))
    page.context.close()


def task_cucina_porzioni(browser):
    # servings changed on the recipe page reach a cooking already started
    page = open_page(browser, hash_="#r-rtorta3")
    page.click("[data-act='cook']", timeout=5000)
    page.click("[data-act='cook-start']")
    page.click("[data-act='cook-close']")
    for _ in range(4):
        page.click("[data-act='serv-plus']")
    expect(page.locator(".stepper output").first).to_have_text("12 porzioni")
    page.click("[data-act='cook']")
    expect(page.locator(".cook-count")).to_have_text("1 di 3")
    expect(page.locator(".cook-box .cook-ing").filter(has_text="zucchero")).to_contain_text("225 g")
    # also after Android closed Mestolo: the saved cooking takes the new servings
    page.click("[data-act='cook-close']")
    page.reload()
    for _ in range(4):
        page.click("[data-act='serv-minus']", timeout=5000)
    expect(page.locator(".stepper output").first).to_have_text("4 porzioni")
    page.click("[data-act='cook']")
    expect(page.locator(".cook-box .cook-ing").filter(has_text="zucchero")).to_contain_text("75 g")
    page.context.close()


TASKS["cucina-dosi"] = task_cucina_dosi
TASKS["cucina-fine"] = task_cucina_fine
TASKS["cucina-porzioni"] = task_cucina_porzioni

VOTI = {
    "rvoto": {"title": "Zuppa di farro", "course": "Primo", "servings": 2, "rating": 3,
              "ingredients": [{"qty": 200, "unit": "g", "name": "farro", "note": "", "aisle": "Pasta, riso e cereali", "group": ""}],
              "steps": ["Cuoci il farro."]},
    "rstrana": {"title": "Insalata di finocchi", "course": "Contorno", "servings": 2, "rating": 7,
                "ingredients": [{"qty": 1, "unit": "", "name": "finocchio", "note": "", "aisle": "Frutta e verdura", "group": ""}],
                "steps": ["Affetta il finocchio."]},
}


def task_voto(browser):
    page = open_page(browser, hash_="#r-rtorta3", opts={"extra": VOTI})
    stars = page.locator(".d-body .stars")
    expect(stars).to_have_attribute("data-v", "0", timeout=5000)
    expect(stars.locator("button.star")).to_have_count(5)
    stars.locator("button.star").nth(3).click()
    expect(stars).to_have_attribute("data-v", "4")
    expect(stars.locator(".star.on")).to_have_count(4)
    shot(page, "voto-ricetta")
    # the card shows the rating on the photo, the other cards nothing
    page.goto(URL + "#ricette")
    card = page.locator(".card", has_text="Torta di mele della nonna")
    expect(card.locator(".rate-dot")).to_have_text("4")
    expect(page.locator(".card", has_text="Spaghetti alla carbonara").locator(".rate-dot")).to_have_count(0)
    expect(page.locator(".card", has_text="Insalata di finocchi").locator(".rate-dot")).to_have_count(0)
    shot(page, "voto-schede")
    # the same star again takes the rating away
    page.goto(URL + "#r-rtorta3")
    stars.locator("button.star").nth(3).click()
    expect(stars).to_have_attribute("data-v", "0")
    # Modifica keeps the rating
    stars.locator("button.star").nth(1).click()
    open_edit(page)
    page.click("[data-act='save']")
    expect(page.locator("h1.r-title")).to_have_text("Torta di mele della nonna")
    expect(stars).to_have_attribute("data-v", "2")
    # cooking: «Com'è venuta?» on the last step only
    page.goto(URL + "#cucina-rtorta3")
    page.click("[data-act='cook-start']")
    expect(page.locator(".cook-rate")).to_have_count(0)
    page.click("[data-act='cook-next']")
    page.click("[data-act='cook-next']")
    rate = page.locator(".cook-rate")
    expect(rate).to_contain_text("Com'è venuta?")
    rate.locator("button.star").nth(4).click()
    expect(rate.locator(".stars")).to_have_attribute("data-v", "5")
    shot(page, "voto-cucina")
    page.click("[data-act='cook-next']")
    expect(page).to_have_url(re.compile(r"#r-rtorta3$"))
    expect(stars).to_have_attribute("data-v", "5")
    # a rating that makes no sense counts as none
    page.goto(URL + "#r-rstrana")
    expect(stars).to_have_attribute("data-v", "0")
    # a recipe pasted from Claude starts without a rating
    page.goto(URL + "#importa")
    page.fill("#imp-text", '{"mestolo": 1, "title": "Riso in bianco", "rating": 5, "ingredients": [{"qty": 80, "unit": "g", "name": "riso"}], "steps": ["Lessa il riso."]}')
    page.click("[data-act='imp-save']")
    expect(page.locator("h1.r-title")).to_have_text("Riso in bianco")
    expect(stars).to_have_attribute("data-v", "0")
    page.context.close()
    # read-only: the rating shows but cannot be changed; no rating, no stars; no question in cooking
    ro = open_page(browser, hash_="#r-rvoto", opts={"readOnly": True, "extra": VOTI})
    rs = ro.locator(".d-body .stars")
    expect(rs).to_have_attribute("data-v", "3", timeout=5000)
    expect(rs).to_have_attribute("aria-label", "Voto: 3 su 5")
    expect(rs.locator("button")).to_have_count(0)
    ro.goto(URL + "#r-rtorta3")
    expect(ro.locator("h1.r-title")).to_have_text("Torta di mele della nonna")
    expect(ro.locator(".d-body .stars")).to_have_count(0)
    ro.goto(URL + "#cucina-rvoto")
    ro.click("[data-act='cook-start']")
    expect(ro.locator(".cook-count")).to_have_text("1 di 1")
    expect(ro.locator(".cook-rate")).to_have_count(0)
    ro.context.close()


TASKS["voto"] = task_voto


def task_ordine(browser):
    page = open_page(browser, hash_="#ricette", opts={"extra": VOTI})
    titles = lambda: page.locator(".card h3").all_inner_texts()
    sort = page.locator("#sort")
    expect(sort).to_contain_text("Ordina:", timeout=5000)
    expect(sort.locator(".chip.on")).to_have_text("Recenti")
    sort.locator(".chip", has_text="Voto").click()
    expect(page.locator(".card h3").first).to_have_text("Zuppa di farro")
    # the unrated follow by recenti; the impossible rating 7 counts as none
    assert titles()[:3] == ["Zuppa di farro", "Insalata di finocchi", "Spaghetti alla carbonara"], titles()
    shot(page, "ordine-voto")
    # the order holds inside a course
    page.locator("#chips .chip", has_text="Primo").click()
    expect(page.locator(".card h3")).to_have_text(["Zuppa di farro", "Spaghetti alla carbonara", "Pasta e ceci"])
    sort.locator(".chip", has_text="Nome").click()
    expect(page.locator(".card h3")).to_have_text(["Pasta e ceci", "Spaghetti alla carbonara", "Zuppa di farro"])
    # a rating changed while sorted by voto shows on the way back
    sort.locator(".chip", has_text="Voto").click()
    page.goto(URL + "#r-rceci2")
    page.locator(".d-body .stars button.star").nth(4).click()
    page.goto(URL + "#ricette")
    expect(page.locator(".card h3").first).to_have_text("Pasta e ceci")
    # the choice stays after closing the app
    sort.locator(".chip", has_text="Nome").click()
    page.reload()
    expect(page.locator("#sort .chip.on")).to_have_text("Nome", timeout=5000)
    expect(page.locator(".card h3").first).to_have_text("Insalata di finocchi")
    # an author's folder follows the same order
    page.goto(URL + "#autori")
    page.locator("a", has_text="Simone Francioni").first.click()
    expect(page.locator(".card h3")).to_have_text(["Pasta e ceci", "Spaghetti alla carbonara"])
    page.context.close()
    # a broken saved choice means Recenti
    odd = open_page(browser, hash_="#ricette", init="localStorage.setItem('mestolo-ordine', 'boh');")
    expect(odd.locator("#sort .chip.on")).to_have_text("Recenti", timeout=5000)
    odd.context.close()


TASKS["ordine"] = task_ordine

VALORI = {
    "rpomodoro": {"title": "Pasta al pomodoro", "course": "Primo", "servings": 2, "nutritionSource": "calcolate",
                  "ingredients": [{"qty": 160, "unit": "g", "name": "spaghetti", "note": "", "aisle": "Pasta, riso e cereali", "group": ""}],
                  "steps": ["Cuoci gli spaghetti."],
                  "nutrition": {"kcal": 450, "protein": 14, "carbs": 80, "fat": 8, "sugars": 9, "fiber": 6, "salt": 2.1}},
    "rbistecca": {"title": "Bistecca ai ferri", "course": "Secondo", "servings": 1, "nutritionSource": "calcolate",
                  "ingredients": [{"qty": 250, "unit": "g", "name": "bistecca", "note": "", "aisle": "Carne e pesce", "group": ""}],
                  "steps": ["Cuoci la bistecca sulla griglia."],
                  "nutrition": {"kcal": 300, "protein": 25, "carbs": 0, "fat": 20, "sugars": 0, "fiber": 0, "salt": 0.4}},
}
SALATA = {
    "mestolo": 1, "title": "Spaghetti aglio e olio", "author": "", "course": "Primo", "servings": 2, "prepMin": 5, "cookMin": 10,
    "ingredients": [
        {"qty": 200, "unit": "g", "name": "spaghetti", "note": "", "aisle": "Pasta, riso e cereali", "group": "",
         "grams": 200, "eaten": 1, "per100": {"kcal": 350, "protein": 12, "carbs": 70, "sugars": 3, "fat": 1.5, "fiber": 3, "salt": 0}},
        {"qty": 3, "unit": "cucchiaio", "name": "olio extravergine", "note": "", "aisle": "Spezie e condimenti", "group": "",
         "grams": 30, "eaten": 1, "per100": {"kcal": 884, "protein": 0, "carbs": 0, "sugars": 0, "fat": 100, "fiber": 0, "salt": 0}},
        {"qty": None, "unit": "", "name": "sale grosso", "note": "", "aisle": "Spezie e condimenti", "group": "",
         "grams": 22, "eaten": 0.1, "per100": {"kcal": 0, "protein": 0, "carbs": 0, "sugars": 0, "fat": 0, "fiber": 0, "salt": 100}},
    ],
    "steps": ["Lessa gli spaghetti in acqua con il sale grosso.", "Condisci con l'olio extravergine."],
    "nutrition": {"kcal": 999, "protein": 1, "carbs": 1, "sugars": 1, "fat": 1, "fiber": 1, "salt": 9}, "notes": "",
}


def task_valori(browser):
    page = open_page(browser, hash_="#r-rpomodoro", opts={"extra": VALORI})
    rows = page.locator(".nutri .macro")
    expect(rows).to_have_count(6, timeout=5000)
    want = [("Proteine", "14 g"), ("Carboidrati", "80 g"), ("di cui zuccheri", "9 g"), ("Grassi", "8 g"), ("Fibre", "6 g"), ("Sale", "2,1 g")]
    for i, (label, value) in enumerate(want):
        expect(rows.nth(i)).to_contain_text(label)
        expect(rows.nth(i).locator("b")).to_have_text(value)
    for i in (2, 4, 5):
        expect(rows.nth(i).locator(".bar")).to_have_count(0)
    # «di cui zuccheri» stays on one line, as tall as «Fibre»
    assert abs(rows.nth(2).bounding_box()["height"] - rows.nth(4).bounding_box()["height"]) < 2
    shot(page, "valori-ricetta")
    # a value the dish does not have shows as 0
    page.goto(URL + "#r-rbistecca")
    expect(rows.nth(2).locator("b")).to_have_text("0 g", timeout=5000)
    expect(rows.nth(4).locator("b")).to_have_text("0 g")
    expect(rows.nth(5).locator("b")).to_have_text("0,4 g")
    # Modifica shows the three values and saves a salt typed with the comma
    page.goto(URL + "#r-rpomodoro")
    open_edit(page)
    expect(page.locator("#ed-sug")).to_have_value("9")
    expect(page.locator("#ed-fib")).to_have_value("6")
    expect(page.locator("#ed-salt")).to_have_value("2,1")
    shot(page, "valori-modifica")
    page.fill("#ed-salt", "1,8")
    page.click("[data-act='save']")
    expect(rows.nth(5).locator("b")).to_have_text("1,8 g", timeout=5000)
    expect(page.locator(".nutri")).to_contain_text("inserite a mano")
    # a recipe saved before 5.1: no new rows, empty fields, and saving it adds nothing
    page.goto(URL + "#r-rcarbonara1")
    expect(rows).to_have_count(3, timeout=5000)
    open_edit(page)
    expect(page.locator("#ed-sug")).to_have_value("")
    expect(page.locator("#ed-fib")).to_have_value("")
    expect(page.locator("#ed-salt")).to_have_value("")
    page.click("[data-act='save']")
    expect(page.locator("h1.r-title")).to_have_text("Spaghetti alla carbonara", timeout=5000)
    expect(rows).to_have_count(3)
    expect(page.locator(".nutri")).to_contain_text("stimate dall'IA")
    # pasted from Claude: the values come from the ingredients, the salt of the pasta water for the part eaten
    page.goto(URL + "#importa")
    page.fill("#imp-text", json.dumps(SALATA, ensure_ascii=False))
    page.click("[data-act='imp-save']")
    expect(page.locator("h1.r-title")).to_have_text("Spaghetti aglio e olio", timeout=5000)
    expect(rows.nth(2).locator("b")).to_have_text("3 g")
    expect(rows.nth(4).locator("b")).to_have_text("3 g")
    expect(rows.nth(5).locator("b")).to_have_text("1,1 g")
    page.context.close()


TASKS["valori"] = task_valori


def task_piano_valori(browser):
    page = open_page(browser, hash_="#piano", opts={"extra": VALORI})
    days = page.locator("#plan .day")
    expect(days).to_have_count(7, timeout=5000)
    # recipes saved before 5.1: only the values they have
    days.nth(1).click()
    expect(page.locator(".day-n")).to_have_text("Proteine 33 g · Carboidrati 125 g · Grassi 20 g")
    # new recipes: a serving of each, value by value
    days.nth(3).click()
    expect(page.locator(".day-n")).to_have_count(0)
    for meal, title in (("pranzo", "Pasta al pomodoro"), ("cena", "Bistecca ai ferri")):
        page.click(".meal[data-meal='%s'] [data-act='plan-add']" % meal)
        page.fill("#pick-q", title)
        page.locator(".pick button", has_text=title).click()
        expect(page.locator(".meal[data-meal='%s'] .pitem" % meal)).to_contain_text(title)
    expect(page.locator(".day-k")).to_contain_text("750")
    expect(page.locator(".day-n")).to_have_text("Proteine 39 g · Carboidrati 80 g (zuccheri 9 g) · Grassi 28 g · Fibre 6 g · Sale 2,5 g")
    shot(page, "valori-piano")
    # old and new recipes on the same day: what there is, with no warning
    days.nth(0).click()
    page.click(".meal[data-meal='pranzo'] [data-act='plan-add']")
    page.fill("#pick-q", "Pasta al pomodoro")
    page.locator(".pick button", has_text="Pasta al pomodoro").click()
    expect(page.locator(".day-n")).to_have_text("Proteine 46 g · Carboidrati 150 g (zuccheri 9 g) · Grassi 48 g · Fibre 6 g · Sale 2,1 g")
    page.context.close()


TASKS["piano-valori"] = task_piano_valori


def task_barra(browser):
    page = open_page(browser, hash_="#r-rpomodoro", opts={"extra": VALORI})
    split = page.locator(".nutri .split")
    expect(split.locator("i")).to_have_count(3, timeout=5000)
    legend = page.locator(".nutri .split-legend span")
    expect(legend).to_have_text(["Proteine 13%", "Carboidrati 71%", "Grassi 16%"])
    # the legend wraps between items on a narrow phone, so no dots that would dangle at a line end
    expect(page.locator(".nutri .split-legend")).not_to_contain_text("·")
    expect(page.locator(".nutri .bar")).to_have_count(0)
    expect(page.locator(".nutri .macro")).to_have_count(6)
    expect(page.locator(".nutri .macro").nth(0).locator("b")).to_have_text("14 g")
    w = [split.locator("i").nth(i).bounding_box()["width"] for i in range(3)]
    assert abs(w[1] / sum(w) - 0.71) < 0.03, w
    page.locator(".nutri").screenshot(path=str(SHOTS / "barra-chiaro.png"))
    # a part at zero is not drawn but stays in the legend
    page.goto(URL + "#r-rbistecca")
    expect(legend).to_have_text(["Proteine 36%", "Carboidrati 0%", "Grassi 64%"], timeout=5000)
    expect(split.locator("i")).to_have_count(2)
    # a recipe saved before 5.1 has the three values the bar needs
    page.goto(URL + "#r-rcarbonara1")
    expect(legend).to_have_text(["Proteine 17%", "Carboidrati 36%", "Grassi 47%"], timeout=5000)
    page.context.close()


TASKS["barra"] = task_barra


def task_piano_porzioni(browser):
    page = open_page(browser, hash_="#piano")
    days = page.locator("#plan .day")
    expect(days).to_have_count(7, timeout=5000)
    days.nth(0).click()
    item = page.locator(".meal[data-meal='cena'] .pitem", has_text="Spaghetti alla carbonara")
    item.locator("[data-act='plan-plus']").click()
    expect(item.locator("output")).to_have_text("3")
    # the recipe opens with the servings of the meal
    item.locator("a").click()
    expect(page.locator("h1.r-title")).to_have_text("Spaghetti alla carbonara", timeout=5000)
    expect(page.locator(".d-body .sec-h .stepper output").first).to_have_text("3 porzioni")
    expect(page.locator(".d-body")).to_contain_text("270 g")
    # and so does the cooking mode
    page.click("[data-act='cook']")
    expect(page.locator(".cook-serv .stepper output")).to_have_text("3 porzioni")
    page.click("[data-act='cook-close']")
    # changing the servings in the recipe leaves the plan alone
    expect(page.locator("h1.r-title")).to_have_text("Spaghetti alla carbonara", timeout=5000)
    page.click("[data-act='serv-plus']")
    expect(page.locator(".d-body .sec-h .stepper output").first).to_have_text("4 porzioni")
    page.goto(URL + "#piano")
    days.nth(0).click()
    expect(item.locator("output")).to_have_text("3")
    page.context.close()


TASKS["piano-porzioni"] = task_piano_porzioni


def task_sposta(browser):
    page = open_page(browser, hash_="#piano")
    days = page.locator("#plan .day")
    expect(days).to_have_count(7, timeout=5000)
    days.nth(0).click()
    item = page.locator(".meal[data-meal='cena'] .pitem", has_text="Spaghetti alla carbonara")
    item.locator("[data-act='plan-move']").click()
    sheet = page.locator("#sheet")
    expect(sheet).to_contain_text("Spaghetti alla carbonara")
    tuesday = sheet.locator("[data-act='mv-day']").nth(1)
    tuesday_key = tuesday.get_attribute("data-day")
    tuesday.click()
    sheet.locator("[data-act='mv-meal'][data-meal='pranzo']").click()
    confirm = sheet.locator("[data-act='move-confirm']")
    expect(confirm).to_have_text(re.compile(r"Sposta a martedì .*, pranzo"))
    shot(page, "sposta-foglio")
    confirm.click()
    expect(page.locator("#toast")).to_contain_text("Spostato a martedì")
    expect(page.locator(".meal[data-meal='cena'] .pitem", has_text="Spaghetti alla carbonara")).to_have_count(0)
    days.nth(1).click()
    expect(page.locator(".meal[data-meal='pranzo'] .pitem a")).to_have_text(["Pasta e ceci", "Spaghetti alla carbonara"])
    p1 = [i for i in stored_plan(page)["items"] if i["id"] == "p1"][0]
    assert p1["day"] == tuesday_key and p1["meal"] == "pranzo", p1
    # a deleted recipe can only be removed
    days.nth(2).click()
    gone = page.locator(".pitem", has_text="Ricetta eliminata")
    expect(gone).to_have_count(1)
    expect(gone.locator("[data-act='plan-move']")).to_have_count(0)
    page.context.close()
    ro = open_page(browser, hash_="#piano", opts={"readOnly": True})
    expect(ro.locator("#plan .day")).to_have_count(7, timeout=5000)
    ro.locator("#plan .day").nth(0).click()
    expect(ro.locator(".pitem", has_text="Spaghetti alla carbonara")).to_have_count(1)
    expect(ro.locator("[data-act='plan-move']")).to_have_count(0)
    ro.context.close()


TASKS["sposta"] = task_sposta


def task_settimana(browser):
    page = open_page(browser, hash_="#piano")
    expect(page.locator("#plan .day")).to_have_count(7, timeout=5000)
    page.click(".week-all")
    expect(page).to_have_url(re.compile(r"#settimana$"))
    expect(page.locator(".week-page h1")).to_have_text(re.compile(r"^Settimana "))
    expect(page.locator("#tabs a.on")).to_have_attribute("data-tab", "piano")
    days = page.locator(".week-list .wday")
    expect(days).to_have_count(7)
    expect(days.nth(0)).to_contain_text("Cena")
    expect(days.nth(0)).to_contain_text("Spaghetti alla carbonara · 2")
    expect(days.nth(1)).to_contain_text("Porridge alla cannella · 2")
    expect(days.nth(1)).to_contain_text("Pasta e ceci · 2")
    expect(days.nth(2)).to_contain_text("Ricetta eliminata")
    expect(days.nth(4)).to_contain_text("Niente in programma")
    shot(page, "settimana")
    # the link belongs to the Piano: the Lista della spesa has the same week bar without it
    page.goto(URL + "#spesa")
    expect(page.locator("#gweek .weekbar")).to_have_count(1, timeout=5000)
    expect(page.locator("#gweek .week-all")).to_have_count(0)
    page.context.close()
    ro = open_page(browser, hash_="#settimana", opts={"readOnly": True})
    expect(ro.locator(".week-list .wday")).to_have_count(7, timeout=5000)
    expect(ro.locator("[data-act='week-print']")).to_have_count(1)
    ro.context.close()


TASKS["settimana"] = task_settimana


def task_stampa(browser):
    stub = "window.print = () => { window.__printed = (window.__printed || 0) + 1; };"
    page = open_page(browser, hash_="#settimana", init=stub)
    expect(page.locator(".week-list .wday")).to_have_count(7, timeout=5000)
    page.click("[data-act='week-print']")
    assert page.evaluate("window.__printed") == 1
    assert page.evaluate("document.title") == "Mestolo – Settimana " + page.evaluate("document.querySelector('.week-page h1').textContent.replace(/^Settimana /, '')")
    page.emulate_media(media="print")
    expect(page.locator(".week-table")).to_be_visible()
    expect(page.locator(".week-list")).to_be_hidden()
    expect(page.locator("#tabs")).to_be_hidden()
    expect(page.locator("[data-act='week-print']")).to_be_hidden()
    rows = page.locator(".week-table tbody tr")
    expect(rows).to_have_count(7)
    expect(rows.nth(0).locator("td").nth(3)).to_contain_text("Spaghetti alla carbonara (2)")
    expect(rows.nth(2)).to_contain_text("Ricetta eliminata")
    # The app font draws "(2)" as one circled glyph when its ligatures are on: the servings must print as written.
    widths = page.evaluate("""() => {
      const t = document.querySelector('.week-table tbody tr td:nth-of-type(4) div').firstChild;
      const i = t.data.lastIndexOf('(');
      const r = document.createRange(); r.setStart(t, i); r.setEnd(t, t.data.length);
      const cs = getComputedStyle(t.parentElement);
      let parts = 0;
      for (const ch of t.data.slice(i)) {
        const s = document.createElement('span');
        s.style.cssText = 'position:absolute;white-space:pre';
        for (const k of ['fontFamily', 'fontSize', 'fontWeight', 'fontStyle']) s.style[k] = cs[k];
        s.textContent = ch;
        document.body.appendChild(s); parts += s.getBoundingClientRect().width; s.remove();
      }
      return [r.getBoundingClientRect().width, parts];
    }""")
    assert abs(widths[0] - widths[1]) < 1, widths
    # Android prints on the sheet chosen in its dialog, A4 upright unless it is turned: the table follows the sheet.
    from pypdf import PdfReader

    for landscape in (False, True):
        pdf = page.pdf(format="A4", landscape=landscape, print_background=True)
        (SHOTS / ("settimana-orizzontale.pdf" if landscape else "settimana.pdf")).write_bytes(pdf)
        sheets = PdfReader(io.BytesIO(pdf)).pages
        assert len(sheets) == 1, (landscape, len(sheets))
        box = sheets[0].mediabox
        assert (box.width > box.height) == landscape, ("the sheet is not the one asked for", landscape, box)
    page.context.close()
    # dark phone: still black on white; a very full week breaks between days, never inside one
    full = open_page(browser, hash_="#settimana", opts={"fullWeek": 2})
    full.emulate_media(media="print", color_scheme="dark")
    expect(full.locator(".week-table tbody tr")).to_have_count(7, timeout=5000)
    expect(full.locator(".week-table td div")).to_have_count(56, timeout=5000)
    assert full.evaluate("getComputedStyle(document.querySelector('.week-table')).color") == "rgb(0, 0, 0)"
    assert full.evaluate("getComputedStyle(document.body).backgroundColor") in ("rgb(255, 255, 255)", "rgba(0, 0, 0, 0)")
    assert full.evaluate("getComputedStyle(document.querySelector('.week-table tbody tr')).breakInside") == "avoid"
    pdf = full.pdf(format="A4", print_background=True)
    (SHOTS / "settimana-piena.pdf").write_bytes(pdf)
    # More than one page, and every day whole on one of them: its label and every line of its dishes on the same page.
    # A dish's first line has "Prova<d>", its last line the servings "(<d + 1>)" (see fullWeek in mock-runtime.js).
    pages = [p.extract_text() for p in PdfReader(io.BytesIO(pdf)).pages]
    assert len(pages) >= 2, len(pages)
    labels = full.evaluate("[...document.querySelectorAll('.week-table tbody th')].map((t) => t.textContent)")
    for d, label in enumerate(labels):
        dishes = [n for n, text in enumerate(pages) if re.search(r"\bProva%d\b|\(%d\)" % (d, d + 1), text)]
        heads = [n for n, text in enumerate(pages) if re.search(r"(?m)^" + re.escape(label) + r"\b", text)]
        assert len(dishes) == 1 and dishes == heads, (label, dishes, heads)
    full.context.close()


TASKS["stampa"] = task_stampa


def check_week_bar(page, bar, pills):
    """The date on its own line, then every pill under it, one above the other, centred, on one line each,
    and the arrows halfway down that block, as in Simone's screenshot of the week 22-28 Feb."""
    g = page.evaluate("""([bar, pills]) => {
      const box = (el) => { const r = el.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; };
      const b = document.querySelector(bar);
      return { bar: box(b), label: box(b.querySelector('strong')), prev: box(b.querySelector('[data-act$="-prev"]')),
               pills: pills.map((s) => box(document.querySelector(s))) };
    }""", [bar, pills])
    mid = (g["bar"][0] + g["bar"][2]) / 2
    above = g["label"][3]
    for left, top, right, bottom in g["pills"]:
        assert top >= above - 0.5, ("pill beside the date or the pill above", g)
        assert abs((left + right) / 2 - mid) < 1.5, ("pill off centre", g)
        assert bottom - top < 48, ("pill text on two lines", g)
        above = bottom
    arrow = (g["prev"][1] + g["prev"][3]) / 2
    assert abs(arrow - (g["label"][1] + above) / 2) < 2, ("arrows not halfway down the dates and pills", g)


def task_barra_settimana(browser):
    # Simone on 13 Dec: the pills go one above the other under the dates, whatever the width of the dates.
    for w in (411, 360):
        page = open_page(browser, w=w, hash_="#piano")
        expect(page.locator(".weekbar .week-all")).to_have_count(1, timeout=5000)
        expect(page.locator("[data-act='week-today']")).to_have_count(0)
        check_week_bar(page, ".weekbar", [".week-all"])
        for _ in range(8):
            page.click("[data-act='week-next']")
            expect(page.locator("[data-act='week-today']")).to_have_count(1)
            check_week_bar(page, ".weekbar", ["[data-act='week-today']", ".week-all"])
        expect(page.locator("[data-act='week-today']")).to_have_text("Torna alla settimana in corso")
        expect(page.locator(".week-all")).to_have_text("Riepilogo settimanale")
        page.evaluate("location.hash = '#spesa'")
        expect(page.locator("#gweek [data-act='week-today']")).to_have_text("Torna alla settimana in corso", timeout=5000)
        check_week_bar(page, "#gweek .weekbar", ["#gweek [data-act='week-today']"])
        if w == 411:
            page.evaluate("location.hash = '#piano'")
            expect(page.locator(".weekbar .week-all")).to_have_count(1, timeout=5000)
            shot(page, "barra-settimana")
        page.context.close()


TASKS["barra-settimana"] = task_barra_settimana


def field_look(page, sel):
    # The look a text field shares with the others: height, corners, border and font size.
    return page.evaluate("""(sel) => { const s = getComputedStyle(document.querySelector(sel));
      return [s.minHeight, s.borderRadius, s.borderTopWidth, s.fontSize]; }""", sel)


def task_originale(browser):
    # The link a recipe came from opens the original post or page; Modifica changes it.
    extra = {"rlink1": {"title": "Torta con il link", "course": "Dolce", "servings": 4, "ingredients": [], "steps": ["Mescola."],
                        "link": "https://www.example.it/torta"}}
    page = open_page(browser, hash_="#r-rlink1", opts={"extra": extra})
    a = page.locator("a.orig")
    expect(a).to_have_text("Apri l'originale", timeout=5000)
    assert [a.get_attribute(k) for k in ("href", "target", "rel")] == ["https://www.example.it/torta", "_blank", "noopener"]
    shot(page, "originale")
    page.goto(URL + "#r-rcarbonara1")
    expect(page.locator("h1.r-title")).to_have_text("Spaghetti alla carbonara", timeout=5000)
    expect(page.locator("a.orig")).to_have_count(0)
    # A link stored by hand (a backup made elsewhere) that is not a web address is never a link.
    bad = open_page(browser, hash_="#r-rlink2", opts={"extra": {"rlink2": {"title": "Torta col link strano", "course": "Dolce", "servings": 4,
                                                                          "ingredients": [], "steps": ["Mescola."], "link": "javascript:alert(1)"}}})
    expect(bad.locator("h1.r-title")).to_have_text("Torta col link strano", timeout=5000)
    expect(bad.locator("a.orig")).to_have_count(0)
    bad.context.close()
    page.goto(URL + "#modifica-rlink1")
    expect(page.locator("#ed-link")).to_have_value("https://www.example.it/torta", timeout=5000)
    assert page.locator("#ed-link").get_attribute("type") == "url"
    assert field_look(page, "#ed-link") == field_look(page, "#ed-title"), (field_look(page, "#ed-link"), field_look(page, "#ed-title"))
    page.fill("#ed-link", "")
    page.click("[data-act='save']")
    expect(page.locator("h1.r-title")).to_have_text("Torta con il link", timeout=5000)
    expect(page.locator("a.orig")).to_have_count(0)
    assert page.evaluate("window.__mockStore.get('ricette/rlink1').link") == ""
    page.context.close()


TASKS["originale"] = task_originale


def task_impostazioni_gemini(browser):
    # The Gemini key and the bridge address are saved on the phone; "Prova" checks the key, YouTube and the bridge.
    gemini = {"youtube": {"title": "Torta", "channel": "Canale di prova", "description": "Dosi: 3 uova"},
              "ping": {"ok": True, "ms": 420, "model": "gemini-3.8-flash"}}
    page = open_page(browser, hash_="#impostazioni", opts={"gemini": gemini})
    expect(page.locator("#set-key")).to_be_visible(timeout=5000)
    assert page.locator("#set-key").get_attribute("type") == "password"
    assert page.locator("#set-yt").get_attribute("type") == "password"
    assert page.locator("#set-ponte").get_attribute("type") == "url"
    expect(page.locator("label.field:has(#set-yt) > span")).to_have_text("Chiave per YouTube (facoltativa)")
    # The fields come in the order of the lines of "Prova": Gemini, YouTube, the bridge.
    order = page.evaluate("[...document.querySelectorAll('#set-key, #set-yt, #set-ponte')].map((e) => e.id)")
    assert order == ["set-key", "set-yt", "set-ponte"], order
    assert field_look(page, "#set-ponte") == field_look(page, "#set-key"), (field_look(page, "#set-ponte"), field_look(page, "#set-key"))
    assert field_look(page, "#set-yt") == field_look(page, "#set-key"), (field_look(page, "#set-yt"), field_look(page, "#set-key"))
    page.fill("#set-key", "CHIAVE-DI-PROVA")
    page.fill("#set-yt", "CHIAVE-YT-DI-PROVA")
    page.fill("#set-ponte", "https://ponte.example/")
    page.click("[data-act='settings-save']")
    out = page.locator("#set-out")
    expect(out).to_have_text("Salvato su questo telefono.")
    saved = page.evaluate("window.__settings")
    assert saved["key"] == "CHIAVE-DI-PROVA" and saved["youtube"] == "CHIAVE-YT-DI-PROVA" and saved["ponte"] == "https://ponte.example/", saved
    asked = []

    def bridge(route):
        asked.append(route.request.url)
        route.fulfill(status=200, content_type="application/json", headers={"Access-Control-Allow-Origin": "*"}, body='{"ok": true, "status": 200}')

    page.route("https://ponte.example/**", bridge)
    page.click("[data-act='key-test']")
    expect(out).to_contain_text("La chiave funziona: risponde gemini-3.8-flash.", timeout=5000)
    expect(out).to_contain_text("Descrizioni di YouTube: attive.")
    expect(out).to_contain_text("Il ponte risponde.", timeout=5000)
    assert asked == ["https://ponte.example/?url=https%3A%2F%2Fwww.example.com%2F"], asked
    shot(page, "impostazioni-gemini")
    # Without the YouTube key the line says what to add, not to turn on an API.
    page.fill("#set-yt", "")
    page.fill("#set-ponte", "")
    page.click("[data-act='key-test']")
    expect(out).to_contain_text("Descrizioni di YouTube: non attive. Per averle aggiungi la chiave per YouTube.", timeout=5000)
    expect(out).to_contain_text("Senza l'indirizzo del ponte i link dei siti non si leggono.")
    expect(out).not_to_contain_text("YouTube Data API")
    assert page.evaluate("window.__settings.youtube") == ""
    page.context.close()

    # A wrong key says so, with Google's code; the YouTube line speaks of the YouTube key only; a bridge that answers something else is not the bridge.
    gemini = {"youtube": None, "ping": {"throw": {"code": "bad_key", "google": "401 UNAUTHENTICATED, ACCESS_TOKEN_TYPE_UNSUPPORTED"}}}
    page = open_page(browser, hash_="#impostazioni", opts={"gemini": gemini, "settings": {"key": "SBAGLIATA", "ponte": "https://ponte.example/"}})
    expect(page.locator("#set-key")).to_have_value("SBAGLIATA", timeout=5000)
    expect(page.locator("#set-ponte")).to_have_value("https://ponte.example/")
    page.route("https://ponte.example/**", lambda r: r.fulfill(status=200, content_type="text/html", headers={"Access-Control-Allow-Origin": "*"}, body="<html></html>"))
    page.click("[data-act='key-test']")
    out = page.locator("#set-out")
    expect(out).to_contain_text("La chiave non è valida: copiala di nuovo da Google AI Studio. (Google: 401 UNAUTHENTICATED, ACCESS_TOKEN_TYPE_UNSUPPORTED)", timeout=5000)
    expect(out).to_contain_text("Il ponte non risponde: controlla l'indirizzo. (risposta 200)", timeout=5000)
    expect(out).to_contain_text("Descrizioni di YouTube: non attive. Per averle aggiungi la chiave per YouTube.")
    shot(page, "impostazioni-codice")
    page.route("https://ponte.example/**", lambda r: r.abort())
    page.click("[data-act='key-test']")
    expect(out).to_contain_text("Il ponte non risponde: controlla l'indirizzo. (nessuna risposta)", timeout=5000)
    page.context.close()

    # A YouTube key that Google refuses: each code says what to fix, and keeps the code.
    both = {"key": "CHIAVE-DI-PROVA", "youtube": "CHIAVE-YT-DI-PROVA"}
    invalid = "La chiave per YouTube non è valida: copiala di nuovo dalla console di Google Cloud."
    for code, fix in (("403 PERMISSION_DENIED, SERVICE_DISABLED", "Attiva la YouTube Data API v3 nel progetto della chiave per YouTube."),
                      ("403 PERMISSION_DENIED, API_KEY_SERVICE_BLOCKED", "La chiave per YouTube è limitata ad altre API: consenti anche la YouTube Data API v3."),
                      ("400 INVALID_ARGUMENT, API_KEY_INVALID", invalid),
                      ("401 UNAUTHENTICATED, CREDENTIALS_MISSING", invalid),
                      ("403 PERMISSION_DENIED, API_KEY_HTTP_REFERRER_BLOCKED", "La chiave per YouTube non funziona.")):
        page = open_page(browser, hash_="#impostazioni", opts={"gemini": {"youtubeCode": code}, "settings": both})
        expect(page.locator("#set-yt")).to_have_value("CHIAVE-YT-DI-PROVA", timeout=5000)
        page.click("[data-act='key-test']")
        out = page.locator("#set-out")
        expect(out).to_contain_text("Descrizioni di YouTube: non attive. " + fix + " (Google: " + code + ")", timeout=5000)
        expect(out).to_contain_text("La chiave funziona: risponde gemini-3.8-flash.")
        if code.startswith("401"):
            page.evaluate("window.scrollTo(0, document.body.scrollHeight)")
            shot(page, "impostazioni-youtube")
        page.context.close()
    page = open_page(browser, hash_="#impostazioni", opts={"gemini": {"youtubeCode": ""}, "settings": both})
    expect(page.locator("#set-yt")).to_have_value("CHIAVE-YT-DI-PROVA", timeout=5000)
    page.click("[data-act='key-test']")
    expect(page.locator("#set-out")).to_contain_text("Descrizioni di YouTube: non riesco a raggiungere Google, controlla la connessione.", timeout=5000)
    page.context.close()

    # Without an answer from Google the line says so; a quota line keeps its code too. The YouTube key is tried on its own.
    for thrown, line in (({"code": "network"}, "Non riesco a raggiungere Gemini: controlla la connessione. (nessuna risposta da Google)"),
                         ({"code": "rate_limited", "reason": "usage_limit", "google": "429 RESOURCE_EXHAUSTED"},
                          "La chiave funziona, ma per oggi le richieste gratuite sono finite. (Google: 429 RESOURCE_EXHAUSTED)"),
                         ({"code": "failed", "google": "400 INVALID_ARGUMENT"}, "Gemini non risponde: riprova tra qualche minuto. (Google: 400 INVALID_ARGUMENT)")):
        page = open_page(browser, hash_="#impostazioni", opts={"gemini": {"youtube": {"title": "T"}, "ping": {"throw": thrown}}, "settings": both})
        expect(page.locator("#set-key")).to_have_value("CHIAVE-DI-PROVA", timeout=5000)
        page.click("[data-act='key-test']")
        expect(page.locator("#set-out")).to_contain_text(line, timeout=5000)
        expect(page.locator("#set-out")).to_contain_text("Descrizioni di YouTube: attive.")
        page.context.close()


TASKS["impostazioni-gemini"] = task_impostazioni_gemini


# ---------- shares from other apps, transcribed by Gemini (invented recipes) ----------
SHARE_RECIPE = {"mestolo": 1, "title": "Torta allo yogurt di prova", "author": "", "course": "Dolce", "servings": 6, "prepMin": 15, "cookMin": 40,
                "ingredients": [{"qty": 3, "unit": "", "name": "uova", "note": "", "aisle": "Latticini e uova", "group": ""},
                                {"qty": 200, "unit": "g", "name": "farina", "note": "", "aisle": "Dispensa", "group": ""}],
                "steps": ["Mescola tutto.", "Cuoci in forno per 40 minuti."], "notes": ""}
SHARE_KEY = {"key": "CHIAVE-DI-PROVA"}
SHARE_TITLE = "Torta allo yogurt di prova"
SAVED = "Ricetta salvata. Se qualcosa non torna, tocca Modifica."
IG = "https://www.instagram.com/reel/C1x/?igsh=abc"
IG_WAIT = ("Da Instagram il link da solo non basta. Scarica il reel (Condividi, poi Scarica) e condividilo con Mestolo, "
           "oppure condividi gli screenshot della descrizione: si aggiungono qui.")
FB_WAIT = ("Da Facebook il link da solo non basta. Condividi con Mestolo gli screenshot della descrizione, "
           "o il video se l'hai scaricato: si aggiungono qui.")


def _png8():
    def chunk(t, d):
        return struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d) & 0xFFFFFFFF)
    rows = b"".join(b"\x00" + bytes((200, 120, 40) * 8) for _ in range(8))
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", 8, 8, 8, 2, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(rows)) + chunk(b"IEND", b"")


PNG8 = _png8()
PNG8_DATA = "data:image/png;base64," + base64.b64encode(PNG8).decode()


def open_edit(page):
    # Modifica lives in the recipe page's ⋮ menu.
    page.click("[data-act='r-more']")
    page.click("#r-menu [data-act='edit']")


def task_menu_ricetta(browser):
    # On the recipe page Cucina and «Aggiungi al piano» sit side by side; Modifica and the original link are in the ⋮ menu.
    extra = {"rmenu1": {"title": "Torta del menu", "course": "Dolce", "servings": 4, "ingredients": [], "steps": ["Mescola.", "Cuoci."],
                        "link": "https://www.example.it/torta"},
             "rmenu2": {"title": "Insalata senza passaggi", "course": "Contorno", "servings": 2, "ingredients": [], "steps": []}}
    muted = """(sel) => { const t = document.createElement("span"); t.style.color = "var(--muted)"; document.body.append(t);
      const want = getComputedStyle(t).color; t.remove(); return [getComputedStyle(document.querySelector(sel)).color, want]; }"""
    for w in (360, 411):
        page = open_page(browser, w=w, hash_="#r-rmenu1", opts={"extra": extra})
        cook = page.locator(".actions [data-act='cook']")
        plan = page.locator(".actions [data-act='add-plan']")
        expect(cook).to_have_text("Cucina", timeout=5000)
        expect(plan).to_have_text("Aggiungi al piano")
        bc, bp = cook.bounding_box(), plan.bounding_box()
        assert abs(bc["y"] - bp["y"]) < 1 and abs(bc["width"] - bp["width"]) < 1 and abs(bc["height"] - bp["height"]) < 1 and bc["x"] < bp["x"], (w, bc, bp)
        lines = page.evaluate("""() => [...document.querySelectorAll('.actions .btn')].map((b) => {
          const r = document.createRange(); r.selectNodeContents(b.querySelector('.lbl') || b);
          return new Set([...r.getClientRects()].filter((x) => x.width > 1).map((x) => Math.round(x.top))).size; })""")
        assert lines == [1, 1], (w, lines)
        expect(page.locator(".actions [data-act='edit']")).to_have_count(0)
        expect(page.locator(".d-body header a.orig")).to_have_count(0)
        more = page.locator(".hero-bar [data-act='r-more']")
        expect(more).to_have_attribute("aria-label", "Altre azioni")
        expect(more).to_have_attribute("aria-haspopup", "menu")
        expect(more).to_have_attribute("aria-expanded", "false")
        menu = page.locator("#r-menu")
        expect(menu).to_be_hidden()
        more.click()
        expect(menu).to_be_visible()
        expect(more).to_have_attribute("aria-expanded", "true")
        expect(menu).to_have_attribute("role", "menu")
        expect(menu.locator("[role='menuitem']")).to_have_text(["Modifica", "Apri l'originale"])
        link = menu.locator("a.orig")
        assert [link.get_attribute(k) for k in ("href", "target", "rel")] == ["https://www.example.it/torta", "_blank", "noopener"]
        mb, ob = menu.bounding_box(), more.bounding_box()
        assert mb["y"] >= ob["y"] + ob["height"] - 1 and mb["x"] + mb["width"] <= w, (mb, ob)
        if w == 411:
            shot(page, "menu-ricetta")
        page.keyboard.press("Escape")
        expect(menu).to_be_hidden()
        expect(more).to_be_focused()
        expect(more).to_have_attribute("aria-expanded", "false")
        more.click()
        page.click("h1.r-title")
        expect(menu).to_be_hidden()
        more.click()
        menu.locator("[data-act='edit']").click()
        expect(page.locator("#ed-title")).to_have_value("Torta del menu", timeout=5000)
        page.context.close()

    # Without a link the item stays, greyed and not a link; tapping it does nothing.
    page = open_page(browser, hash_="#r-rcarbonara1")
    expect(page.locator("h1.r-title")).to_have_text("Spaghetti alla carbonara", timeout=5000)
    page.click("[data-act='r-more']")
    item = page.locator("#r-menu .orig")
    expect(item).to_have_text("Apri l'originale")
    expect(item).to_have_attribute("aria-disabled", "true")
    expect(page.locator("#r-menu a.orig[href]")).to_have_count(0)
    got, want = page.evaluate(muted, "#r-menu .orig")
    assert got == want, (got, want)
    item.click(force=True)
    assert page.url.endswith("#r-rcarbonara1"), page.url
    page.context.close()

    # A recipe without steps has no Cucina: «Aggiungi al piano» takes the whole row.
    page = open_page(browser, hash_="#r-rmenu2", opts={"extra": extra})
    plan = page.locator(".actions [data-act='add-plan']")
    expect(plan).to_be_visible(timeout=5000)
    assert abs(plan.bounding_box()["width"] - page.locator(".actions").bounding_box()["width"]) < 1
    page.context.close()

    # Read-only: Cucina alone on its row, and the menu holds only the link.
    ro = open_page(browser, hash_="#r-rmenu1", opts={"extra": extra, "readOnly": True})
    cook = ro.locator(".actions [data-act='cook']")
    expect(cook).to_be_visible(timeout=5000)
    assert abs(cook.bounding_box()["width"] - ro.locator(".actions").bounding_box()["width"]) < 1
    ro.click("[data-act='r-more']")
    expect(ro.locator("#r-menu [role='menuitem']")).to_have_text(["Apri l'originale"])
    ro.context.close()


TASKS["menu-ricetta"] = task_menu_ricetta


def share_item(id_, at, **k):
    return dict({"id": id_, "at": at, "title": "", "text": "", "url": "", "files": []}, **k)


def gemini_calls(page):
    return page.evaluate("window.__geminiCalls")


def task_condividi_youtube(browser):
    # A YouTube link is enough: Gemini watches the video, the channel and the description help, the recipe opens.
    gemini = {"replies": [SHARE_RECIPE], "delayMs": 1200,
              "youtube": {"title": "Torta allo yogurt", "channel": "Canale di prova", "description": "Dosi: 3 uova"}}
    page = open_page(browser, hash_="#condividi", opts={"inbox": [share_item("s1", 1000, text="https://youtu.be/AbC123xyz_0?si=x")],
                                                        "gemini": gemini, "settings": dict(SHARE_KEY, youtube="CHIAVE-YT-DI-PROVA")})
    item = page.locator(".share-item[data-id='s1']")
    expect(item.locator(".share-src")).to_have_text("YouTube", timeout=5000)
    expect(item.locator(".share-state")).to_have_text("Gemini sta guardando il video…")
    shot(page, "condividi-youtube")
    expect(page.locator("h1.r-title")).to_have_text(SHARE_TITLE, timeout=8000)
    expect(page.locator("#toast")).to_contain_text(SAVED)
    calls = gemini_calls(page)
    assert len(calls) == 1 and calls[0]["youtube"] == "https://www.youtube.com/watch?v=AbC123xyz_0", calls
    assert "Canale di prova" in calls[0]["prompt"] and "## Regole" in calls[0]["prompt"], calls[0]["prompt"][:300]
    assert "guardalo e ascoltalo" in calls[0]["prompt"], calls[0]["prompt"][-600:]
    expect(page.locator(".detail")).to_contain_text("Trascritta con Gemini")
    saved = stored_titled(page, SHARE_TITLE)
    assert len(saved) == 1 and saved[0][1]["link"] == "https://youtu.be/AbC123xyz_0?si=x" and saved[0][1]["source"] == "gemini", saved
    assert page.evaluate("window.__inbox.length") == 0
    expect(page.locator("a.orig")).to_have_attribute("href", "https://youtu.be/AbC123xyz_0?si=x")
    page.context.close()

    # What the screen says while Gemini retries, and when today's requests move to the lite model.
    replies = [{"retry": {"attempt": 2, "of": 7, "status": 503}, "model": "gemini-3.5-flash-lite", "reply": SHARE_RECIPE}]
    page = open_page(browser, hash_="#condividi", opts={"inbox": [share_item("s1", 1000, text="https://youtu.be/AbC123xyz_0")],
                                                        "gemini": {"replies": replies, "delayMs": 1500}, "settings": SHARE_KEY})
    expect(page.locator(".share-item .share-state")).to_have_text(
        "Le richieste di oggi di gemini-3.8-flash sono finite: uso gemini-3.5-flash-lite.", timeout=5000)
    expect(page.locator("h1.r-title")).to_have_text(SHARE_TITLE, timeout=8000)
    page.context.close()
    page = open_page(browser, hash_="#condividi", opts={"inbox": [share_item("s1", 1000, text="https://youtu.be/AbC123xyz_0")],
                                                        "gemini": {"replies": [{"retry": {"attempt": 2, "of": 7, "status": 503}, "reply": SHARE_RECIPE}], "delayMs": 1500},
                                                        "settings": SHARE_KEY})
    expect(page.locator(".share-item .share-state")).to_have_text("Gemini è molto occupato: riprovo tra poco… (tentativo 2 di 7)", timeout=5000)
    expect(page.locator("h1.r-title")).to_have_text(SHARE_TITLE, timeout=8000)
    page.context.close()

    # An Instagram link still waiting for its video does not keep the saved recipe from opening.
    inbox = [share_item("w1", 1000, text=IG), share_item("y1", 2000, text="https://youtu.be/AbC123xyz_0")]
    page = open_page(browser, hash_="#condividi", opts={"inbox": inbox, "gemini": {"replies": [SHARE_RECIPE]}, "settings": SHARE_KEY})
    expect(page.locator("h1.r-title")).to_have_text(SHARE_TITLE, timeout=8000)
    assert page.evaluate("window.__inbox.map((x) => x.id)") == ["w1"]
    page.context.close()


def task_condividi_sito(browser):
    # A page shared from Chrome or Google goes through the bridge; the recipe keeps the page's address.
    asked = []

    def bridge(answer):
        def handle(route):
            asked.append(route.request.url)
            route.fulfill(status=200, content_type="application/json", headers={"Access-Control-Allow-Origin": "*"}, body=json.dumps(answer))
        return handle

    opts = {"inbox": [share_item("s2", 1000, title="Torta", url="https://www.example.it/torta")], "gemini": {"replies": [SHARE_RECIPE]},
            "settings": {"key": "CHIAVE-DI-PROVA", "ponte": "https://ponte.example/"}}
    page = open_page(browser, hash_="#importa", opts=opts)
    expect(page.locator("#imp-shares")).to_contain_text("Hai 1 condivisione in attesa.", timeout=5000)
    page.route("https://ponte.example/**", bridge({"ok": True, "status": 200, "title": "Torta",
                                                   "recipe": {"name": "Torta", "recipeIngredient": ["200 g farina"]}}))
    page.click("#imp-shares a[href='#condividi']")
    expect(page.locator("h1.r-title")).to_have_text(SHARE_TITLE, timeout=8000)
    assert asked == ["https://ponte.example/?url=https%3A%2F%2Fwww.example.it%2Ftorta"], asked
    calls = gemini_calls(page)
    assert "200 g farina" in calls[0]["prompt"] and calls[0]["youtube"] is None, calls[0]["prompt"][-400:]
    saved = stored_titled(page, SHARE_TITLE)
    assert saved[0][1]["link"] == "https://www.example.it/torta", saved
    page.context.close()

    # Without a recipe in the page, its text goes to Gemini: no scripts, no styles.
    opts["inbox"] = [share_item("s2", 1000, text="https://share.google/AbCd")]
    page = open_page(browser, hash_="#importa", opts=opts)
    expect(page.locator("#imp-shares")).to_contain_text("Hai 1 condivisione in attesa.", timeout=5000)
    html = "<html><head><style>p{color:red}</style></head><body><nav>Menu</nav><h1>Biscotti</h1><p>250 g burro</p><script>var segreto = 1</script></body></html>"
    page.route("https://ponte.example/**", bridge({"ok": True, "status": 200, "title": "Biscotti", "html": html}))
    page.click("#imp-shares a[href='#condividi']")
    expect(page.locator("h1.r-title")).to_have_text(SHARE_TITLE, timeout=8000)
    prompt = gemini_calls(page)[0]["prompt"]
    assert "250 g burro" in prompt and "segreto" not in prompt and "color:red" not in prompt, prompt[-400:]
    page.context.close()

    # A recipe without ingredients (a video recipe) comes with the page's text: Gemini gets both.
    opts["inbox"] = [share_item("s2", 1000, url="https://www.example.it/biscotti")]
    page = open_page(browser, hash_="#importa", opts=opts)
    expect(page.locator("#imp-shares")).to_contain_text("Hai 1 condivisione in attesa.", timeout=5000)
    page.route("https://ponte.example/**", bridge({"ok": True, "status": 200, "title": "Biscotti", "recipe": {"name": "Biscotti", "recipeIngredient": []},
                                                   "html": "<html><body><h1>Biscotti</h1><p>250 g burro</p></body></html>"}))
    page.click("#imp-shares a[href='#condividi']")
    expect(page.locator("h1.r-title")).to_have_text(SHARE_TITLE, timeout=8000)
    prompt = gemini_calls(page)[0]["prompt"]
    assert '"recipeIngredient":[]' in prompt and "250 g burro" in prompt, prompt[-400:]
    page.context.close()

    # A page that turns out to be a Facebook post is not used.
    opts["inbox"] = [share_item("s2", 1000, text="https://share.google/XyZ")]
    page = open_page(browser, hash_="#importa", opts=opts)
    expect(page.locator("#imp-shares")).to_contain_text("Hai 1 condivisione in attesa.", timeout=5000)
    page.route("https://ponte.example/**", bridge({"ok": True, "status": 200, "finalUrl": "https://www.facebook.com/share/p/1AbC/", "title": "Post", "html": "<p>post</p>"}))
    page.click("#imp-shares a[href='#condividi']")
    expect(page.locator(".share-item .share-state")).to_have_text("Non riesco a leggere questa pagina: condividi uno screenshot della ricetta.", timeout=5000)
    assert gemini_calls(page) == []
    page.context.close()

    # Two shares waiting: the plural.
    page = open_page(browser, hash_="#importa", opts={"inbox": [share_item("a", 1000, text=IG), share_item("b", 9999999, text=IG)]})
    expect(page.locator("#imp-shares")).to_contain_text("Hai 2 condivisioni in attesa.", timeout=5000)
    expect(page.locator("#imp-shares a")).to_have_text("Vai alle condivisioni")
    page.context.close()


def task_condividi_instagram(browser):
    # An Instagram link alone waits for the video or the screenshots: Gemini is not called, the link is never opened.
    gemini = {"replies": [SHARE_RECIPE], "delayMs": 800}
    page = open_page(browser, hash_="#condividi", opts={"inbox": [share_item("s3", 1000, text=IG)], "gemini": gemini, "settings": SHARE_KEY})
    item = page.locator(".share-item[data-id='s3']")
    expect(item.locator(".share-state")).to_have_text(IG_WAIT, timeout=5000)
    expect(item.locator(".share-src")).to_have_text("Instagram")
    expect(item.locator("[data-act='share-go']")).to_have_count(0)
    page.wait_for_timeout(300)
    assert gemini_calls(page) == []
    shot(page, "condividi-instagram")
    with page.expect_file_chooser() as fc:
        item.locator("[data-act='share-add']").click()
    assert fc.value.is_multiple()
    assert page.get_attribute("#share-file", "accept") == "image/*,video/*"
    fc.value.set_files([{"name": "reel.mp4", "mimeType": "video/mp4", "buffer": b"\x00" * 64}])
    expect(page.locator("h1.r-title")).to_have_text(SHARE_TITLE, timeout=8000)
    calls = gemini_calls(page)
    assert len(calls) == 1 and calls[0]["video"] == {"type": "video/mp4", "size": 64}, calls
    assert stored_titled(page, SHARE_TITLE)[0][1]["link"] == IG
    assert page.evaluate("window.__inbox.length") == 0
    page.context.close()

    # The reel downloaded with «Scarica» and shared a minute later joins the link already waiting.
    video = {"name": "reel.mp4", "type": "video/mp4", "data": "x" * 32}
    inbox = [share_item("s4", 1000, text=IG), share_item("s5", 61000, files=[video])]
    page = open_page(browser, hash_="#condividi", opts={"inbox": inbox, "gemini": gemini, "settings": SHARE_KEY})
    expect(page.locator(".share-item")).to_have_count(1, timeout=5000)
    expect(page.locator(".share-item .share-state")).to_have_text("Gemini sta guardando il video…")
    expect(page.locator(".share-item .share-files")).to_contain_text("reel.mp4 (1 KB)")
    expect(page.locator("h1.r-title")).to_have_text(SHARE_TITLE, timeout=8000)
    calls = gemini_calls(page)
    assert len(calls) == 1 and calls[0]["video"]["type"] == "video/mp4", calls
    assert stored_titled(page, SHARE_TITLE)[0][1]["link"] == IG
    assert page.evaluate("window.__inbox.length") == 0
    page.context.close()

    # The video is too big: the screenshots added here go to Gemini without it, and the recipe keeps the link.
    reel = {"name": "reel.mp4", "type": "video/mp4", "data": "x" * 32}
    page = open_page(browser, hash_="#condividi", opts={"inbox": [share_item("s8", 1000, text=IG, files=[reel])],
                                                        "gemini": {"replies": [{"throw": {"code": "video_too_big"}}, SHARE_RECIPE]}, "settings": SHARE_KEY})
    too_big = "Il video è troppo grande per Gemini da qui: condividi gli screenshot della descrizione."
    expect(page.locator(".share-item .share-state")).to_have_text(too_big, timeout=5000)
    assert page.evaluate("window.__inbox[0].state.noVideo") is True
    with page.expect_file_chooser() as fc:
        page.locator(".share-item [data-act='share-add']").click()
    fc.value.set_files([{"name": "descrizione.png", "mimeType": "image/png", "buffer": PNG8}])
    expect(page.locator("h1.r-title")).to_have_text(SHARE_TITLE, timeout=8000)
    calls = gemini_calls(page)
    assert len(calls) == 2 and calls[1]["video"] is None and calls[1]["images"] == 1, calls
    assert stored_titled(page, SHARE_TITLE)[0][1]["link"] == IG
    page.context.close()

    # The same screenshots shared from the Gallery within 30 minutes of the message join the share.
    asked = {"text": too_big, "more": True, "noVideo": True, "at": 7000000}
    png_share = share_item("s9", 7000000 + 60000, files=[{"name": "descrizione.png", "type": "image/png", "data": PNG8_DATA}])
    page = open_page(browser, hash_="#condividi", opts={"inbox": [share_item("s8", 1000, text=IG, files=[reel], state=asked), png_share],
                                                        "gemini": {"replies": [SHARE_RECIPE]}, "settings": SHARE_KEY})
    expect(page.locator("h1.r-title")).to_have_text(SHARE_TITLE, timeout=8000)
    calls = gemini_calls(page)
    assert len(calls) == 1 and calls[0]["video"] is None and calls[0]["images"] == 1, calls
    assert stored_titled(page, SHARE_TITLE)[0][1]["link"] == IG
    assert page.evaluate("window.__inbox.length") == 0
    page.context.close()

    # Without the video nothing is left to read: the message stays and Gemini is not asked.
    page = open_page(browser, hash_="#condividi", opts={"inbox": [share_item("s8", 1000, text=IG, files=[reel], state={"noVideo": True})],
                                                        "gemini": {"replies": [SHARE_RECIPE]}, "settings": SHARE_KEY})
    expect(page.locator(".share-item .share-state")).to_have_text(too_big, timeout=5000)
    assert gemini_calls(page) == []
    page.context.close()

    # Every Facebook address waits like Facebook: the bridge is never asked.
    bridge = []
    page = open_page(browser, hash_="#importa", opts={"inbox": [share_item("s10", 1000, text="https://web.facebook.com/share/p/1AbC/")],
                                                      "gemini": {"replies": [SHARE_RECIPE]}, "settings": dict(SHARE_KEY, ponte="https://ponte.example/")})
    page.route("https://ponte.example/**", lambda r: (bridge.append(r.request.url), r.abort()))
    expect(page.locator("#imp-shares")).to_contain_text("Hai 1 condivisione in attesa.", timeout=5000)
    page.evaluate("location.hash = 'condividi'")
    expect(page.locator(".share-item .share-state")).to_have_text(FB_WAIT, timeout=5000)
    page.wait_for_timeout(300)
    assert bridge == [] and gemini_calls(page) == []
    page.context.close()

    # Facebook waits with its own words; screenshots from the Gallery are their own share.
    png = PNG8_DATA
    inbox = [share_item("s6", 1000, text="https://www.facebook.com/share/r/1AbC/"),
             share_item("s7", 1000 + 31 * 60000, files=[{"name": "a.png", "type": "image/png", "data": png}])]
    page = open_page(browser, hash_="#condividi", opts={"inbox": inbox, "gemini": {"replies": [SHARE_RECIPE], "delayMs": 1500}, "settings": SHARE_KEY})
    expect(page.locator(".share-item")).to_have_count(2, timeout=5000)
    expect(page.locator(".share-item[data-id='s6'] .share-state")).to_have_text(FB_WAIT)
    expect(page.locator(".share-item[data-id='s7'] .share-src")).to_have_text("Galleria")
    expect(page.locator(".share-item[data-id='s7'] img.share-thumb")).to_have_count(1)
    assert page.evaluate("document.querySelector('.share-item[data-id=s7] img.share-thumb').naturalWidth") == 8
    expect(page.locator(".share-item[data-id='s7'] .share-state")).to_have_text("Gemini sta leggendo la ricetta…")
    expect(page.locator("h1.r-title")).to_have_text(SHARE_TITLE, timeout=8000)
    expect(page.locator("#toast")).to_contain_text(SAVED)
    assert page.evaluate("window.__inbox.map((x) => x.id)") == ["s6"]
    assert gemini_calls(page)[0]["images"] == 1
    page.context.close()


def task_condividi_errori(browser):
    # Each error says what happened and the share stays for «Trascrivi».
    replies = [{"mestolo": 1, "error": "Nel video non c'è una ricetta."}, {"throw": {"code": "busy"}}, {"throw": {"code": "video_too_big"}},
               {"title": "Senza mestolo"}, SHARE_RECIPE]
    page = open_page(browser, hash_="#condividi", opts={"inbox": [share_item("s6", 1000, text="https://youtu.be/AbC123xyz_0")],
                                                        "gemini": {"replies": replies}, "settings": SHARE_KEY})
    item = page.locator(".share-item[data-id='s6']")
    state = item.locator(".share-state")
    expect(state).to_have_text("Nel video non c'è una ricetta.", timeout=5000)
    assert page.evaluate("window.__inbox.length") == 1
    assert page.evaluate("window.__inbox[0].state.text") == "Nel video non c'è una ricetta."
    for text in ["Gemini è sovraccarico: riprova tra qualche minuto.",
                 "Il video è troppo grande per Gemini da qui: condividi gli screenshot della descrizione.",
                 "Gemini ha risposto in un modo che Mestolo non capisce. Riprova."]:
        item.locator("[data-act='share-go']").click()
        expect(state).to_have_text(text, timeout=5000)
    assert len(gemini_calls(page)) == 4
    item.locator("[data-act='share-go']").click()
    expect(page.locator("h1.r-title")).to_have_text(SHARE_TITLE, timeout=8000)
    page.context.close()

    # A share that already failed waits for «Trascrivi»: the new one goes first, alone.
    old = share_item("s0", 1000, text="Torta: 200 g farina, 3 uova", state={"text": "Gemini è sovraccarico: riprova tra qualche minuto.", "at": 5})
    page = open_page(browser, hash_="#condividi", opts={"inbox": [old, share_item("s1", 2000, text="https://youtu.be/AbC123xyz_0")],
                                                        "gemini": {"replies": [SHARE_RECIPE]}, "settings": SHARE_KEY})
    expect(page.locator("h1.r-title")).to_have_text(SHARE_TITLE, timeout=8000)
    calls = gemini_calls(page)
    assert len(calls) == 1 and calls[0]["youtube"], calls
    assert page.evaluate("window.__inbox.map((x) => [x.id, x.state.text])") == [["s0", "Gemini è sovraccarico: riprova tra qualche minuto."]]
    page.evaluate("location.hash = 'condividi'")
    expect(page.locator(".share-item[data-id='s0'] .share-state")).to_have_text("Gemini è sovraccarico: riprova tra qualche minuto.", timeout=5000)
    expect(page.locator(".share-item[data-id='s0'] [data-act='share-go']")).to_have_count(1)
    page.context.close()

    # Text with something that only looks like a link is plain text: the screen keeps working.
    inbox = [share_item("s1", 1000, text="vedi http://... per altre ricette"), share_item("s2", 2000, text="https://youtu.be/AbC123xyz_0")]
    other = dict(SHARE_RECIPE, title="Altra torta di prova")
    page = open_page(browser, hash_="#condividi", opts={"inbox": inbox, "gemini": {"replies": [SHARE_RECIPE, other], "delayMs": 700}, "settings": SHARE_KEY})
    expect(page.locator(".share-item[data-id='s1'] .share-src")).to_have_text("Testo", timeout=5000)
    expect(page.locator("h1.r-title")).to_have_text("Altra torta di prova", timeout=8000)
    assert len(gemini_calls(page)) == 2
    page.context.close()

    # Without the key: what to do and where. «Annulla» removes the share.
    page = open_page(browser, hash_="#condividi", opts={"inbox": [share_item("s7", 1000, text="Torta: 200 g farina, 3 uova")], "gemini": {"replies": [SHARE_RECIPE]}})
    state = page.locator(".share-item .share-state")
    expect(state).to_contain_text("Per trascrivere serve la chiave di Gemini: incollala nelle Impostazioni.", timeout=5000)
    expect(page.locator(".share-item .share-src")).to_have_text("Testo")
    expect(page.locator(".share-item a[href='#impostazioni']")).to_have_text("Apri le Impostazioni")
    assert gemini_calls(page) == []
    shot(page, "condividi-errore")
    page.locator(".share-item [data-act='share-cancel']").click()
    expect(page.locator(".share-item")).to_have_count(0)
    assert page.evaluate("window.__inbox.length") == 0
    page.context.close()

    # A site without the bridge address, and a bridge that cannot read the page.
    site = [share_item("s8", 1000, url="https://www.example.it/torta")]
    page = open_page(browser, hash_="#condividi", opts={"inbox": site, "gemini": {"replies": [SHARE_RECIPE]}, "settings": SHARE_KEY})
    expect(page.locator(".share-item .share-state")).to_have_text("Per leggere i siti serve l'indirizzo del ponte nelle Impostazioni.", timeout=5000)
    expect(page.locator(".share-item .share-src")).to_have_text("example.it")
    page.context.close()
    page = open_page(browser, hash_="#importa", opts={"inbox": site, "gemini": {"replies": [SHARE_RECIPE]},
                                                      "settings": {"key": "CHIAVE-DI-PROVA", "ponte": "https://ponte.example/"}})
    expect(page.locator("#imp-shares")).to_contain_text("Hai 1 condivisione in attesa.", timeout=5000)
    page.route("https://ponte.example/**", lambda r: r.fulfill(status=200, content_type="application/json",
                                                              headers={"Access-Control-Allow-Origin": "*"}, body='{"ok": false, "status": 403}'))
    page.evaluate("location.hash = 'condividi'")
    expect(page.locator(".share-item .share-state")).to_have_text("Non riesco a leggere questa pagina: condividi uno screenshot della ricetta.", timeout=5000)
    assert gemini_calls(page) == []
    page.context.close()

    # «Annulla» during the work stops it; the share stays.
    page = open_page(browser, hash_="#condividi", opts={"inbox": [share_item("s9", 1000, text="https://youtu.be/AbC123xyz_0")],
                                                        "gemini": {"replies": [SHARE_RECIPE], "delayMs": 4000}, "settings": SHARE_KEY})
    expect(page.locator(".share-item .share-state")).to_have_text("Gemini sta guardando il video…", timeout=5000)
    page.locator(".share-item [data-act='share-cancel']").click()
    expect(page.locator(".share-item .share-state")).to_have_text("Trascrizione fermata.", timeout=3000)
    assert page.evaluate("window.__inbox.length") == 1
    page.context.close()


def task_condividi_offline(browser):
    # Without the network nothing is sent: the share waits for «Trascrivi». Read-only never calls Gemini.
    opts = {"inbox": [share_item("s10", 1000, text="Torta: 200 g farina, 3 uova")], "gemini": {"replies": [SHARE_RECIPE]}, "settings": SHARE_KEY}
    page = open_page(browser, hash_="#importa", opts=opts)
    expect(page.locator("#imp-shares")).to_contain_text("Hai 1 condivisione in attesa.", timeout=5000)
    page.context.set_offline(True)
    page.evaluate("location.hash = 'condividi'")
    expect(page.locator(".share-item .share-state")).to_have_text("Serve la rete per trascrivere: tocca Trascrivi quando torna.", timeout=5000)
    page.wait_for_timeout(300)
    assert gemini_calls(page) == []
    page.context.set_offline(False)
    page.locator(".share-item [data-act='share-go']").click()
    expect(page.locator("h1.r-title")).to_have_text(SHARE_TITLE, timeout=8000)
    page.context.close()
    page = open_page(browser, hash_="#condividi", opts=dict(opts, readOnly=True))
    expect(page.locator(".share-item .share-state")).to_have_text("In sola lettura Mestolo non può salvare ricette.", timeout=5000)
    page.wait_for_timeout(300)
    assert gemini_calls(page) == []
    page.context.close()


TASKS["condividi-youtube"] = task_condividi_youtube
TASKS["condividi-sito"] = task_condividi_sito
TASKS["condividi-instagram"] = task_condividi_instagram
TASKS["condividi-errori"] = task_condividi_errori
TASKS["condividi-offline"] = task_condividi_offline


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
