"""Browser test for the embedding feature. The real model cannot be downloaded in CI sandboxes, so the
Transformers.js module is replaced with a stand-in that returns deterministic bag-of-words vectors.
Run from the repo root with the site served on port 8765:  python3 test/browser/embed.py"""
import asyncio
from playwright.async_api import async_playwright

FAKE = """
function vec(text){ const D=64, v=new Array(D).fill(0.12); for(const w of text.toLowerCase().split(/[^a-z0-9]+/)){ if(w.length<3) continue;
  let h=2166136261; for(const c of w){ h^=c.charCodeAt(0); h=Math.imul(h,16777619)>>>0; } v[h%D]+=1; }
  const n=Math.hypot(...v); return v.map(x=>x/n); }
export async function pipeline(task, model, opts){ if(opts&&opts.progress_callback) opts.progress_callback({status:'progress',loaded:50,total:100});
  window.__modelLoads=(window.__modelLoads||0)+1;
  return async (texts)=>({ tolist: ()=>texts.map(vec) }); }
"""

async def run(block_model):
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--no-sandbox'])
        ctx = await b.new_context(viewport={'width':1360,'height':820}); pg = await ctx.new_page(); errs=[]
        pg.on('pageerror', lambda e: errs.append(str(e)))
        async def route(r):
            u=r.request.url
            if 'three.min.js' in u: await r.fulfill(path='node_modules/three/build/three.min.js', content_type='application/javascript')
            elif '@huggingface/transformers' in u:
                if block_model: await r.abort()
                else: await r.fulfill(body=FAKE, content_type='application/javascript', headers={'access-control-allow-origin':'*'})
            elif 'localhost' in u: await r.continue_()
            else: await r.abort()
        await pg.route('**/*', route)
        await pg.goto('http://localhost:8765/index.html'); await pg.wait_for_timeout(700)
        first = await pg.inner_text('#simMode'); types0 = await pg.locator('#types li').count()
        await pg.wait_for_timeout(4000)
        later = await pg.inner_text('#simMode'); types1 = await pg.locator('#types li').count()
        print(f"[{'blocked' if block_model else 'model ok'}] first paint: {first!r} -> after load: {later!r}; type chips {types0} -> {types1}")
        if not block_model:
            await pg.click('#finderOpen'); await pg.wait_for_timeout(400)
            await pg.type('#q','prescription medicine app', delay=20); await pg.wait_for_timeout(900)
            print('   results:', (await pg.inner_text('#results')).replace('\n',' / ')[:230])
            await pg.press('#q','Enter'); await pg.wait_for_timeout(6000)
            print('   opened:', await pg.inner_text('#dName'), '| similar:', (await pg.inner_text('#dNear')).replace('\n',' / ')[:120])
            await pg.screenshot(path='test/browser/embed.png')
            # second visit: vectors come from the browser cache, so the first paint is already organised by meaning
            pg2 = await ctx.new_page(); await pg2.route('**/*', route); await pg2.goto('http://localhost:8765/index.html'); await pg2.wait_for_timeout(900)
            print('   second visit first paint:', repr(await pg2.inner_text('#simMode')), '| model loaded on second visit before search:', await pg2.evaluate('window.__modelLoads||0'))
        print('   errors:', errs)
        await b.close()

asyncio.run(run(False)); asyncio.run(run(True))
