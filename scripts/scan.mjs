// Scans local clones of the repositories in site/repos.json and writes site/structure.json:
// the structural facts (languages, dependencies, external services, deployment, cross-references) that the
// knowledge-graph links are built from. Reads files only; never executes repository code.
//
// Usage: node scripts/scan.mjs --clones <folder containing one clone per repository, named as on GitHub>
import { readFileSync, writeFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, extname, basename } from 'node:path';
import { execFileSync } from 'node:child_process';

const arg = process.argv.indexOf('--clones');
if (arg < 0 || !process.argv[arg + 1]) { console.error('Usage: node scripts/scan.mjs --clones <folder>'); process.exit(1); }
const clones = process.argv[arg + 1];
const repos = JSON.parse(readFileSync(new URL('../site/repos.json', import.meta.url), 'utf8'));

const LANG = { '.js': 'JavaScript', '.jsx': 'JavaScript', '.mjs': 'JavaScript', '.ts': 'TypeScript', '.tsx': 'TypeScript', '.py': 'Python',
  '.swift': 'Swift', '.rb': 'Ruby', '.html': 'HTML', '.css': 'CSS', '.scss': 'CSS', '.go': 'Go', '.rs': 'Rust', '.java': 'Java', '.kt': 'Kotlin',
  '.c': 'C', '.h': 'C', '.cpp': 'C++', '.storyboard': 'Interface Builder', '.md': 'Markdown', '.txt': 'Plain text' };
const TEXT = new Set([...Object.keys(LANG), '.json', '.yml', '.yaml', '.toml', '']);
const SKIP = /(^|\/)(node_modules|vendor|Pods|dist|build|\.git)\//;
const PY_STDLIB = new Set(['json', 'os', 'sys', 're', 'unittest', 'time', 'math', 'random', 'datetime', 'typing', 'collections', 'pathlib', 'logging', 'subprocess', 'itertools', 'functools']);
const IGNORED_HOSTS = /(^|\.)(w3\.org|shields\.io|github\.com|githubusercontent\.com|googleapis\.com|gstatic\.com|schema\.org|localhost|example\.com|mozilla\.org|apple\.com|npmjs\.com|lab\.github\.com|jsdelivr\.net|cloudflare\.com|unpkg\.com|creativecommons\.org|opensource\.org|jekyllrb\.com|rubygems\.org|bit\.ly|robotstxt\.org|google\.com|w3schools\.com|youtube\.com|editorconfig\.org|ghe\.io|amazonaws\.com|tasmo\.rocks|appbrewery\.co|imagekit\.io|github\.io)$/;

function listFiles(dir) {
  try { return execFileSync('git', ['-C', dir, 'ls-files'], { encoding: 'utf8', maxBuffer: 1 << 26 }).split('\n').filter(Boolean); }
  catch { const out = []; (function walk(rel) { for (const e of readdirSync(join(dir, rel))) { const p = rel ? rel + '/' + e : e; if (e === '.git') continue;
    statSync(join(dir, p)).isDirectory() ? walk(p) : out.push(p); } })(''); return out; }
}
function read(path) { try { const s = statSync(path); return s.size > 300000 ? readFileSync(path, 'utf8').slice(0, 300000) : readFileSync(path, 'utf8'); } catch { return ''; } }

const out = {};
for (const repo of repos) {
  const dir = join(clones, repo.name);
  if (!existsSync(dir)) { console.warn('missing clone:', repo.name); continue; }
  const files = listFiles(dir).filter((f) => !SKIP.test('/' + f) && basename(f) !== '.DS_Store');
  const languages = {}, deps = new Set(), services = new Set(), deploy = new Set(), references = new Set();
  for (const f of files) {
    const ext = extname(f).toLowerCase(), base = basename(f);
    if (LANG[ext]) languages[LANG[ext]] = (languages[LANG[ext]] || 0) + 1;
    if (base === 'vercel.json') deploy.add('Vercel');
    if (base === '_config.yml') deploy.add('Jekyll');
    if (!TEXT.has(ext) && base !== 'Gemfile') continue;
    const text = read(join(dir, f));
    if (!text) continue;
    // JavaScript written inside a page (a <script> element with a body and no src) is still JavaScript.
    if (ext === '.html' && /<script(?![^>]*\bsrc=)(?![^>]*type=["'](?:application\/(?:ld\+)?json|text\/template))[^>]*>\s*\S/i.test(text)) languages.JavaScript = (languages.JavaScript || 0) + 1;
    if (base === 'package.json') { try { const p = JSON.parse(text); for (const k of ['dependencies', 'devDependencies']) for (const d of Object.keys(p[k] || {})) deps.add('npm:' + d); } catch {} }
    if (base === 'Gemfile') for (const m of text.matchAll(/^\s*gem\s+['"]([^'"]+)['"]/gm)) deps.add('gem:' + m[1]);
    if (ext === '.py') for (const m of text.matchAll(/^\s*(?:import|from)\s+([A-Za-z_][\w]*)/gm)) if (!PY_STDLIB.has(m[1])) deps.add('py:' + m[1]);
    if (ext === '.swift') for (const m of text.matchAll(/^\s*import\s+([A-Za-z_]\w*)/gm)) deps.add('swift:' + m[1]);
    if (ext !== '.md' && base !== 'package-lock.json') for (const m of text.matchAll(/https?:\/\/([a-z0-9.-]+\.[a-z]{2,})/gi)) { const h = m[1].toLowerCase().replace(/^www\./, ''); if (!IGNORED_HOSTS.test(h)) services.add(h); }
    // A cross-reference is another repository's full name appearing as a whole word. Short, generic names are skipped.
    for (const other of repos) if (other.id !== repo.id && other.name.length > 5 && new RegExp('(^|[^A-Za-z0-9])' + other.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '($|[^A-Za-z0-9])', 'i').test(text)) references.add(other.id);
  }
  out[repo.id] = { files: files.length, languages, dependencies: [...deps].sort(), services: [...services].sort(), deploy: [...deploy].sort(), references: [...references].sort() };
}
writeFileSync(new URL('../site/structure.json', import.meta.url), JSON.stringify({ repos: out }, null, 1) + '\n');
console.log('Wrote site/structure.json for', Object.keys(out).length, 'repositories');
