// Checks the live data in site/ (the files the ingestion workflow rewrites): record shape, and that the model
// builds from it with the layout guarantees that must hold for any set of repositories.
const assert = require('assert'), fs = require('fs'), path = require('path');
const P = require('../site/pipeline.js');
const site = (f) => path.join(__dirname, '..', 'site', f);
const repos = JSON.parse(fs.readFileSync(site('repos.json'), 'utf8'));
const OPTS = { k: 3, minSim: 0.12, cutoff: 0.16, R: 190, spread: 2, gap: 1.7 };   // as in site/app.js

assert(Array.isArray(repos) && repos.length > 0, 'repos.json is a non-empty list');
const ids = new Set();
repos.forEach((r) => {
  assert(/^[\w.-]+\/[\w.-]+$/.test(r.id), 'id is owner/name: ' + r.id);
  assert(!ids.has(r.id.toLowerCase()), 'duplicate id ' + r.id); ids.add(r.id.toLowerCase());
  assert.strictEqual(r.name, r.id.split('/')[1]);
  ['words', 'description', 'readme', 'language', 'updated'].forEach((f) => assert.strictEqual(typeof r[f], 'string', r.id + '.' + f));
  assert(r.words.length > 0, r.id + ' has words');
  assert(/^\d{4}-\d{2}-\d{2}$/.test(r.updated), r.id + ' updated is a date: ' + r.updated);
  assert(r.readme.length <= 600, r.id + ' readme extract is within the limit');
  if (r.classification !== null) ['kind', 'domain', 'platform', 'purpose', 'status'].forEach((f) =>
    assert(typeof r.classification[f] === 'string' && r.classification[f], r.id + ' classification.' + f));
});

let structure = null;
if (fs.existsSync(site('structure.json'))) {
  structure = JSON.parse(fs.readFileSync(site('structure.json'), 'utf8')).repos;
  Object.keys(structure).forEach((id) => assert(ids.has(id.toLowerCase()), 'structure.json has a repository that repos.json lacks: ' + id));
}
let dense = null;
if (fs.existsSync(site('embeddings.json'))) {
  const store = JSON.parse(fs.readFileSync(site('embeddings.json'), 'utf8'));
  dense = repos.map((r) => {
    const it = store.items[r.id];
    assert(it, 'embeddings.json is missing ' + r.id);
    assert.strictEqual(it.hash, P.hashText(P.embedText(r)), 'embedding is out of date for ' + r.id + ' (run npm run embed)');
    assert(Math.abs(Math.sqrt(it.vector.reduce((s, x) => s + x * x, 0)) - 1) < 0.01, 'unit-length vector for ' + r.id);
    return it.vector;
  });
}

(dense ? [null, dense] : [null]).forEach((vectors) => {
  const m = P.buildModel(repos, Object.assign({}, OPTS, structure ? { structure } : {}, vectors ? { dense: vectors } : {}));
  assert.strictEqual(m.nodes.length, repos.length);
  m.nodes.forEach((n) => assert(n.pos.every(Number.isFinite), 'finite position for ' + n.repo.name));
  let min = Infinity;
  for (let i = 0; i < m.nodes.length; i++) for (let j = 0; j < i; j++)
    min = Math.min(min, Math.hypot(...m.nodes[i].pos.map((x, k) => x - m.nodes[j].pos[k])));
  assert(m.nodes.length < 2 || min > 30, 'no two repositories closer than 30 units (closest: ' + min.toFixed(1) + ')');
  m.links.forEach((l) => assert(l.source !== l.target && l.weight > 0));
  console.log('data tests passed (' + (vectors ? 'meaning' : 'keywords') + '):', repos.length, 'repositories,', m.types.length, 'types,',
    m.areas.length, 'areas, closest pair', min.toFixed(0), 'units' + (structure ? ', ' + m.linkSets.structure.links.length + ' structure links' : ''));
});
