#!/usr/bin/env python3
"""Capture SENJA DUEL screenshots with Patchright (localhost only).

Serves repo/game/ with `node serve.ts` on port 8123, opens each shot URL
(?shot=cover|clash|super|results) at a 1280x720 viewport, waits for the
canvas to paint, and saves a JPEG (quality 88) into repo/screenshots/.

Usage: python3 tools/capture-shots.py [--port 8123]
"""
import subprocess
import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent.parent
SHOTS = ["cover", "clash", "super", "results"]
NAMES = {
    "cover": "1-cover.jpg",
    "clash": "2-clash.jpg",
    "super": "3-super.jpg",
    "results": "4-results.jpg",
}


def main() -> int:
    port = 8123
    if "--port" in sys.argv:
        port = int(sys.argv[sys.argv.index("--port") + 1])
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
            out_dir = HERE / "screenshots"
            out_dir.mkdir(exist_ok=True)
            for shot in SHOTS:
                page.goto(f"http://localhost:{port}/index.html?shot={shot}&seed=7")
                page.wait_for_timeout(1200)
                path = out_dir / NAMES[shot]
                page.screenshot(path=str(path), type="jpeg", quality=88)
                print(f"{NAMES[shot]}: {path.stat().st_size} bytes")
            browser.close()
            if errors:
                print("CONSOLE ERRORS:", errors)
                return 1
        return 0
    finally:
        serve.terminate()


if __name__ == "__main__":
    raise SystemExit(main())
