"""Checks that label text grows when zooming in and that readable labels still do not overlap."""
import asyncio
from playwright.async_api import async_playwright
JS = """() => { const r=[...document.querySelectorAll('.nlabel .sharp')].filter(e=>+getComputedStyle(e).opacity>0.5 && getComputedStyle(e.parentNode).visibility!=='hidden').map(e=>{const b=e.getBoundingClientRect();return [b.left,b.top,b.width,b.height,parseFloat(getComputedStyle(e).fontSize)]});
  let o=0; for(let i=0;i<r.length;i++)for(let j=i+1;j<r.length;j++){const a=r[i],c=r[j]; if(a[0]<c[0]+c[2]&&a[0]+a[2]>c[0]&&a[1]<c[1]+c[3]&&a[1]+a[3]>c[1]) o++;} return [r.length,o,r.length?r[0][4]:0]; }"""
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
        await pg.goto('http://localhost:8765/index.html'); await pg.wait_for_timeout(1500); await pg.click('#rotate')
        for step in range(4):
            await pg.wait_for_timeout(2600); n,o,fs = await pg.evaluate(JS)
            print(f'zoom step {step}: {n} readable labels, {o} overlapping pairs, font {fs:.1f}px')
            if step==2: await pg.screenshot(path='test/browser/zoomfont.png')
            await pg.click('#zoomIn')
        print('errors', errs); await b.close()
asyncio.run(main())
