"""Exercise only the staged build or its exact hosted counterpart."""
from contextlib import contextmanager
from functools import partial
from hashlib import sha256
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import json
import shutil
import subprocess
import sys
import tempfile
import threading

from playwright.sync_api import sync_playwright, expect
from release import ROOT, WEB, get, stage

SLUG = "tilldrift"


@contextmanager
def website(live):
    if live:
        yield f"https://loaff123.github.io/{SLUG}/"
        return
    with tempfile.TemporaryDirectory() as d:
        stage(Path(d)/SLUG)
        handler = partial(SimpleHTTPRequestHandler, directory=d)
        with ThreadingHTTPServer(("127.0.0.1", 0), handler) as server:
            t = threading.Thread(target=server.serve_forever, daemon=True)
            t.start()
            try:
                yield f"http://127.0.0.1:{server.server_port}/{SLUG}/"
            finally:
                server.shutdown()
                t.join()


def exercise(browser, url, dest, width, height):
    ctx = browser.new_context(viewport={"width": width, "height": height}, accept_downloads=True)
    page = ctx.new_page()
    page.set_default_timeout(6000)
    loc = page.locator
    errors, requests = [], []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('console', lambda m: errors.append(m.text) if m.type in ('warning','error') else None)
    ctx.on('request', lambda r: requests.append((r.method,r.url)))
    ctx.on('requestfailed', lambda r: errors.append(r.url))
    page.on('response', lambda r: errors.append(r.url) if r.status >= 400 else None)

    def size():
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'), width
        assert not page.evaluate("""()=>[...document.querySelectorAll('button,select,input,textarea')]
          .filter(e=>e.getClientRects().length && !(e.textContent.trim() || e.getAttribute('aria-label') || e.labels?.length))
          .map(e=>e.outerHTML)""")

    def shot(lang):
        size()
        page.mouse.move(1,1)
        page.evaluate("window.scrollTo(0,0)")
        page.screenshot(path=dest/f"{lang}-{width}.png",full_page=True)

    page.goto(url)
    expect(loc('#gap')).to_have_text('-12.17')
    page.reload()
    expect(loc('#title')).to_have_text('Price index audit')
    expect(loc('#gap')).to_have_text('-12.17')
    shot('en')
    assert loc("#grid tbody button").first.bounding_box()["height"]<50
    if width<=390:
        assert loc("#grid").evaluate("(el)=>el.scrollWidth>el.clientWidth")
        loc("#grid").evaluate("(el)=>el.scrollLeft=el.scrollWidth")
        assert loc("#grid").evaluate("(el)=>el.scrollLeft>0")
        loc("#grid").evaluate("(el)=>el.scrollLeft=0")
    assert page.get_by_role("heading",name="Price index audit").count()==1
    page.keyboard.press("Tab")
    assert loc("#lang").evaluate("(e)=>document.activeElement===e")
    loc('#lang').press('Enter')
    expect(loc('#title')).to_have_text('价格指数核查')
    loc('#lang').evaluate('(e)=>e.blur()')
    shot('zh')
    assert loc("#grid tbody button").first.bounding_box()["height"]<50
    loc('#lang').click()
    count=len(requests)
    ctx.set_offline(True)
    loc('#cursor').press('ArrowLeft')
    expect(loc('#date')).to_have_text('2025-07')
    loc('#cursor').press('Home')
    expect(loc('#date')).to_have_text('2025-01')
    expect(loc('#exclude')).to_have_value('Espresso')
    expect(loc('#effect')).to_contain_text('-3.00')
    loc('#inspect').press('Enter')
    expect(loc('#hint')).to_contain_text('-9.30')
    expect(loc('#grid')).to_contain_text('26.9% → 43.9%')
    with page.expect_download() as trail:
        loc('#trailCSV').click()
    assert trail.value.path().read_bytes()==get('evidence/espresso.csv')
    loc('#lookup').select_option('House')
    expect(loc('#effect')).to_contain_text('-15.07')
    loc('#tabs button').first.click()
    loc('#exclude').select_option('Espresso')
    loc('#apply').press('Enter')
    expect(loc('#gap')).to_have_text('-3.00')
    expect(loc('#detail')).to_contain_text('Espresso')
    loc('#apply').click()
    expect(loc('#gap')).to_have_text('-12.17')
    page.get_by_role('button',name='House',exact=True).click()
    expect(loc('#effect')).to_contain_text('-15.07')
    loc('#sample').select_option('switch')
    loc('#exclude').select_option('Core')
    expect(loc('#effect')).to_contain_text('No shared items')
    expect(loc('#apply')).to_be_disabled()
    loc('#tabs button').nth(2).click()
    expect(loc('#grid')).to_contain_text('2025-01 ↔ 2025-04')
    size()
    loc('#sample').select_option('power')
    loc('#pager button').last.click()
    expect(loc('#pager')).to_contain_text('13–24')
    loc('#tabs button').nth(1).click()
    expect(loc('#grid')).to_contain_text('2024-12')
    size()
    loc('#file').set_input_files({'name':'invalid.csv','mimeType':'text/csv',
      'buffer':b'month,sku,units,revenue\n2025-01,A,1,10\n2025-01,A,1,3'})
    expect(loc('#message')).to_contain_text('Duplicate')
    expect(loc('#panel')).to_be_hidden()
    expect(loc('#downloads button')).to_have_count(1)
    loc('#file').set_input_files(ROOT/'examples/power.csv')
    expect(loc('#sample')).to_have_value('local')
    expect(loc('#gap')).to_have_text('-0.18')
    expect(loc('#message')).to_be_empty()
    for name in ['input.csv','months.csv','links.csv','items.csv','audit.json']:
        with page.expect_download() as download:
            page.get_by_role('button',name=name,exact=True).click()
        d=download.value
        assert d.suggested_filename==name
        expected=get('examples/power.csv') if name=='input.csv' else (dest/'cli'/name).read_bytes()
        assert d.path().read_bytes()==expected,name
    loc('summary').click()
    size()
    # Verify previously failing long labels and overflow paths.
    loc('#file').set_input_files({'name':'long.csv','mimeType':'text/csv',
      'buffer':get('examples/sale.csv').replace(b'Espresso',b'W'*40)})
    expect(loc('#exclude')).to_have_value('W'*40)
    loc('#apply').click()
    expect(loc('#note')).to_contain_text('W'*40)
    size()
    extreme=['month,sku,units,revenue']
    for i in range(24):
        m=f'{2023+i//12}-{1+i%12:02}'
        extreme.append(m+',A,1,0.0001')
        if i:
            extreme.append(f'{m},X{i-1},0.0001,1000000000')
        if i<23:
            extreme.append(f'{m},X{i},1000000000,0.0001')
    loc('#file').set_input_files({'name':'range.csv','mimeType':'text/csv',
      'buffer':'\n'.join(extreme).encode()})
    expect(loc('#path')).to_contain_text('Log points')
    assert all(t not in loc('#chart').inner_html() for t in ['NaN','Infinity'])
    size()
    assert len(requests)==count
    ctx.set_offline(False)
    assert all(m=='GET' and u.startswith(url) and u[len(url):] in WEB+[''] for m,u in requests),requests
    assert not errors,errors
    if width==1366:
        # Use the same browser network stack for verification. A separate
        # APIRequestContext can have different DNS and proxy routing.
        assets=ctx.new_page()
        for name in WEB:
            if name=='.nojekyll':
                continue
            resp=assets.goto(url+('' if name=='index.html' else name),wait_until='load')
            assert resp.ok and sha256(resp.body()).digest()==sha256(get(name)).digest(),name
        assets.close()
        assert not errors,errors
    ctx.close()
    print('PASS',width,height,'assets, layout, keyboard, both languages, exclusion, coverage, broken match, local import, downloads',flush=True)


if __name__=='__main__':
    if not __debug__:
        sys.exit('Assertions required')
    dest=Path(sys.argv[1]).resolve()
    dest.mkdir()
    subprocess.run(['node','cli.mjs','export','examples/power.csv',dest/'cli'],
                   cwd=ROOT,check=True,stdout=subprocess.DEVNULL)
    with website('--live' in sys.argv) as url, sync_playwright() as p:
        browser=p.chromium.launch(executable_path=shutil.which('chromium'))
        print(url,browser.version,flush=True)
        for dims in [(1366,900),(390,844),(320,720),(768,1024)]:
            exercise(browser,url,dest,*dims)
        browser.close()
