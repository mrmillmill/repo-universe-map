import asyncio, sys
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--no-sandbox'])
        for name,(w,h) in {'desk':(1360,820),'phone':(390,780)}.items():
            pg = await b.new_page(viewport={'width':w,'height':h})
            errs=[]
            pg.on('console', lambda m: errs.append(m.text) if m.type in('error','warning') else None)
            pg.on('pageerror', lambda e: errs.append('PAGEERROR '+str(e)))
            async def route(r):
                u=r.request.url
                if 'three.min.js' in u: await r.fulfill(path='node_modules/three/build/three.min.js', content_type='application/javascript')
                elif 'localhost' in u: await r.continue_()
                else: await r.abort()
            await pg.route('**/*', route)
            await pg.goto('http://localhost:8765/index.html'); await pg.wait_for_timeout(2500)
            await pg.screenshot(path=f'test/{name}-1.png')
            await pg.click('#finderOpen'); await pg.wait_for_timeout(500); await pg.fill('#q','math'); await pg.press('#q','Enter'); await pg.wait_for_timeout(2500)
            await pg.screenshot(path=f'test/{name}-2.png')
            print(name,'status:',await pg.inner_text('#status'),'| detail:',await pg.inner_text('#dName'),'| pos:',await pg.inner_text('#dPos'))
            await pg.click('#viewList'); await pg.wait_for_timeout(300)
            await pg.screenshot(path=f'test/{name}-3.png')
            print(name,'errors:',[e for e in errs if 'ERR_FAILED' not in e and 'net::' not in e][:8])
        await b.close()
asyncio.run(main())
