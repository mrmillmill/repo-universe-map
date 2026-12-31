import asyncio
from playwright.async_api import async_playwright
STUB = """window.claude={use:async n=>{ if(n!=='sample') return null; const f=async()=>({text:''}); f.json=async(p)=>{ window.__prompt=p; return [{id:'mrmillmill/cv',score:.9,why:'a resume lists job history'},{id:'bogus/x',score:1,why:'x'}]; }; return f; }};"""
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--no-sandbox'])
        pg = await b.new_page(viewport={'width':1360,'height':820}); errs=[]
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.add_init_script(STUB)
        async def route(r):
            u=r.request.url
            if 'three.min.js' in u: await r.fulfill(path='node_modules/three/build/three.min.js', content_type='application/javascript')
            elif 'localhost' in u: await r.continue_()
            else: await r.abort()
        await pg.route('**/*', route)
        await pg.goto('http://localhost:8765/index.html'); await pg.wait_for_timeout(1500)
        # types-only level
        await pg.click('#typesOnly'); await pg.wait_for_timeout(2500); await pg.screenshot(path='test/f-types.png')
        await pg.click('#home'); await pg.wait_for_timeout(1500)
        # meaning-based search with no keyword overlap
        await pg.click('#finderOpen'); await pg.wait_for_timeout(500); await pg.type('#q','job history', delay=40); await pg.press('#q','Enter'); await pg.wait_for_timeout(3000)
        print('semantic -> detail:', await pg.inner_text('#dName'), '| results:', (await pg.inner_text('#results')).replace('\n',' / '))
        print('status:', await pg.inner_text('#status'), '| log map:', await pg.inner_text('#logMap'))
        await pg.screenshot(path='test/f-close.png')
        # confident keyword search opens at once, shows shared terms
        await pg.click('#finderOpen'); await pg.wait_for_timeout(500); await pg.fill('#q',''); await pg.type('#q','gauss math', delay=40); await pg.press('#q','Enter'); await pg.wait_for_timeout(2500)
        print('keyword -> detail:', await pg.inner_text('#dName'), '| near:', (await pg.inner_text('#dNear')).replace('\n',' / ')[:160])
        print('log map:', await pg.inner_text('#logMap'), '| prompt has query:', await pg.evaluate("(window.__prompt||'').includes('gauss math')"))
        await pg.screenshot(path='test/f-close2.png')
        print('errors:', errs)
        await b.close()
asyncio.run(main())
