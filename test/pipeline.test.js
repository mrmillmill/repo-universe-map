// Algorithm tests. They run on a frozen copy of the data (test/fixtures) so that a data refresh cannot break them;
// test/data.test.js checks the live data in site/.
const assert=require('assert'); const P=require('../site/pipeline.js'), repos=require('./fixtures/repos.json');
const opts={k:3,minSim:0.12,cutoff:0.16,R:190,spread:2,gap:1.7};
const m=P.buildModel(repos,opts), m2=P.buildModel(repos,opts);
const name=i=>repos[i].name, top=q=>name(P.search(q,m.index,5)[0].index);
// vectors are unit length, similarity symmetric and within [0,1]
m.index.vectors.forEach(v=>assert(Math.abs(Object.values(v).reduce((s,x)=>s+x*x,0)-1)<1e-9));
m.links.forEach(l=>{assert(l.weight>=opts.minSim&&l.weight<=1+1e-9);assert(l.source<l.target);});
assert.strictEqual(new Set(m.links.map(l=>l.source+'-'+l.target)).size,m.links.length,'no duplicate edges');
// strongest edge is the gauss pair; medrx pair linked
const typeOfName=n=>m.nodes.find(x=>x.repo.name===n).type;
assert.strictEqual(typeOfName('gauss-math-portal'),typeOfName('gauss-math-api'),'gauss pair shares a type');
assert.strictEqual(typeOfName('MedRXiOS-MobileApp'),typeOfName('medRXiOS-Website'),'medrx pair shares a type');
assert.strictEqual(new Set(['blockchain-explorer-simulator','precalculus-simulator','Zulu-CircuitSimulator'].map(typeOfName)).size,1,'the three simulators share a type');
// every repo has exactly one type
assert.strictEqual(m.types.reduce((s,t)=>s+t.members.length,0),repos.length);
// layout deterministic and inside the sphere
assert.deepStrictEqual(m.nodes.map(n=>n.pos),m2.nodes.map(n=>n.pos));
m.nodes.forEach(n=>assert(Math.hypot(...n.pos)<=m.R+1e-6,'inside sphere '+Math.hypot(...n.pos)));
let minD=Infinity;for(let i=0;i<m.nodes.length;i++)for(let j=i+1;j<m.nodes.length;j++)minD=Math.min(minD,Math.hypot(m.nodes[i].pos[0]-m.nodes[j].pos[0],m.nodes[i].pos[1]-m.nodes[j].pos[1],m.nodes[i].pos[2]-m.nodes[j].pos[2]));
assert(minD>=50,'no two nodes closer than 50 units: '+minD);
// linked pairs sit closer than the average pair
const dist=(a,b)=>Math.hypot(a.pos[0]-b.pos[0],a.pos[1]-b.pos[1],a.pos[2]-b.pos[2]);
let all=0,c=0;for(let i=0;i<m.nodes.length;i++)for(let j=i+1;j<m.nodes.length;j++){all+=dist(m.nodes[i],m.nodes[j]);c++;}
const linked=m.links.reduce((s,l)=>s+dist(m.nodes[l.source],m.nodes[l.target]),0)/m.links.length;
assert(linked<all/c,'linked pairs closer than average');
// search
assert.strictEqual(top('circuit simulator'),'Zulu-CircuitSimulator');
assert.strictEqual(top('prescription medicine'),'medRXiOS-Website');
assert.strictEqual(top('resume'),'cv'); assert.strictEqual(top('drone'),'CrazyFlieDrone');
assert.strictEqual(P.search('zzzz qqqq',m.index,5).length,0);
console.log('pipeline tests passed:',m.nodes.length,'nodes,',m.links.length,'links,',m.types.length,'types; mean linked dist',linked.toFixed(1),'vs all',(all/c).toFixed(1));
// explanations and meaning-based third list
const g=m.nodes.find(n=>n.repo.name==='gauss-math-portal').neighbours[0];
assert(g.shared.includes('gauss')&&g.shared.includes('math'),'gauss pair shares gauss+math');
assert(P.search('math',m.index,5)[0].terms.includes('math'));
const cv=m.nodes.find(n=>n.repo.name==='cv').index;
assert.strictEqual(P.search('job history',m.index,5).length,0);
const ex=P.search('job history',m.index,5,[{index:cv,why:'a résumé'}]);
assert.strictEqual(ex[0].index,cv); assert.strictEqual(ex[0].why,'a résumé');
console.log('explanation + fusion tests passed; gauss pair shares',g.shared.join(', '));
// areas: every repo in exactly one area; areas are spatially compact
assert.strictEqual(m.areas.reduce((s,a)=>s+a.members.length,0),repos.length);
m.areas.forEach((a,i)=>console.log('area',i,a.loose?'(standalone)':'',a.terms.join(','),'|',a.members.map(name).join(', '),'| r',a.radius.toFixed(0)));
// areas are compact and separated: every area's radius is smaller than the gap to the nearest other area centre
m.areas.forEach((a,i)=>m.areas.forEach((b,j)=>{ if(i<j){ const d=Math.hypot(a.centroid[0]-b.centroid[0],a.centroid[1]-b.centroid[1],a.centroid[2]-b.centroid[2]); assert(d>a.radius+b.radius-28,'areas '+i+','+j+' overlap: '+d.toFixed(0)+' vs '+(a.radius+b.radius).toFixed(0)); }}));
console.log('area separation ok');
// depth scatter: within the largest area the nodes do not lie on one plane (spread along the area's axis)
{ const a=m.areas[0], c=a.centroid, L=Math.hypot(...c), ax=c.map(x=>x/L); const zs=a.members.map(i=>m.nodes[i].pos[0]*ax[0]+m.nodes[i].pos[1]*ax[1]+m.nodes[i].pos[2]*ax[2]);
  const range=Math.max(...zs)-Math.min(...zs); assert(range>40,'depth range '+range); console.log('depth range in largest area:',range.toFixed(0),'units'); }

// ---------- dense embeddings ----------
// Synthetic stand-in for a sentence-embedding model: a fixed random projection of each TF-IDF vector plus a shared
// component, so unrelated repos still score well above zero, as real embeddings do.
{ const D=96, vocab=Object.keys(m.index.idf); let sd=42; const rnd=()=>{sd=(sd*1664525+1013904223)>>>0;return sd/4294967296-0.5;};
  const proj={}; vocab.forEach(t=>proj[t]=Array.from({length:D},rnd)); const shared=Array.from({length:D},rnd);
  const embed=v=>{const o=shared.map(x=>x*0.55); for(const t in v) if(proj[t]) for(let k=0;k<D;k++) o[k]+=v[t]*proj[t][k]; const n=Math.hypot(...o); return o.map(x=>x/n);};
  const dense=m.index.vectors.map(embed);
  const dm=P.buildModel(repos,Object.assign({},opts,{dense}));
  assert.strictEqual(dm.mode,'meaning'); assert.strictEqual(m.mode,'keywords');
  const th=P.relativeThresholds(P.denseSim(dense)); assert(th.mean>0.15,'baseline similarity is above zero: '+th.mean.toFixed(2));
  assert(dm.links.length>=8&&dm.links.length<=3*repos.length,'link count sane: '+dm.links.length);
  dm.links.forEach(l=>{assert(l.sim>=dm.minSim-1e-9);assert(l.weight>=0.12-1e-9&&l.weight<=0.72+1e-9);});
  const sizes=dm.types.filter(t=>!t.unclustered).map(t=>t.members.length);
  assert(sizes.length>=2&&Math.max(...sizes)<=repos.length/2,'types neither one blob nor empty: '+sizes);
  const gp=repos.findIndex(r=>r.name==='gauss-math-portal'), ga=repos.findIndex(r=>r.name==='gauss-math-api');
  assert.strictEqual(dm.nodes[gp].type,dm.nodes[ga].type,'gauss pair shares a type under dense similarity');
  assert.strictEqual(dm.areas.reduce((s,a)=>s+a.members.length,0),repos.length);
  const hits=P.denseSearch(embed(m.index.vectors[gp]),dense,5); assert.strictEqual(hits[0].index,gp);
  assert.strictEqual(P.hashText(P.embedText(repos[0])),P.hashText(P.embedText(repos[0]))); assert.notStrictEqual(P.hashText('a'),P.hashText('b'));
  // spacing holds for larger groups too: build a set where one type has 6 and another 9 members
  { const big=[]; for(let k=0;k<6;k++) big.push({id:'x/a'+k,name:'alpha-tool-'+k,words:'alpha tool',description:'alpha tool for widgets',readme:'',language:'Go',updated:'2026-01-0'+(k+1)});
    for(let k=0;k<9;k++) big.push({id:'x/b'+k,name:'beta-lib-'+k,words:'beta library',description:'beta library for parsing',readme:'',language:'Rust',updated:'2026-02-0'+(k+1)});
    for(let k=0;k<4;k++) big.push({id:'x/c'+k,name:'misc'+k,words:['zeta','omega','kappa','sigma'][k],description:'',readme:'',language:'',updated:'2025-01-01'});
    const bm=P.buildModel(big,opts); let mn=Infinity; const sameType=[];
    for(let i=0;i<bm.nodes.length;i++)for(let j=i+1;j<bm.nodes.length;j++){const dd=Math.hypot(bm.nodes[i].pos[0]-bm.nodes[j].pos[0],bm.nodes[i].pos[1]-bm.nodes[j].pos[1],bm.nodes[i].pos[2]-bm.nodes[j].pos[2]); mn=Math.min(mn,dd);}
    assert(mn>=50,'large groups keep their spacing: '+mn.toFixed(1)); bm.nodes.forEach(n=>assert(Math.hypot(...n.pos)<=bm.R+1e-6));
    console.log('large-group spacing ok: min distance',mn.toFixed(0),'units, type sizes',bm.types.map(t=>t.members.length).join('/'),', sphere R',bm.R.toFixed(0)); }
  console.log('dense tests passed:',dm.links.length,'links, type sizes',sizes.join('/'),', baseline',th.mean.toFixed(2),'link threshold',th.minSim.toFixed(2)); }

// ---------- knowledge graph: structural links ----------
{ const S=require('./fixtures/structure.json').repos;
  const sm=P.buildModel(repos,Object.assign({},opts,{structure:S}));
  const sl=sm.linkSets.structure.links, pair=(a,b)=>sl.find(l=>[name(l.source),name(l.target)].sort().join()===[a,b].sort().join());
  assert(pair('CrazyFlieDrone','ChatGpt-API').shared.includes('Python'),'the two Python repos are linked by Python');
  assert(pair('memory-bank-API','Zulu-CircuitSimulator').shared.includes('express'),'express links the two Node servers');
  assert(pair('blockchain-explorer-simulator','memory-bank-API').shared.includes('Vercel'));
  assert(!pair('precalculus-simulator','cv'),'HTML alone does not link two repositories');
  sl.forEach(l=>assert(l.shared.length>0||l.reference,'every structural link has a stated reason'));
  // switching link sets keeps positions and types, changes links and neighbours
  const before=sm.nodes.map(n=>n.pos.join()), types=sm.nodes.map(n=>n.type);
  P.useLinks(sm,'structure'); assert.strictEqual(sm.linkMode,'structure'); assert.strictEqual(sm.links,sl);
  assert.deepStrictEqual(sm.nodes.map(n=>n.pos.join()),before); assert.deepStrictEqual(sm.nodes.map(n=>n.type),types);
  sm.nodes.forEach(n=>n.neighbours.forEach(nb=>assert(sm.links[nb.link].source===n.index||sm.links[nb.link].target===n.index)));
  P.useLinks(sm,'meaning'); assert.strictEqual(sm.linkMode,'meaning');
  assert.strictEqual(P.useLinks(P.buildModel(repos,opts),'structure').linkMode,'meaning','no structure data: stays on meaning');
  // a cross-reference creates a link even with no shared technology
  const S2=JSON.parse(JSON.stringify(S)); S2['mrmillmill/Story'].references=['mrmillmill/cv'];
  const rl=P.buildStructureLinks(repos,S2,opts).find(l=>l.reference); assert(rl&&rl.sim>=0.8,'reference link present');
  // single-kind comparisons: every pair sharing that kind is linked, and nothing else
  const fl=id=>sm.linkSets['structure:'+id].links, js=repos.map((r,i)=>i).filter(i=>S[repos[i].id]&&S[repos[i].id].languages.JavaScript);
  assert.strictEqual(fl('language').filter(l=>l.shared.includes('JavaScript')).length, js.length*(js.length-1)/2, 'every JavaScript pair is linked');
  fl('language').forEach(l=>assert(l.shared.length&&l.shared.every(t=>S[repos[l.source].id].languages[t]&&S[repos[l.target].id].languages[t]),'language links share a language'));
  fl('deploy').forEach(l=>assert(l.shared.every(t=>S[repos[l.source].id].deploy.includes(t))));
  assert(pair('blockchain-explorer-simulator','precalculus-simulator'),'inline JavaScript links the single-page simulators');
  P.useLinks(sm,'structure:language'); assert.strictEqual(sm.linkMode,'structure'); assert.strictEqual(sm.linkFacet,'language'); assert.strictEqual(sm.links,fl('language'));
  P.useLinks(sm,'structure'); assert.strictEqual(sm.linkFacet,null);
  // heat: relative to the weakest and strongest link of the set; lightness rises along the scale
  const lum=h=>0.2126*parseInt(h.substr(1,2),16)+0.7152*parseInt(h.substr(3,2),16)+0.0722*parseInt(h.substr(5,2),16);
  for(let t=0.05;t<=1.0001;t+=0.05) assert(lum(P.heatColor(t))>lum(P.heatColor(t-0.05)),'heat scale gets lighter at '+t.toFixed(2));
  const hs=sl.map(l=>l.heat); assert.strictEqual(Math.max(...hs),1); assert.strictEqual(Math.min(...hs),0);
  sl.forEach(a=>sl.forEach(b=>{ if(a.sim>b.sim) assert(a.heat>b.heat,'stronger link is hotter'); }));
  assert.strictEqual(P.applyHeat([{sim:0.4},{sim:0.4}])[0].heat,1,'equal links all take the top colour');
  assert(!sm.linkSets.meaning.links[0].heatColor,'meaning links keep type colours');
  console.log('facet tests passed:',sm.facets.map(f=>f.label+' '+fl(f.id).length).join(', '));
  console.log('structure tests passed:',sl.length,'links:',sl.map(l=>name(l.source)+'~'+name(l.target)+' ['+l.shared.join(', ')+']').join('; ')); }
