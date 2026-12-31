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
        await pg.screenshot(path='test/t-0.png')
        await pg.click('#finderOpen'); await pg.wait_for_timeout(500)
        print('focused:', await pg.evaluate("document.activeElement.id"))
        await pg.fill('#q','gauss'); await pg.press('#q','Enter')
        import time; t0=time.time(); seen={}
        while time.time()-t0 < 6:
            c = await pg.get_attribute('#detail','class'); r = await pg.evaluate("document.querySelector('#dName').textContent.length")
            for k in ('lit','typing','drawn'):
                if k in c.split() and k not in seen: seen[k]=round(time.time()-t0,2)
            if r>0 and 'text' not in seen: seen['text']=round(time.time()-t0,2)
            await pg.wait_for_timeout(40)
        print('order (seconds after Enter):', seen)
        await pg.screenshot(path='test/t-3.png')
        print('errors', errs); await b.close()
asyncio.run(main())
