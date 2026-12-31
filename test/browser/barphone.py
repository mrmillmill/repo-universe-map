# Bottom panel: collapsed by default on a phone, open by default on desktop, toggles, and remembers the choice.
import asyncio
from playwright.async_api import async_playwright
H = "Math.round(document.querySelector('.mapbar').getBoundingClientRect().height)"
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--no-sandbox'])
        async def page(w, h, touch):
            ctx = await b.new_context(viewport={'width': w, 'height': h}, has_touch=touch, is_mobile=touch, device_scale_factor=2 if touch else 1)
            pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
            async def route(r):
                u = r.request.url
                if 'three.min.js' in u: await r.fulfill(path='node_modules/three/build/three.min.js', content_type='application/javascript')
                elif 'localhost' in u: await r.continue_()
                else: await r.abort()
            await pg.route('**/*', route)
            await pg.goto('http://localhost:8765/index.html'); await pg.wait_for_timeout(1800)
            return pg, errs
        pg, errs = await page(390, 844, True)
        print('phone: closed by default:', await pg.evaluate("document.body.classList.contains('bar-closed')"), '| panel height', await pg.evaluate(H), 'px | label:', await pg.inner_text('#barToggleText'))
        await pg.screenshot(path='test/browser/phone-closed.png')
        await pg.tap('#barToggle'); await pg.wait_for_timeout(300)
        await pg.tap('#linksStructure'); await pg.wait_for_timeout(900)
        print('phone: open height', await pg.evaluate(H), 'px of 844 | label:', await pg.inner_text('#barToggleText'), '| wider than screen:', await pg.evaluate("document.querySelector('.mapbar').getBoundingClientRect().width > innerWidth"))
        await pg.screenshot(path='test/browser/phone-open.png')
        await pg.tap('#barToggle'); await pg.wait_for_timeout(300)
        print('phone: closed again, height', await pg.evaluate(H), 'px | label:', await pg.inner_text('#barToggleText'), '| controls unreachable while hidden:', await pg.evaluate("document.getElementById('barBody').inert"))
        await pg.reload(); await pg.wait_for_timeout(1500)
        print('phone: choice kept after reload:', await pg.evaluate("document.body.classList.contains('bar-closed')"), '| errors:', errs)
        d, derrs = await page(1360, 820, False)
        print('desktop: open by default:', not await d.evaluate("document.body.classList.contains('bar-closed')"), '| toggle visible:', await d.is_visible('#barToggle'), '| errors:', derrs)
        await d.screenshot(path='test/browser/desktop-bar.png')
        await b.close()
asyncio.run(main())
