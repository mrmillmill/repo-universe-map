// Unit tests for the ingestion functions (scripts/lib/ingest.mjs). No network: GitHub API data comes from fixtures.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { nameWords, readmeExtract, selectRepos, toRecord, mergeRecords, README_LIMIT } from '../scripts/lib/ingest.mjs';

const previous = JSON.parse(readFileSync(new URL('./fixtures/repos.json', import.meta.url), 'utf8'));
const api = (name, extra = {}) => ({ name, full_name: 'mrmillmill/' + name, private: false, fork: false, archived: false,
  description: null, language: null, pushed_at: '2026-12-01T10:00:00Z', ...extra });

// names
assert.equal(nameWords('precalculus-simulator'), 'precalculus simulator');
assert.equal(nameWords('Zulu-CircuitSimulator'), 'zulu circuit simulator');
assert.equal(nameWords('repo_universe.map'), 'repo universe map');
assert.equal(nameWords('HTMLParser'), 'html parser');

// README extract: prose survives; code, images, badges, links, tables and HTML do not
const md = '# My Tool\r\n\r\n![logo](https://x.test/a.png) [![build](https://img.shields.io/b.svg)](https://ci.test)\r\n\r\nA **fast** tool for `parsing` things. See [the docs](https://docs.test/page).\r\n\r\n---\r\n\r\n```js\nconst secret = 1;\n```\r\n\r\n| a | b |\n|---|---|\n| 1 | 2 |\n\n<p align="center">Centered</p>\n\n- first point\n- second point\n';
const ex = readmeExtract(md);
assert.equal(ex, 'My Tool. A fast tool for parsing things. See the docs. Centered first point second point');
assert.equal(readmeExtract(''), ''); assert.equal(readmeExtract(null), '');
const long = readmeExtract('Sentence one is here. '.repeat(100));
assert(long.length <= README_LIMIT && long.endsWith('.'), 'long extract ends at a sentence within the limit');
const noStops = readmeExtract('word '.repeat(400));
assert(noStops.length <= README_LIMIT && !noStops.endsWith(' ') && noStops.split(' ').every((w) => w === 'word'), 'cut at a word boundary');

// selection
const listing = [api('a'), api('b', { fork: true }), api('c', { archived: true }), api('d', { private: true }), api('E')];
assert.deepEqual(selectRepos(listing, {}).map((r) => r.name), ['a', 'b', 'c', 'E'], 'private repositories are never included');
assert.deepEqual(selectRepos(listing, { includeForks: false, includeArchived: false, exclude: ['e'] }).map((r) => r.name), ['a']);

// one record: GitHub facts refreshed, curated fields kept
const old = previous.find((r) => r.name === 'swiftcodebuilder-api');
const rec = toRecord(api('swiftcodebuilder-api', { description: ' New text ', language: 'TypeScript' }), '# Hello', old);
assert.equal(rec.words, 'swift code builder api', 'curated words kept');
assert.deepEqual(rec.classification, old.classification, 'classification kept');
assert.deepEqual([rec.description, rec.language, rec.updated, rec.readme], ['New text', 'TypeScript', '2026-12-01', 'Hello.']);
assert.deepEqual(Object.keys(rec), Object.keys(old), 'same fields, same order as existing records');
const fresh = toRecord(api('Brand-NewThing'), '', undefined);
assert.equal(fresh.words, 'brand new thing'); assert.equal(fresh.classification, null); assert.equal(fresh.language, '');

// full merge: order stable, additions appended by name, removals dropped, summary correct
const apiAll = previous.filter((r) => r.name !== 'test').map((r) => api(r.name, { description: r.description, language: r.language || null, pushed_at: r.updated + 'T00:00:00Z' }));
apiAll.push(api('zeta-new'), api('alpha-new'), api('hidden', { private: true }));
apiAll.find((r) => r.name === 'cv').description = 'My résumé site';
const readmes = Object.fromEntries(previous.map((r) => ['mrmillmill/' + r.name, r.readme]));
const { records, summary } = mergeRecords(previous, apiAll, readmes, { owner: 'mrmillmill' });
assert.deepEqual(records.map((r) => r.name), previous.filter((r) => r.name !== 'test').map((r) => r.name).concat(['alpha-new', 'zeta-new']));
assert.deepEqual(summary.added, ['alpha-new', 'zeta-new']); assert.deepEqual(summary.removed, ['test']);
assert.deepEqual(summary.changed, ['cv']); assert.deepEqual(summary.unclassified, ['alpha-new', 'zeta-new']);
assert(records.every((r) => r.id.startsWith('mrmillmill/')) && !records.some((r) => r.name === 'hidden'));
// a run with nothing new on GitHub leaves the data unchanged
const same = mergeRecords(previous, previous.map((r) => api(r.name, { description: r.description, language: r.language || null, pushed_at: r.updated + 'T00:00:00Z' })), readmes, {});
assert.deepEqual(same.records, previous, 'no-op run reproduces site/repos.json exactly');
assert.deepEqual([same.summary.added, same.summary.removed, same.summary.changed], [[], [], []]);

console.log('ingest tests passed:', records.length, 'records after merge; extract limit', README_LIMIT);
