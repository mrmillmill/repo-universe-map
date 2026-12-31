# Phone-sized checks: link labels never overlap readable names, and rotation can be resumed.
import asyncio
from playwright.async_api import async_playwright
OVER = """(() => { const vis = e => e.style.visibility !== 'hidden' && +getComputedStyle(e).opacity > 0.3 && !e.classList.contains('off');
  const ll = [...document.querySelectorAll('.llabel')].filter(e => e.style.visibility !== 'hidden').map(e => e.getBoundingClientRect());
  const names = [...document.querySelectorAll('.nlabel, .tlabel')].filter(vis).map(e => (e._sharp || e).getBoundingClientRect()).filter(r => r.width > 0);
  let n = 0; for (const a of ll) { for (const b of names) if (a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom) n++; }
  for (let i = 0; i < ll.length; i++) for (let j = 0; j < i; j++) if (ll[i].left < ll[j].right && ll[j].left < ll[i].right && ll[i].top < ll[j].bottom && ll[j].top < ll[i].bottom) n++;
  return [n, ll.length]; })()"""
CAM = "document.querySelector('.tlabel').style.transform"
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--no-sandbox'])
        ctx = await b.new_context(viewport={'width': 390, 'height': 844}, has_touch=True, is_mobile=True, device_scale_factor=2)
        pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        async def route(r):
            u = r.request.url
            if 'three.min.js' in u: await r.fulfill(path='node_modules/three/build/three.min.js', content_type='application/javascript')
            elif 'localhost' in u: await r.continue_()
            else: await r.abort()
        await pg.route('**/*', route)
        await pg.goto('http://localhost:8765/index.html'); await pg.wait_for_timeout(1800)
        if await pg.is_visible('#barToggle') and await pg.evaluate("document.body.classList.contains('bar-closed')"): await pg.tap('#barToggle')
        await pg.tap('#linksStructure'); await pg.wait_for_timeout(900)
        print('rotate button visible on phone:', await pg.is_visible('#rotate'))
        worst = 0; shown = []
        for i in range(12):
            await pg.wait_for_timeout(900)          # the map is rotating, so each sample is a different view
            n, k = await pg.evaluate(OVER); worst = max(worst, n); shown.append(k)
            if i == 3: await pg.screenshot(path='test/browser/mobile-labels.png')
        print('12 rotating views: worst overlap count', worst, '| link labels shown per view', shown)
        # a drag stops rotation; Reset view must start it again
        await pg.mouse.move(195, 300); await pg.mouse.down(); await pg.mouse.move(120, 330, steps=6); await pg.mouse.up(); await pg.wait_for_timeout(1500)
        a = await pg.evaluate(CAM); await pg.wait_for_timeout(700); stopped = a == await pg.evaluate(CAM)
        print('after a drag: rotation stopped:', stopped, '| button:', await pg.inner_text('#rotate'))
        await pg.tap('#home'); await pg.wait_for_timeout(2500)
        a = await pg.evaluate(CAM); await pg.wait_for_timeout(700)
        print('after Reset view: rotating:', a != await pg.evaluate(CAM), '| button:', await pg.inner_text('#rotate'))
        await pg.tap('#rotate'); await pg.wait_for_timeout(1500); a = await pg.evaluate(CAM); await pg.wait_for_timeout(700)
        print('after Pause: stopped:', a == await pg.evaluate(CAM)); await pg.tap('#typesOnly'); await pg.wait_for_timeout(2500)
        print('after Overview: button:', await pg.inner_text('#rotate'), '| errors:', errs)
        await b.close()
asyncio.run(main())
