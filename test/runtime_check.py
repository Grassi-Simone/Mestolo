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


def serve():
    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(ROOT))
    handler.log_message = lambda *a: None
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, "http://127.0.0.1:%d/" % srv.server_address[1]


def new_page(browser, base):
    ctx = browser.new_context()
    page = ctx.new_page()
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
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


TASKS = {"db": task_db}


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
