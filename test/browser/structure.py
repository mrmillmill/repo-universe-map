"""Browser test for the Meaning / Structure link toggle."""
import asyncio
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--no-sandbox'])
        pg = await b.new_page(viewport={'width':1360,'height':820}); errs=[]
        pg.on('pageerror', lambda e: errs.append(str(e)))
        async def route(r):
            u=r.request.url
            if 'three.min.js' in u: await r.fulfill(path='node_modules/three/build/three.min.js', content_type='application/javascript')
            elif 'localhost' in u: await r.continue_()
            else: await r.abort()
        await pg.route('**/*', route)
        await pg.goto('http://localhost:8765/index.html'); await pg.wait_for_timeout(1500)
        print('toggle visible:', await pg.is_visible('#linkSeg'))
        await pg.click('#rotate'); await pg.wait_for_timeout(400)
        cam0 = await pg.evaluate("document.querySelector('.tlabel').style.transform")
        await pg.click('#linksStructure'); await pg.wait_for_timeout(1200)
        cam1 = await pg.evaluate("document.querySelector('.tlabel').style.transform")
        print('camera kept on toggle:', cam0 == cam1, '| note:', (await pg.inner_text('#linkNote'))[:60], '| line labels:', await pg.evaluate("[...document.querySelectorAll('.llabel')].map(e=>e.textContent).join(' ; ')"))
        print('pressed:', await pg.get_attribute('#linksStructure','aria-pressed'))
        await pg.screenshot(path='test/browser/structure.png')
        await pg.click('#viewList'); await pg.wait_for_timeout(400)
        rows = await pg.evaluate("[...document.querySelectorAll('#rows tr')].slice(0,4).map(r=>r.innerText.replace(/\\t/g,' | ')).join('\\n')")
        print('list (structure mode, sorted by links):\n' + rows)
        await pg.click('#rows tr:first-child .rowname'); await pg.wait_for_timeout(600); await pg.click('#viewMap'); await pg.wait_for_timeout(7000)
        print('detail:', await pg.inner_text('#dName'), '| built with:', await pg.inner_text('#dLang'), '|', await pg.inner_text('#dNearTitle'), ':', (await pg.inner_text('#dNear')).replace('\n',' / ')[:200])
        await pg.click('#dClose'); await pg.click('#linksMeaning'); await pg.wait_for_timeout(800)
        print('back to meaning:', await pg.get_attribute('#linksMeaning','aria-pressed'), '| errors:', errs)
        await b.close()
asyncio.run(main())
