#!/usr/bin/env python3
"""Browser checks for Sundial.  Run:  python3 tools/e2e.py

Starts the page on a local server, drives a real Chromium, and asserts the
things a person would check by hand.  Playwright is a development tool only;
it is not part of the shipped page.
"""

import functools
import http.server
import json
import pathlib
import socketserver
import sys
import threading

from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
PORT = 8130
BASE = f"http://127.0.0.1:{PORT}/index.html?week=2026-12-14&now=2026-12-14T16:05"
LATER = f"http://127.0.0.1:{PORT}/index.html?week=2026-12-14&now=2026-12-16T19:30"

results = []


def check(name, condition, detail=""):
    results.append((name, bool(condition), detail))
    if not condition:
        print(f"FAIL  {name} {detail}")


def serve():
    socketserver.TCPServer.allow_reuse_address = True
    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(ROOT))
    httpd = socketserver.TCPServer(("127.0.0.1", PORT), handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd


def main():
    httpd = serve()
    console_errors, external = [], []
    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page(viewport={"width": 1440, "height": 1000})
        page.on("console", lambda m: console_errors.append(m.text) if m.type == "error" else None)
        page.on("pageerror", lambda e: console_errors.append(str(e)))
        page.on(
            "request",
            lambda r: external.append(r.url)
            if not r.url.startswith(f"http://127.0.0.1:{PORT}") else None,
        )

        # --- today -------------------------------------------------------
        page.goto(BASE, wait_until="load")
        page.wait_for_selector(".view-today")
        check("today renders a heading", page.locator("h1").inner_text().startswith("Monday"))
        check("today shows sittings", page.locator(".view-today .block").count() >= 1)
        check("dial is an svg with a label", page.locator("svg.dial[aria-label]").count() == 1)
        check("readiness is a percentage", "%" in page.locator(".big-number").inner_text())

        # text alternative
        page.click("summary")
        rows = page.locator(".text-alt tbody tr").count()
        check("the dial has a 24-row text table", rows == 24, f"rows={rows}")

        # --- week --------------------------------------------------------
        page.goto(BASE + "#/week", wait_until="load")
        page.wait_for_selector(".view-week")
        cells = page.locator(".heat .cell").count()
        check("the week heatmap has 168 cells", cells == 168, f"cells={cells}")
        check("each task lists what it gets", page.locator(".task-table tbody tr").count() >= 5)

        # --- plan: miss a sitting, then undo -----------------------------
        page.goto(LATER + "#/plan", wait_until="load")
        page.wait_for_selector(".view-plan")
        before = page.locator(".view-plan .block").count()
        missed = page.locator(".view-plan button.danger").first
        missed.scroll_into_view_if_needed()
        missed.click()
        page.wait_for_selector(".banner")
        banner = page.locator(".banner").inner_text()
        check("a missed sitting produces a banner with a percentage", "%" in banner, banner)
        check("the banner offers an undo", page.locator(".banner button.link").count() == 1)
        page.click(".banner button.link")
        page.wait_for_timeout(200)
        check("undo removes the banner", page.locator(".banner").count() == 0)
        after = page.locator(".view-plan .block").count()
        check("undo restores the plan", after == before, f"{before} -> {after}")

        # --- how ---------------------------------------------------------
        page.goto(BASE + "#/how", wait_until="load")
        page.wait_for_selector(".view-how")
        text = page.inner_text(".view-how")
        for needle in ["two-process", "forgetting curve", "What this is not", "Privacy", "AI"]:
            check(f"how-it-works mentions {needle!r}", needle.lower() in text.lower())

        # --- reading settings -------------------------------------------
        page.goto(BASE, wait_until="load")
        page.click('[data-setting="large"]')
        big = page.evaluate("getComputedStyle(document.documentElement).fontSize")
        page.click('[data-setting="large"]')
        small = page.evaluate("getComputedStyle(document.documentElement).fontSize")
        check("larger text changes the root font size", big != small, f"{big} vs {small}")

        # --- keyboard ----------------------------------------------------
        page.goto(BASE, wait_until="load")
        page.keyboard.press("Tab")
        focused = page.evaluate("document.activeElement.className")
        check("the first Tab reaches the skip link", "skip" in focused, focused)

        # --- phone width -------------------------------------------------
        phone = browser.new_page(viewport={"width": 390, "height": 844})
        phone.goto(BASE, wait_until="load")
        phone.wait_for_selector(".view-today")
        overflow = phone.evaluate("document.documentElement.scrollWidth - window.innerWidth")
        check("no horizontal scroll at 390 px", overflow <= 1, f"overflow={overflow}px")

        # --- promises ----------------------------------------------------
        check("no console errors", not console_errors, "; ".join(console_errors[:3]))
        check("no request leaves the page", not external, "; ".join(external[:3]))

        browser.close()
    httpd.shutdown()

    passed = sum(1 for _, ok, _ in results if ok)
    print(f"\n{passed}/{len(results)} checks passed")
    out = {"checks": [{"name": n, "ok": ok, "detail": d} for n, ok, d in results], "passed": passed,
           "total": len(results)}
    (ROOT / "docs" / "e2e.json").write_text(json.dumps(out, indent=2))
    return 0 if passed == len(results) else 1


if __name__ == "__main__":
    sys.exit(main())
