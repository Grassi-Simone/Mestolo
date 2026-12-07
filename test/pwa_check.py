"""Checks that dist/ is an installable app that works offline and updates itself.

Usage: node build.mjs && python3 test/pwa_check.py [task ...]
"""
import http.server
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


TASKS = {"install": task_install, "offline": task_offline, "update": task_update}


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
