// Refreshes site/repos.json from the GitHub API: the public repositories of the owner in repomap.config.json, with
// each one's description, primary language, last push date and a plain-text README extract.
//
// Usage: npm run fetch            (set GITHUB_TOKEN to raise the API rate limit; public data needs no token)
// Writes site/repos.json and prints a summary. With --summary <file>, also writes the summary as Markdown.
import { readFileSync, writeFileSync } from 'node:fs';
import { mergeRecords } from './lib/ingest.mjs';

const root = new URL('../', import.meta.url);
const config = JSON.parse(readFileSync(new URL('repomap.config.json', root), 'utf8'));
if (!/^[A-Za-z0-9-]+$/.test(config.owner || '')) { console.error('repomap.config.json: "owner" must be a GitHub user or organisation name'); process.exit(1); }

const API = 'https://api.github.com';
const headers = { 'User-Agent': 'repo-universe-map', 'X-GitHub-Api-Version': '2022-11-28', Accept: 'application/vnd.github+json' };
if (process.env.GITHUB_TOKEN) headers.Authorization = 'Bearer ' + process.env.GITHUB_TOKEN;

async function get(path, accept) {
  const res = await fetch(API + path, { headers: accept ? { ...headers, Accept: accept } : headers });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`GitHub API ${res.status} for ${path}: ${(await res.text()).slice(0, 200)}`);
  return accept ? res.text() : res.json();
}

const apiRepos = [];
for (let page = 1; page <= 20; page++) {
  const batch = await get(`/users/${config.owner}/repos?type=owner&sort=full_name&per_page=100&page=${page}`);
  if (!batch) throw new Error(`GitHub user or organisation not found: ${config.owner}`);
  apiRepos.push(...batch);
  if (batch.length < 100) break;
}

const readmes = {};
for (const r of apiRepos) {
  if (r.private) continue;
  readmes[r.full_name] = (await get(`/repos/${r.full_name}/readme`, 'application/vnd.github.raw+json')) || '';
}

const reposUrl = new URL('site/repos.json', root);
const previous = JSON.parse(readFileSync(reposUrl, 'utf8'));
const { records, summary } = mergeRecords(previous, apiRepos, readmes, config);
if (!records.length) throw new Error('No repositories selected; refusing to write an empty site/repos.json');
writeFileSync(reposUrl, JSON.stringify(records, null, 1) + '\n');

const line = (label, list) => `- ${label}: ${list.length ? list.join(', ') : 'none'}`;
const text = [`Repositories on the map: ${records.length}`, line('Added', summary.added), line('Removed', summary.removed),
  line('Changed on GitHub', summary.changed), line('Not yet classified', summary.unclassified)].join('\n');
console.log(text);
const at = process.argv.indexOf('--summary');
if (at > 0 && process.argv[at + 1]) writeFileSync(process.argv[at + 1], text + '\n');
