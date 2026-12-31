"""Run against an isolated localhost preview with the D1 schema installed."""
from playwright.sync_api import sync_playwright
import sys
URL="http://127.0.0.1:8894"
fixture="""[00:12] Trees absorb carbon dioxide through leaves. Roots bring water from soil.
[00:45] Forests provide habitats for birds and animals.
[10:00] A triangle contains three sides and three angles.
[10:12] Equal lengths define an equilateral triangle.
[11:00] Parallel lines never intersect."""
def run(browser,width):
    t=browser.new_page(viewport={"width":width,"height":840})
    errors=[]
    t.on('pageerror',lambda e:errors.append(str(e)))
    t.on('dialog',lambda d:d.accept())
    t.route("https://www.youtube-nocookie.com/**",lambda r:r.fulfill(body="<html>Preview</html>",content_type="text/html"))
    t.route("**/api/source?*",lambda r:r.fulfill(json=dict(title='Timed lecture',duration=1800,cues=[],chapters=[])))
    t.set_default_timeout(8500)
    t.goto(URL)
    t.wait_for_timeout(600)
    def click(x):t.get_by_text(x,exact=True).first.click()
    click("New course")
    t.locator('textarea').first.fill("https://youtu.be/M7lc1UVf-VE")
    click('Generate course')
    t.locator('.lesson').first.wait_for()
    assert t.locator('.lesson').count()==3
    click("Publish course")
    t.locator('.reader').wait_for()
    assert t.locator('.quiz').count()==0
    t.locator(".captionTools summary").click()
    t.locator(".captionTools textarea").fill(fixture)
    click("Generate study material")
    t.locator(".quiz").wait_for()
    assert "Trees" in t.locator(".keyNotes").inner_text()
    assert 'triangle' not in t.locator(".keyNotes").inner_text()
    t.locator('.quiz button').first.click()
    t.locator('.right').wait_for()
    t.locator('.reader iframe').evaluate("el=>el.dataset.check='unchanged'")
    click('Theater mode')
    assert t.locator('.reader.theater iframe').get_attribute('data-check')=='unchanged'
    t.locator('.themeToggle').click()
    assert t.locator('html').get_attribute('data-theme')=='dark'
    assert t.evaluate('document.documentElement.scrollWidth')<=width
    t.keyboard.press('Escape')
    click('Next lesson')
    assert "triangle" in t.locator(".keyNotes").inner_text()
    assert "Trees" not in t.locator(".keyNotes").inner_text()
    t.locator('.keyNotes button').first.click()
    assert 'start=600&end=1200' in t.locator('.reader iframe').get_attribute('src')
    click('Next lesson')
    assert t.locator('.quiz').count()==0
    t.reload()
    t.locator('.quiz').wait_for()
    assert t.locator('html').get_attribute('data-theme')=='dark'
    t.locator(".captionTools summary").click()
    with t.expect_response(lambda r:'/api/courses' in r.url and r.request.method=='POST') as res:
        click('Publish notes and quizzes')
    assert res.value.ok, res.value.status
    other=browser.new_page()
    other.goto(t.url)
    other.locator('.quiz').wait_for(timeout=10000)
    assert 'Trees' in other.locator('.keyNotes').inner_text()
    assert other.get_by_text('Unpublish').count()==0
    click("Unpublish")
    t.locator('.hero').wait_for()
    assert not errors,errors
    print('Passed',width,flush=True)
with sync_playwright() as p:
    for name,width in [('chromium',390),('webkit',375),('firefox',1280)]:
        if len(sys.argv)>1 and name not in sys.argv[1:]:continue
        print(name,flush=True)
        b=getattr(p,name).launch()
        try:run(b,width)
        finally:b.close()
