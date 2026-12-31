# Steps through the kinds of structure comparison and checks the chips, caption, line labels and camera.
import asyncio
from playwright.async_api import async_playwright
CAM = "[...document.querySelectorAll('.tlabel')].map(e=>e.style.transform).join('|')"
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--no-sandbox'])
        pg = await b.new_page(viewport={'width':1360,'height':820}); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        async def route(r):
            u = r.request.url
            if 'three.min.js' in u: await r.fulfill(path='node_modules/three/build/three.min.js', content_type='application/javascript')
            elif 'localhost' in u: await r.continue_()
            else: await r.abort()
        await pg.route('**/*', route)
        await pg.goto('http://localhost:8765/index.html'); await pg.wait_for_timeout(1500)
        await pg.click('#rotate'); await pg.wait_for_timeout(1500)
        print('bar hidden on Meaning:', await pg.is_hidden('#facetBar'))
        await pg.click('#linksStructure'); await pg.wait_for_timeout(800)
        print('chips:', await pg.evaluate("[...document.querySelectorAll('#facetChips button')].map(b=>b.textContent+(b.disabled?' (off)':'')+(b.getAttribute('aria-pressed')==='true'?' *':'')).join(' | ')"))
        print('heat key on All:', await pg.is_visible('#heatKey')); await pg.screenshot(path='test/browser/heat.png')
        cam = await pg.evaluate(CAM); seen = []
        for _ in range(4):
            await pg.click('#facetNext'); await pg.wait_for_timeout(700)
            seen.append(await pg.evaluate("document.querySelector('#facetChips [aria-pressed=true]').textContent + ' => ' + [...document.querySelectorAll('.llabel')].filter(e=>e.style.visibility!=='hidden').length + ' of ' + document.querySelectorAll('.llabel').length + ' line labels shown; ' + document.getElementById('linkNote').textContent.slice(-60)"))
            if len(seen) == 1:
                ov = await pg.evaluate("(()=>{const r=[...document.querySelectorAll('.llabel')].filter(e=>e.style.visibility!=='hidden').map(e=>e.getBoundingClientRect());let n=0;for(let i=0;i<r.length;i++)for(let j=0;j<i;j++)if(r[i].left<r[j].right&&r[j].left<r[i].right&&r[i].top<r[j].bottom&&r[j].top<r[i].bottom)n++;return n})()"); print('overlaps in Languages view:', ov)
            if len(seen) == 1: print('heat key on Languages (all equal):', await pg.is_visible('#heatKey'))
            if len(seen) == 1: await pg.screenshot(path='test/browser/facets.png')
        print('\n'.join(seen)); print('camera unchanged:', cam == await pg.evaluate(CAM))
        await pg.click('#linksMeaning'); await pg.wait_for_timeout(500)
        print('bar hidden again:', await pg.is_hidden('#facetBar'), '| errors:', errs)
        await b.close()
asyncio.run(main())
