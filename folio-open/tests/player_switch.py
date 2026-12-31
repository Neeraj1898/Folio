"""Regression test for stacking players when changing part length."""
import sys
from urllib.parse import urlparse, parse_qs
from playwright.sync_api import sync_playwright

def check(engine, width, public_url=None):
    browser=engine.launch()
    page=browser.new_page(viewport={"width":width,"height":850})
    page.set_default_timeout(15000)
    errors=[]
    page.on("pageerror",lambda e:errors.append(str(e)))
    if not public_url:
        page.route("**/api/courses",lambda r:r.fulfill(json=[dict(id="linux",title="Linux",author="Test",lessons=[dict(title="Linux",video="ZuR0yvsMIkc",start=0,body="")])]))
        page.route("**/api/source?*",lambda r:r.fulfill(json=dict(cues=[])))
        page.route("https://www.youtube-nocookie.com/**",lambda r:r.fulfill(content_type="text/html",body="<html>Player</html>"))
    page.goto(public_url or "http://127.0.0.1:8894/#linux",wait_until="domcontentloaded")
    frames=page.locator(".reader iframe")
    frames.first.wait_for()
    frames.first.evaluate("el=>el.dataset.original='yes'")
    page.locator(".picker select").select_option("4")
    page.get_by_text("Mark complete",exact=True).click()
    assert page.locator(".completion").inner_text().startswith("10:00 of")
    frozen=frames.first.get_attribute("src")
    assert "start=2400" in frozen
    time=2400
    if not public_url:
        # Simulate the iframe reporting 46:15, inside the fifth ten-minute part.
        time=2775
        frames.first.evaluate("""el=>window.dispatchEvent(new MessageEvent('message',{
          origin:'https://www.youtube-nocookie.com', source:el.contentWindow,
          data:JSON.stringify({event:'infoDelivery',info:{currentTime:2775.5}})}))""")
    for size,count in [(15,19),(20,14),(10,28),(20,14),(15,19),(15,19)]:
        page.get_by_text(str(size)+" min",exact=True).click()
        assert frames.count()==1 and frames.first.get_attribute("data-original")=="yes"
        assert page.locator("aside button").count()==count
        part=time//(size*60)
        assert page.locator(".picker select").input_value()==str(part)
        assert frames.first.get_attribute("src")==frozen
        assert page.locator(".completion").inner_text().startswith("10:00 of")
        assert page.locator("aside button.on").count()==1
        if size==10:
            assert page.get_by_text("Completed",exact=True).count()==1
        else:
            assert "complete" in page.locator("aside button.on").inner_text()
    if not public_url:
        # 46:15 now belongs to the 45:00–60:00 part. Its old end was 50:00.
        child=frames.first.content_frame.locator("body")
        child.evaluate("""()=>{window.pauses=0;window.addEventListener('message',e=>{
           if(JSON.parse(e.data).func==='pauseVideo')window.pauses++
        })}""")
        for at,expected in [(3001,0),(3599,0),(3600,1)]:
            child.evaluate("""(_,time)=>parent.postMessage(JSON.stringify({event:'infoDelivery',
              info:{currentTime:time}}),'*')""",at)
            page.wait_for_timeout(150)
            assert child.evaluate("()=>window.pauses")==expected
        time=3599
    page.reload(wait_until="domcontentloaded")
    frames.first.wait_for()
    assert page.locator("aside button").count()==19
    assert page.locator(".completion").inner_text().startswith("10:00 of")
    assert page.locator(".picker select").input_value()==str(time//900)
    assert int(parse_qs(urlparse(frames.first.get_attribute("src")).query)["start"][0])==time
    frames.first.evaluate("el=>el.dataset.original='yes'")
    page.get_by_text("Theater mode",exact=True).click()
    page.get_by_text("Next lesson",exact=True).click()
    assert frames.count()==1 and frames.first.get_attribute("data-original")=="yes"
    assert not errors,errors
    print(engine.name,width,"passed",flush=True)
    browser.close()

with sync_playwright() as p:
    url=sys.argv[1] if len(sys.argv)>1 else None
    check(p.webkit,1440,url)
    check(p.chromium,390,url)
