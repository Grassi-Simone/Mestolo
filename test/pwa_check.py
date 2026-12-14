"""Checks that dist/ is an installable app that works offline and updates itself.

Usage: node build.mjs && python3 test/pwa_check.py [task ...]
"""
import http.server
import json
import pathlib
import re
import shutil
import sys
import tempfile
import threading

from playwright.sync_api import expect, sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
DIST = ROOT / "dist"
errors = []


class Server:
    """Serves a folder that can be swapped, as a new publication on GitHub Pages would."""

    def __init__(self, directory):
        self.directory = str(directory)
        outer = self

        class Handler(http.server.SimpleHTTPRequestHandler):
            def __init__(self, *a, **k):
                super().__init__(*a, directory=outer.directory, **k)

            def log_message(self, *a):
                pass

        self.srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        threading.Thread(target=self.srv.serve_forever, daemon=True).start()
        self.base = "http://127.0.0.1:%d/" % self.srv.server_address[1]

    def close(self):
        self.srv.shutdown()


def new_page(browser):
    ctx = browser.new_context(viewport={"width": 390, "height": 844})
    page = ctx.new_page()
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" and "ERR_" not in m.text else None)
    page.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))
    return ctx, page


def open_controlled(page, url):
    page.goto(url)
    page.wait_for_function("!!navigator.serviceWorker.controller", timeout=10000)


def seed(page, rid, title):
    page.evaluate("""async ([rid, title]) => {
      const s = await MestoloDB.open("mestolo");
      await s.doc("ricette/" + rid).set({title, course: "Altro", servings: 2, ingredients: [], steps: [], createdAt: 1, updatedAt: 1});
    }""", [rid, title])


def task_install(browser):
    srv = Server(DIST)
    ctx, page = new_page(browser)
    requests = []
    page.on("request", lambda r: requests.append(r.url))
    open_controlled(page, srv.base)
    cdp = ctx.new_cdp_session(page)
    errs = cdp.send("Page.getInstallabilityErrors")["installabilityErrors"]
    assert errs == [], errs
    manifest = cdp.send("Page.getAppManifest")
    assert '"name": "Mestolo"' in manifest["data"] and not manifest["errors"], manifest
    fonts = [u for u in requests if "fonts.googleapis.com" in u or "fonts.gstatic.com" in u]
    assert fonts == [], fonts
    assert page.evaluate("document.fonts.check('700 20px Gabarito') && document.fonts.check('400 16px \"Rethink Sans\"')")
    page.goto(srv.base + "#impostazioni")
    expect(page.locator("#set-version")).to_contain_text("Versione")
    expect(page.locator("#set-storage")).to_contain_text("Archiviazione protetta")
    ctx.close()
    srv.close()


def task_offline(browser):
    srv = Server(DIST)
    ctx, page = new_page(browser)
    open_controlled(page, srv.base)
    seed(page, "roffline", "Pane senza rete")
    ctx.set_offline(True)
    page.reload()
    expect(page.locator(".card", has_text="Pane senza rete")).to_be_visible(timeout=10000)
    page.goto(srv.base + "#piano")
    expect(page.locator("#plan .day")).to_have_count(7, timeout=10000)
    ctx.close()
    srv.close()


def task_update(browser):
    a = pathlib.Path(tempfile.mkdtemp())
    b = pathlib.Path(tempfile.mkdtemp())
    shutil.copytree(DIST, a, dirs_exist_ok=True)
    shutil.copytree(DIST, b, dirs_exist_ok=True)
    version = re.search(r'window\.MESTOLO_VERSION = "([^"]+)"', (DIST / "index.html").read_text()).group(1)
    for name in ("index.html", "sw.js"):
        p = b / name
        p.write_text(p.read_text().replace(version, "versione-b"))
    srv = Server(a)
    ctx, page = new_page(browser)
    open_controlled(page, srv.base)
    seed(page, "rupdate", "Torta di prova")
    page.goto(srv.base + "#impostazioni")
    expect(page.locator("#set-version")).to_contain_text(version)
    page.close()
    srv.directory = str(b)
    again = ctx.new_page()
    again.goto(srv.base + "#impostazioni")
    expect(again.locator("#set-version")).to_contain_text("versione-b", timeout=20000)
    again.goto(srv.base)
    expect(again.locator(".card", has_text="Torta di prova")).to_be_visible(timeout=10000)
    ctx.close()
    srv.close()


def seed_many(page, n):
    page.evaluate("""async (n) => {
      const s = await MestoloDB.open("mestolo");
      const a = MestoloAssets.create(s);
      const c = document.createElement("canvas");
      c.width = 24; c.height = 16;
      for (let i = 0; i < n; i++) {
        c.getContext("2d").fillStyle = "hsl(" + (i * 7) + ",70%,50%)";
        c.getContext("2d").fillRect(0, 0, 24, 16);
        const blob = await new Promise((res) => c.toBlob(res, "image/png"));
        const up = await a.upload(blob, {type: "image/png"});
        const id = "rb" + String(i).padStart(3, "0");
        await s.doc("ricette/" + id).set({title: "Ricetta " + i, course: "Altro", servings: 2, ingredients: [], steps: [], photoId: up.id, createdAt: i, updatedAt: i});
      }
      const mon = MestoloLogic.mondayOf(new Date());
      await s.doc("piani/" + mon).set({items: [{id: "p1", day: MestoloLogic.dateKey(new Date()), meal: "cena", recipeId: "rb007", servings: 2}]});
    }""", n)


def task_backup(browser):
    srv = Server(DIST)
    ctx, page = new_page(browser)
    open_controlled(page, srv.base)
    seed_many(page, 100)
    page.goto(srv.base + "#impostazioni")
    expect(page.locator("#set-backup")).to_contain_text("Ultimo backup: mai")
    with page.expect_download() as dl:
        page.click("[data-act='backup-export']")
    file = pathlib.Path(tempfile.mkdtemp()) / dl.value.suggested_filename
    dl.value.save_as(file)
    assert re.match(r"mestolo-backup-\d{4}-\d{2}-\d{2}\.json$", file.name), file.name
    data = json.loads(file.read_text())
    assert data["format"] == "mestolo-backup" and data["version"] == 1, data.keys()
    assert len([d for d in data["docs"] if d["path"].startswith("ricette/")]) == 100 and len(data["blobs"]) == 100
    expect(page.locator("#set-backup")).to_contain_text("Ultimo backup: oggi")
    ctx.close()

    # a clean phone gets everything back
    ctx, page = new_page(browser)
    open_controlled(page, srv.base + "#impostazioni")
    page.set_input_files("#set-restore", str(file))
    expect(page.locator("#set-backup-out")).to_contain_text("Ripristinate 100 ricette e 100 foto", timeout=20000)
    page.goto(srv.base + "#ricette")
    expect(page.locator("#count")).to_contain_text("100", timeout=10000)
    page.wait_for_function("[...document.querySelectorAll('img[data-photo]')].some((i) => i.complete && i.naturalWidth === 24)", timeout=10000)
    page.goto(srv.base + "#piano")
    expect(page.locator(".meal[data-meal='cena'] .pitem")).to_contain_text("Ricetta 7", timeout=10000)

    # a bad file changes nothing; a good one over existing data asks first
    bad = pathlib.Path(tempfile.mkdtemp()) / "rotto.json"
    bad.write_text("{non json")
    page.goto(srv.base + "#impostazioni")
    page.set_input_files("#set-restore", str(bad))
    expect(page.locator("#set-backup-out")).to_contain_text("non è un backup di Mestolo")
    page.set_input_files("#set-restore", str(file))
    expect(page.locator(".sheet-q")).to_contain_text("sostituisce tutte le ricette")
    page.click(".sheet-actions [data-act='confirm-ok']")
    expect(page.locator("#set-backup-out")).to_contain_text("Ripristinate 100 ricette", timeout=20000)
    page.goto(srv.base + "#ricette")
    expect(page.locator("#count")).to_contain_text("100", timeout=10000)
    ctx.close()

    # the weekly reminder
    ctx, page = new_page(browser)
    open_controlled(page, srv.base)
    seed(page, "rnag", "Pasta veloce")
    page.evaluate("localStorage.setItem('mestolo-last-backup', String(Date.now() - 8 * 86400000))")
    page.reload()
    expect(page.locator("#backup-nag")).to_contain_text("Ultimo backup: 8 giorni fa", timeout=10000)
    ctx.close()
    srv.close()


# Chrome shares only some file types (a .txt of type text/plain yes, a .json no): this stand-in follows that rule.
SHARE_STUB = """
  navigator.canShare = (d) => !!(d && d.files && d.files.every((f) => /\\.(txt|text)$/.test(f.name) && f.type === "text/plain"));
  navigator.share = async (d) => {
    if (window.__shareFails) throw new DOMException("Permission denied", "NotAllowedError");
    window.__shared = await Promise.all(d.files.map(async (f) => ({name: f.name, type: f.type, text: await f.text()})));
  };
"""


def task_share(browser):
    srv = Server(DIST)
    ctx, page = new_page(browser)
    page.add_init_script(SHARE_STUB)
    open_controlled(page, srv.base)
    seed(page, "rcond1", "Pasta da condividere")
    seed(page, "rcond2", "Torta da condividere")
    page.goto(srv.base + "#impostazioni")
    page.reload()
    page.click("[data-act='backup-export']")
    page.wait_for_function("!!window.__shared", timeout=10000)
    shared = page.evaluate("window.__shared")
    assert len(shared) == 1 and shared[0]["type"] == "text/plain", [(s["name"], s["type"]) for s in shared]
    assert re.match(r"mestolo-backup-\d{4}-\d{2}-\d{2}\.txt$", shared[0]["name"]), shared[0]["name"]
    assert json.loads(shared[0]["text"])["format"] == "mestolo-backup"
    expect(page.locator("#set-backup")).to_contain_text("Ultimo backup: oggi")

    # the restore picker takes the shared .txt back (Android lists only the files it accepts)
    accept = page.get_attribute("#set-restore", "accept")
    assert ".txt" in accept and "text/plain" in accept, accept
    file = pathlib.Path(tempfile.mkdtemp()) / shared[0]["name"]
    file.write_text(shared[0]["text"])
    page.set_input_files("#set-restore", str(file))
    page.click(".sheet-actions [data-act='confirm-ok']")
    expect(page.locator("#set-backup-out")).to_contain_text("Ripristinate 2 ricette", timeout=10000)

    # when Chrome refuses the share (too long after the tap), the file goes to Download and the app says so
    page.evaluate("window.__shareFails = true")
    with page.expect_download() as dl:
        page.click("[data-act='backup-export']")
    assert dl.value.suggested_filename.endswith(".json"), dl.value.suggested_filename
    expect(page.locator("#set-backup-out")).to_contain_text("Download")
    ctx.close()
    srv.close()


SHARE_FORM = """async () => {
  const c = document.createElement("canvas"); c.width = 1; c.height = 1;
  const png = await new Promise((res) => c.toBlob(res, "image/png"));
  const f = document.createElement("form");
  f.id = "share-form"; f.action = "condividi"; f.method = "post"; f.enctype = "multipart/form-data";
  const t = document.createElement("input"); t.name = "text"; t.value = "Ricetta di prova https://www.example.it/r";
  const m = document.createElement("input"); m.type = "file"; m.name = "media";
  const dt = new DataTransfer(); dt.items.add(new File([png], "foto.png", {type: "image/png"})); m.files = dt.files;
  f.append(t, m); document.body.append(f);
}"""

INBOX = """async () => {
  const c = await caches.open("condivisioni");
  const metas = [];
  for (const k of await c.keys()) if (k.url.endsWith(".json")) metas.push(await (await c.match(k)).json());
  const box = await MestoloRuntime.use("inbox");
  const list = await box.list();
  return {metas: metas.map((m) => [m.text, m.files.map((f) => f.type)]),
          list: list.map((x) => [x.text, x.files.map((f) => f.blob.type + " " + (f.blob.size > 0))])};
}"""


def task_condividi(browser):
    # Mestolo is in Android's Share menu: the share is a form POST the service worker keeps, and it survives an update.
    a = pathlib.Path(tempfile.mkdtemp())
    b = pathlib.Path(tempfile.mkdtemp())
    shutil.copytree(DIST, a, dirs_exist_ok=True)
    shutil.copytree(DIST, b, dirs_exist_ok=True)
    version = re.search(r'window\.MESTOLO_VERSION = "([^"]+)"', (DIST / "index.html").read_text()).group(1)
    for name in ("index.html", "sw.js"):
        p = b / name
        p.write_text(p.read_text().replace(version, "versione-b"))
    srv = Server(a)
    ctx, page = new_page(browser)
    open_controlled(page, srv.base)
    cdp = ctx.new_cdp_session(page)
    manifest = json.loads(cdp.send("Page.getAppManifest")["data"])
    assert manifest.get("share_target") == {
        "action": "./condividi", "method": "POST", "enctype": "multipart/form-data",
        "params": {"title": "title", "text": "text", "url": "url", "files": [{"name": "media", "accept": ["image/*", "video/*"]}]}}, manifest.get("share_target")
    page.evaluate(SHARE_FORM)
    with page.expect_navigation():
        page.evaluate("document.getElementById('share-form').submit()")
    page.wait_for_url(re.compile(r"#condividi$"), timeout=10000)
    want = {"metas": [["Ricetta di prova https://www.example.it/r", ["image/png"]]],
            "list": [["Ricetta di prova https://www.example.it/r", ["image/png true"]]]}
    page.wait_for_function("!!window.MestoloRuntime", timeout=10000)
    got = page.evaluate(INBOX)
    assert got == want, got
    page.close()
    srv.directory = str(b)
    again = ctx.new_page()
    again.goto(srv.base + "#impostazioni")
    expect(again.locator("#set-version")).to_contain_text("versione-b", timeout=20000)
    got = again.evaluate(INBOX)
    assert got == want, got
    ctx.close()
    srv.close()


TASKS = {"install": task_install, "offline": task_offline, "update": task_update, "backup": task_backup, "share": task_share,
         "condividi": task_condividi}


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
