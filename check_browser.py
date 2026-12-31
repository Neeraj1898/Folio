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

    try:
        t.wait_for_selector(".hero")
        t.screenshot(path="/tmp/folio-home.png")
        for name in [
            "My courses",
            "Study planner",
            "Roadmaps",
            "Notes",
            "Quizzes",
            "Analytics",
            "Bookmarks",
            "Settings",
            "Dashboard",
        ]:
            t.locator("aside").get_by_text(name, exact=True).click()
        click("New course")
        fill("title", "Browser course")
        fill("text", "[00:12] Geometry studies shapes. Triangles have three sides.")
        click("Generate course")
        t.wait_for_selector(".cover")
        t.reload()
        t.locator("aside").get_by_text("My courses").click()
        click("Open")
        click("Start next lesson")
        fill("note", "Test note")
        click("Save note")
        t.wait_for_selector("#lessonNotes .card")
        click("Bookmark")
        t.wait_for_selector("#lessonNotes .card:nth-child(2)")
        click("Edit quiz")
        t.locator("dialog .stack button").first.click()
        fill("explanation", "Verified answer")
        t.locator("dialog button.primary").click()
        t.wait_for_selector("text=Review questions")
        t.keyboard.press("Escape")
        click("Quiz")
        click("Check answer")
        click("Next question")
        t.keyboard.press("Escape")
        t.locator("aside").get_by_text("Study planner").click()
        t.locator('button[aria-label="check"]').first.click()
        t.wait_for_selector("text=/1 sessions complete/")
        t.locator("aside").get_by_text("My courses").click()
        click("Open")
        click("Placement test")
        for _ in range(2):
            click("Check answer")
            t.locator("dialog button.primary").click()
        click("View learning path")
        t.get_by_text("Study", exact=True).first.click()
        t.wait_for_selector('button[aria-label="Completed"]')
        t.locator("aside").get_by_text("Settings").click()
        fill("name", "Local Test")
        fill("password", "password-test-1")
        click("Save")
        click("Lock")
        t.wait_for_selector("dialog[open]")
        t.locator("dialog input").fill("password-test-1")
        click("Sign in")
        t.wait_for_selector(".hero")
        t.locator("aside").get_by_text("Roadmaps").click()
        click("New roadmap")
        fill("title", "Math")
        click("Save")
        click("Add stage")
        fill("title", "Intro")
        click("Save")
        t.wait_for_selector("text=1. Intro")
        click("Share")
        t.wait_for_selector("[name=link]")
        link = t.locator("[name=link]").input_value()
        assert "Intro" in t.request.get(link).text()
        click("Revoke")
        t.wait_for_selector("dialog", state="hidden")
        assert t.request.get(link).status == 404
        t.set_viewport_size(dict(width=375, height=780))
        t.reload()
        t.wait_for_selector(".hero")
        assert t.evaluate("document.documentElement.scrollWidth") <= 375
        assert not errors, errors
        print("Browser passed")
    finally:
        print(errors, t.locator("body").inner_text()[-350:])
        b.close()
