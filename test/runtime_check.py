"""Checks of Mestolo's local runtime (src/runtime) in headless Chromium, served over http.

Usage: python3 test/runtime_check.py [task ...]   (default: every task)
"""
import functools
import http.server
import pathlib
import sys
import threading

from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
errors = []


class Handler(http.server.SimpleHTTPRequestHandler):
    """Serves the repository; /sw.js comes from public/ so its scope covers the test page."""

    def translate_path(self, path):
        if path.split("?")[0] == "/sw.js":
            return str(ROOT / "public" / "sw.js")
        return super().translate_path(path)

    def log_message(self, *a):
        pass


def serve():
    handler = functools.partial(Handler, directory=str(ROOT))
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, "http://127.0.0.1:%d/" % srv.server_address[1]


def expected_404(m):
    """A deleted photo answers 404 on purpose: that console line is not an error of the app."""
    return "404" in m.text and "/_blob/" in (m.location or {}).get("url", "")


def new_page(browser, base):
    ctx = browser.new_context()
    page = ctx.new_page()
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" and not expected_404(m) else None)
    page.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))
    page.goto(base + "test/runtime.html")
    return ctx, page


def task_db(browser, base):
    ctx, page = new_page(browser, base)
    r = page.evaluate("""async () => {
      const s = await MestoloDB.open("t-db");
      const d = {title: "Torta", list: [1, 2], nested: {x: 1}};
      await s.doc("ricette/r1").set(d);
      d.title = "cambiato dopo";
      const snap = await s.doc("ricette/r1").get();
      const got = snap.data();
      got.list.push(3);
      const again = (await s.doc("ricette/r1").get()).data();
      return {exists: snap.exists, id: snap.id, again, meta: snap.metadata};
    }""")
    assert r == {"exists": True, "id": "r1", "again": {"title": "Torta", "list": [1, 2], "nested": {"x": 1}},
                 "meta": {"fromCache": False, "hasPendingWrites": False}}, r

    r = page.evaluate("""async () => {
      const s = await MestoloDB.open("t-db");
      await s.doc("piani/w1").set({a: 1, b: 1});
      await s.doc("piani/w1").update({b: 2, c: 3});
      const merged = (await s.doc("piani/w1").get()).data();
      let missing = null;
      try { await s.doc("piani/nessuno").update({a: 1}); } catch (e) { missing = e.code; }
      await s.doc("piani/w1").delete();
      const gone = await s.doc("piani/w1").get();
      return {merged, missing, goneExists: gone.exists, goneData: gone.data() === undefined};
    }""")
    assert r == {"merged": {"a": 1, "b": 2, "c": 3}, "missing": "invalid_argument", "goneExists": False, "goneData": True}, r

    r = page.evaluate("""async () => {
      const s = await MestoloDB.open("t-col");
      await s.doc("ricette/a").set({n: 1});
      await s.doc("ricette/a/extra/x").set({deep: true});
      const seen = [];
      const off = s.collection("ricette").onSnapshot((q) => seen.push(q.docs.map((d) => d.id).join(",")));
      const wait = () => new Promise((res) => setTimeout(res, 150));
      await wait();
      await s.doc("ricette/b").set({n: 2});
      await wait();
      await s.doc("piani/w").set({x: 1});
      await wait();
      await s.doc("ricette/a").delete();
      await wait();
      off();
      await s.doc("ricette/c").set({n: 3});
      await wait();
      const q = await s.collection("ricette").get();
      const docSeen = [];
      const off2 = s.doc("spesa/w").onSnapshot((d) => docSeen.push(d.exists));
      await wait();
      await s.doc("spesa/w").set({checked: []});
      await wait();
      off2();
      return {seen, size: q.size, empty: q.empty, changes: q.docChanges().length, docSeen};
    }""")
    assert r == {"seen": ["a", "a,b", "b"], "size": 2, "empty": False, "changes": 0, "docSeen": [False, True]}, r

    page.reload()
    r = page.evaluate("""async () => {
      const s = await MestoloDB.open("t-db");
      return (await s.doc("ricette/r1").get()).data().title;
    }""")
    assert r == "Torta", r

    r = page.evaluate("""async () => {
      await new Promise((res, rej) => {
        const o = indexedDB.open("t-old", 1);
        o.onupgradeneeded = () => {
          o.result.createObjectStore("docs", {keyPath: "path"});
          o.result.createObjectStore("blobs", {keyPath: "id"});
          o.result.createObjectStore("docs-extra-left-alone");
        };
        o.onsuccess = () => {
          const tx = o.result.transaction("docs", "readwrite");
          tx.objectStore("docs").put({path: "ricette/vecchia", data: {title: "Vecchia"}});
          tx.oncomplete = () => { o.result.close(); res(); };
          tx.onerror = () => rej(tx.error);
        };
        o.onerror = () => rej(o.error);
      });
      const s = await MestoloDB.open("t-old");
      const all = await s.allDocs();
      return {title: (await s.doc("ricette/vecchia").get()).data().title, all, idb: s.idb.name};
    }""")
    assert r == {"title": "Vecchia", "all": [{"path": "ricette/vecchia", "data": {"title": "Vecchia"}}], "idb": "t-old"}, r
    ctx.close()


def task_foto(browser, base):
    ctx, page = new_page(browser, base)
    page.evaluate("""async () => {
      await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;
    }""")
    page.reload()
    page.wait_for_function("!!navigator.serviceWorker.controller")
    r = page.evaluate("""async () => {
      const c = document.createElement("canvas");
      c.width = 40; c.height = 30;
      c.getContext("2d").fillRect(0, 0, 40, 30);
      const blob = await new Promise((res) => c.toBlob(res, "image/png"));
      const a = MestoloAssets.create(await MestoloDB.open("mestolo"));
      const up = await a.upload(blob, {type: "image/png"});
      const back = await a.get(up.id);
      const img = new Image();
      await new Promise((res, rej) => { img.onload = res; img.onerror = () => rej(new Error("img error")); img.src = up.url; });
      const list = await a.list();
      const del = await a.delete(up.id);
      const after = await fetch(up.url);
      return {idLen: up.id.length, url: up.url === "_blob/" + up.id, size: up.sizeBytes === blob.size, type: up.contentType,
              backSize: back.size === blob.size, width: img.naturalWidth, listed: list.assets.some((x) => x.id === up.id),
              del: del.deleted, status: after.status, gone: (await a.get(up.id)) === null};
    }""")
    assert r == {"idLen": 32, "url": True, "size": True, "type": "image/png", "backSize": True, "width": 40, "listed": True,
                 "del": True, "status": 404, "gone": True}, r
    r = page.evaluate("""async () => {
      const a = MestoloAssets.create(await MestoloDB.open("mestolo"));
      const real = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function () { throw new DOMException("full", "QuotaExceededError"); };
      try { await a.upload(new Blob(["x"], {type: "image/jpeg"}), {type: "image/jpeg"}); return "no error"; }
      catch (e) { return e.code; }
      finally { IDBObjectStore.prototype.put = real; }
    }""")
    assert r == "quota_or_state", r
    ctx.close()


def task_inbox(browser, base):
    # What other apps share waits in the "condivisioni" cache, in order, with its files, until the app removes it.
    ctx, page = new_page(browser, base)
    r = page.evaluate("""async () => {
      const c = document.createElement("canvas"); c.width = 1; c.height = 1;
      const png = await new Promise((res) => c.toBlob(res, "image/png"));
      const box = MestoloInbox.create(caches, new URL("./", location.href).href);
      await box.save({id: "sb", at: 2000, title: "", text: "secondo", url: "", files: []});
      await box.save({id: "sa", at: 1000, title: "Torta", text: "primo", url: "https://www.example.it/r", files: [
        {name: "vecchio.png", type: "image/png", size: png.size, blob: png}, {name: "altro.png", type: "image/png", size: png.size, blob: png}]});
      await box.save({id: "sa", at: 1000, title: "Torta", text: "primo", url: "https://www.example.it/r", files: [
        {name: "foto.png", type: "image/png", size: png.size, blob: png}]});
      const list = await box.list();
      const f = list[0].files[0];
      const out = {ids: list.map((x) => x.id), first: [list[0].title, list[0].text, list[0].url], files: list[0].files.length,
                   name: f.name, type: f.type, size: f.size === png.size, blobType: f.blob.type, blobSize: f.blob.size === png.size};
      await box.remove("sa");
      out.after = (await box.list()).map((x) => x.id);
      out.keys = (await (await caches.open("condivisioni")).keys()).map((k) => k.url.split("/condivisioni/")[1]).sort();
      return out;
    }""")
    assert r == {"ids": ["sa", "sb"], "first": ["Torta", "primo", "https://www.example.it/r"], "files": 1, "name": "foto.png",
                 "type": "image/png", "size": True, "blobType": "image/png", "blobSize": True, "after": ["sb"], "keys": ["sb.json"]}, r
    page.reload()
    r = page.evaluate("""async () => (await MestoloInbox.create(caches, new URL("./", location.href).href).list()).map((x) => [x.id, x.text])""")
    assert r == [["sb", "secondo"]], r
    r = page.evaluate("""async () => {
      const c = document.createElement("canvas"); c.width = 1; c.height = 1;
      const png = await new Promise((res) => c.toBlob(res, "image/png"));
      const box = MestoloInbox.create(caches, new URL("./", location.href).href);
      await box.save({id: "sc", at: 3000, title: "", text: "terzo", url: "", files: [{name: "f.png", type: "image/png", size: png.size, blob: png}],
                      state: {text: "Errore", more: true, at: 9}});
      const before = (await box.list()).find((x) => x.id === "sc");
      await box.setState("sc", {text: "Altro errore", at: 10});
      const after = (await box.list()).find((x) => x.id === "sc");
      await box.setState("sc", null);
      const cleared = (await box.list()).find((x) => x.id === "sc");
      const untouched = (await box.list()).find((x) => x.id === "sb");
      return {before: before.state, after: after.state, files: after.files.length, blob: after.files[0].blob.size === png.size,
              cleared: cleared.state, untouched: untouched.state};
    }""")
    assert r == {"before": {"text": "Errore", "more": True, "at": 9}, "after": {"text": "Altro errore", "at": 10}, "files": 1, "blob": True,
                 "cleared": None, "untouched": None}, r
    ctx.close()


TASKS = {"db": task_db, "foto": task_foto, "inbox": task_inbox}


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
