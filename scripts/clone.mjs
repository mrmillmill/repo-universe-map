// Shallow-clones every repository in site/repos.json into a folder, for scripts/scan.mjs to read.
// Cloning only downloads files; nothing from the repositories is executed.
//
// Usage: node scripts/clone.mjs --into <folder>
import { readFileSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';

const at = process.argv.indexOf('--into');
if (at < 0 || !process.argv[at + 1]) { console.error('Usage: node scripts/clone.mjs --into <folder>'); process.exit(1); }
const into = process.argv[at + 1];
mkdirSync(into, { recursive: true });
const repos = JSON.parse(readFileSync(new URL('../site/repos.json', import.meta.url), 'utf8'));
let ok = 0;
for (const r of repos) {
  if (!/^[\w.-]+\/[\w.-]+$/.test(r.id)) { console.warn('skipped (unexpected id):', r.id); continue; }
  const dir = join(into, r.name);
  if (existsSync(dir)) { ok++; continue; }
  try {
    // Hooks and submodules are off, so a clone cannot run anything; an empty repository clones as an empty folder.
    execFileSync('git', ['-c', 'core.hooksPath=/dev/null', 'clone', '--quiet', '--depth', '1', '--no-tags', '--no-recurse-submodules',
      `https://github.com/${r.id}.git`, dir], { stdio: ['ignore', 'ignore', 'pipe'], timeout: 120000 });
    ok++;
  } catch (e) { console.warn('could not clone', r.id, '-', String(e.stderr || e.message).trim().split('\n').pop()); }
}
console.log(`Cloned ${ok} of ${repos.length} repositories into ${into}`);
