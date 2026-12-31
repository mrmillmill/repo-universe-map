import asyncio, json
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
        JS = """() => { const r=[...document.querySelectorAll('.nlabel .sharp')].filter(e=>+getComputedStyle(e).opacity>0.5 && getComputedStyle(e.parentNode).visibility!=='hidden').map(e=>{const b=e.getBoundingClientRect();return [b.left,b.top,b.width,b.height,e.textContent]});
          let o=0; for(let i=0;i<r.length;i++)for(let j=i+1;j<r.length;j++){const a=r[i],c=r[j]; if(a[0]<c[0]+c[2]&&a[0]+a[2]>c[0]&&a[1]<c[1]+c[3]&&a[1]+a[3]>c[1]) o++;} return [r.length,o]; }"""
        worst=0; seen=[]
        for k in range(14):
            await pg.wait_for_timeout(700); n,o = await pg.evaluate(JS); seen.append(n); worst=max(worst,o)
        print('readable labels per sample:', seen, '| overlapping pairs (max):', worst)
        await pg.click('#rotate'); await pg.wait_for_timeout(600)
        # rotate to bring the purple triangle (CrazyFlieDrone, test, github-slideshow) to the front
        for step in range(10):
            txt = await pg.evaluate("[...document.querySelectorAll('.nlabel .sharp')].filter(e=>+getComputedStyle(e).opacity>0.5).map(e=>e.textContent).join('|')")
            if 'github-slideshow' in txt and 'test' in txt: break
            await pg.mouse.move(700,400); await pg.mouse.down(); await pg.mouse.move(760,385,steps=6); await pg.mouse.up(); await pg.wait_for_timeout(900)
        print('front labels:', txt); await pg.screenshot(path='test/ov.png')
        print('errors', errs); await b.close()
asyncio.run(main())
