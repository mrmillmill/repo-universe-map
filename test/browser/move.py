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
        await pg.click('#rotate'); await pg.wait_for_timeout(300)
        await pg.click('#finderOpen'); await pg.wait_for_timeout(500); await pg.fill('#q','simulator'); await pg.press('#q','Enter'); await pg.wait_for_timeout(250)
        await pg.screenshot(path='test/move-a.png')   # mid-transition
        await pg.wait_for_timeout(2500)
        await pg.mouse.move(700,420); await pg.mouse.down(); await pg.mouse.move(820,460,steps=8); await pg.mouse.up(); await pg.wait_for_timeout(1200)
        await pg.screenshot(path='test/move-b.png')
        print('detail:',await pg.inner_text('#dName'),'errors:',errs)
        await b.close()
asyncio.run(main())
