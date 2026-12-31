// Precompute repository embeddings so the map is organised by meaning on first paint, with no wait.
// Usage: npm run embed   (writes site/embeddings.json; commit it with the change to repos.json)
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { pipeline } from '@huggingface/transformers';

const require = createRequire(import.meta.url);
const P = require('../site/pipeline.js');
const MODEL = 'Xenova/all-MiniLM-L6-v2';   // must match site/embedder.js

const repos = JSON.parse(readFileSync(new URL('../site/repos.json', import.meta.url), 'utf8'));
const extractor = await pipeline('feature-extraction', MODEL, { dtype: 'q8' });
const texts = repos.map(P.embedText);
const vectors = (await extractor(texts, { pooling: 'mean', normalize: true })).tolist();

const items = {};
repos.forEach((r, i) => { items[r.id] = { hash: P.hashText(texts[i]), vector: vectors[i].map((x) => +x.toFixed(5)) }; });
writeFileSync(new URL('../site/embeddings.json', import.meta.url), JSON.stringify({ model: MODEL, items }));
console.log(`Wrote site/embeddings.json: ${repos.length} repositories, ${vectors[0].length} dimensions, model ${MODEL}`);
