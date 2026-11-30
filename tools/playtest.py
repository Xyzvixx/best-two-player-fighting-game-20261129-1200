#!/usr/bin/env python3
"""Interactive play test for SENJA DUEL (localhost only).

Serves repo/game/, opens the title screen, navigates the menu with the
keyboard, starts a versus match, plays a few moves, and saves screenshots.
Fails (exit 1) on any console error or page error.
"""
import subprocess
import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent.parent


def main() -> int:
    port = 8125
    serve = subprocess.Popen(
        ["node", "serve.ts", str(port)],
        cwd=HERE,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
    )
    try:
        time.sleep(1.5)
        from patchright.sync_api import sync_playwright

        with sync_playwright() as pw:
            browser = pw.chromium.launch(
                headless=True,
                executable_path="/home/hatch/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome",
                args=["--no-sandbox"],
            )
            page = browser.new_page(viewport={"width": 1280, "height": 720})
            errors = []
            page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
            page.on("pageerror", lambda e: errors.append(str(e)))
            out = HERE.parent / "playtest"
            out.mkdir(exist_ok=True)
            page.goto(f"http://localhost:{port}/index.html")
            page.wait_for_timeout(1000)
            page.screenshot(path=str(out / "0-title.jpg"), type="jpeg", quality=88)
            # Title menu: down once -> ARCADE, up once -> VERSUS, Enter -> select.
            page.keyboard.press("KeyS")
            page.wait_for_timeout(200)
            page.keyboard.press("KeyW")
            page.wait_for_timeout(200)
            page.keyboard.press("Enter")
            page.wait_for_timeout(800)
            page.screenshot(path=str(out / "1-select.jpg"), type="jpeg", quality=88)
            # Select screen: Enter starts the versus match.
            page.keyboard.press("Enter")
            page.wait_for_timeout(1500)
            # Intro is 90 ticks (~1.5s); walk P1 right and jab, P2 jumps.
            page.keyboard.down("KeyD")
            page.wait_for_timeout(900)
            page.keyboard.up("KeyD")
            page.keyboard.press("KeyF")
            page.wait_for_timeout(300)
            page.keyboard.press("ArrowUp")
            page.wait_for_timeout(400)
            page.keyboard.press("KeyH")
            page.wait_for_timeout(800)
            page.screenshot(path=str(out / "2-fight.jpg"), type="jpeg", quality=88)
            # Pause overlay, then resume.
            page.keyboard.press("KeyP")
            page.wait_for_timeout(400)
            page.screenshot(path=str(out / "3-pause.jpg"), type="jpeg", quality=88)
            page.keyboard.press("KeyP")
            page.wait_for_timeout(400)
            browser.close()
            if errors:
                print("CONSOLE/PAGE ERRORS:", errors)
                return 1
            print("playtest OK: 0 console/page errors")
            return 0
    finally:
        serve.terminate()


if __name__ == "__main__":
    raise SystemExit(main())
