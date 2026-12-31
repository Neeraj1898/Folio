from playwright.sync_api import sync_playwright
import os, tempfile

tmp = tempfile.TemporaryDirectory()
os.environ["FOLIO_DATA"] = tmp.name
from app import app
from werkzeug.serving import make_server
from threading import Thread

server = make_server("127.0.0.1", 0, app, threaded=True)
Thread(target=server.serve_forever, daemon=True).start()
with sync_playwright() as p:
    b = p.chromium.launch()
    t = b.new_page()
    t.set_default_timeout(4000)
    errors = []
    t.on("pageerror", lambda e: errors.append(str(e)))
    t.on("console", lambda e: print(e.text) if e.type == "error" else None)
    t.goto("http://127.0.0.1:" + str(server.server_port))

    def click(s):
        t.get_by_text(s, exact=True).first.click()

    def fill(n, v):
        t.locator("[name=" + n + "]").first.fill(v)

    t.set_default_timeout(25000)
    click("New course")
    fill("title", "Developer player check")
    fill("urls", "https://youtu.be/M7lc1UVf-VE")
    fill("text", "[00:23] Local timestamp verification text.")
    click("Generate course")
    click("Open")
    click("Start next lesson")
    click("Video")
    t.wait_for_selector("iframe")
    src = t.locator("iframe").get_attribute("src")
    assert "start=23" in src and "M7lc1UVf-VE" in src, src
    t.wait_for_function('typeof player.getCurrentTime==="function"')
    print("Player API initialized with start=23", errors)
    b.close()
