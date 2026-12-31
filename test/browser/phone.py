import asyncio
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--no-sandbox'])
        pg = await b.new_page(viewport={'width':390,'height':780}); errs=[]
        pg.on('pageerror', lambda e: errs.append(str(e)))
        async def route(r):
            u=r.request.url
            if 'three.min.js' in u: await r.fulfill(path='node_modules/three/build/three.min.js', content_type='application/javascript')
            elif 'localhost' in u: await r.continue_()
            else: await r.abort()
        await pg.route('**/*', route)
        await pg.goto('http://localhost:8765/index.html'); await pg.wait_for_timeout(2000)
        print('fps probe:', await pg.evaluate("new Promise(r=>{let n=0,t=performance.now();(function f(){n++; if(performance.now()-t>1000) r(n); else requestAnimationFrame(f)})()})"))
        try:
            await pg.screenshot(path='test/phone-1.png', timeout=15000); print('shot1 ok')
        except Exception as e: print('shot1 fail', str(e)[:80])
        await pg.click('#finderOpen'); await pg.wait_for_timeout(500); await pg.fill('#q','math'); await pg.press('#q','Enter'); await pg.wait_for_timeout(2500)
        print('fps probe2:', await pg.evaluate("new Promise(r=>{let n=0,t=performance.now();(function f(){n++; if(performance.now()-t>1000) r(n); else requestAnimationFrame(f)})()})"))
        try:
            await pg.screenshot(path='test/phone-2.png', timeout=15000); print('shot2 ok')
        except Exception as e: print('shot2 fail', str(e)[:80])
        await pg.click('#viewList'); await pg.wait_for_timeout(500)
        print('fps list:', await pg.evaluate("new Promise(r=>{let n=0,t=performance.now();(function f(){n++; if(performance.now()-t>1000) r(n); else requestAnimationFrame(f)})()})"))
        try:
            await pg.screenshot(path='test/phone-3.png', timeout=15000); print('shot3 ok')
        except Exception as e: print('shot3 fail', str(e)[:80])
        print('errors', errs)
        await b.close()
asyncio.run(main())
