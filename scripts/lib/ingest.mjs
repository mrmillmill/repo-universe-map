// Pure functions that turn GitHub API data into the records in site/repos.json. No network or file access here,
// so the unit tests can run them on fixtures.

export const README_LIMIT = 600;

// "MedRXiOS-MobileApp" -> "med rxi os mobile app" is wrong more often than it is right for product names, so the
// split is conservative: separators, then lower-to-upper boundaries, then letters-to-digits.
export function nameWords(name) {
  return String(name)
    .replace(/[-_.]+/g, ' ')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .replace(/\s+/g, ' ').trim().toLowerCase();
}

// Plain-text extract of a README: code blocks, images, badges, HTML and Markdown markers removed; headings kept as
// sentences. Cut at a sentence or word boundary so the extract never ends mid-word.
export function readmeExtract(markdown, limit = README_LIMIT) {
  if (!markdown) return '';
  let t = String(markdown).replace(/\r\n?/g, '\n')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/^\s{0,3}#{1,6}\s*(.+?)\s*#*\s*$/gm, '$1.')
    .replace(/^\s*([-*_])(\s*\1){2,}\s*$/gm, ' ')
    .replace(/^\s*[-*+]\s+/gm, '')
    .replace(/^\s*\|.*\|\s*$/gm, ' ')
    .replace(/[*_~>]+/g, ' ')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/[^\p{L}\p{N}\p{P}\p{Zs}\n]/gu, ' ')
    .replace(/\.\s*\./g, '.')
    .replace(/\s+/g, ' ').trim();
  if (t.length <= limit) return t;
  const cut = t.slice(0, limit), stop = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '));
  return stop > limit * 0.5 ? cut.slice(0, stop + 1) : cut.slice(0, cut.lastIndexOf(' ')).replace(/[,;:\s]+$/, '');
}

// Which repositories from the API listing belong on the map.
export function selectRepos(apiRepos, config) {
  const exclude = new Set((config.exclude || []).map((n) => n.toLowerCase()));
  return apiRepos.filter((r) => !r.private
    && (config.includeForks !== false || !r.fork)
    && (config.includeArchived !== false || !r.archived)
    && !exclude.has(r.name.toLowerCase()));
}

// One record. Facts that GitHub owns are refreshed on every run. Fields a person or the classifier curated
// (words, classification) are kept from the previous record when there is one.
export function toRecord(api, readmeMarkdown, previous) {
  return {
    id: api.full_name,
    name: api.name,
    words: previous && previous.words ? previous.words : nameWords(api.name),
    description: (api.description || '').trim(),
    readme: readmeExtract(readmeMarkdown),
    language: api.language || '',
    updated: String(api.pushed_at || api.updated_at || '').slice(0, 10),
    classification: previous && previous.classification ? previous.classification : null,
  };
}

// Full merge. Known repositories keep their position so colours and layout stay stable; new ones are appended by
// name; repositories that are gone from GitHub are dropped. Returns the records and a summary of what changed.
export function mergeRecords(previous, apiRepos, readmes, config) {
  const prevById = new Map(previous.map((r) => [r.id.toLowerCase(), r]));
  const selected = selectRepos(apiRepos, config), byId = new Map(selected.map((r) => [r.full_name.toLowerCase(), r]));
  const build = (api) => toRecord(api, readmes[api.full_name] || '', prevById.get(api.full_name.toLowerCase()));
  const kept = previous.filter((r) => byId.has(r.id.toLowerCase())).map((r) => build(byId.get(r.id.toLowerCase())));
  const added = selected.filter((r) => !prevById.has(r.full_name.toLowerCase()))
    .sort((a, b) => a.name.toLowerCase() < b.name.toLowerCase() ? -1 : 1).map(build);
  const FIELDS = ['description', 'readme', 'language', 'updated'];
  const changed = kept.filter((r) => { const p = prevById.get(r.id.toLowerCase()); return FIELDS.some((f) => (p[f] || '') !== r[f]); }).map((r) => r.name);
  return {
    records: kept.concat(added),
    summary: {
      added: added.map((r) => r.name),
      removed: previous.filter((r) => !byId.has(r.id.toLowerCase())).map((r) => r.name),
      changed,
      unclassified: kept.concat(added).filter((r) => !r.classification).map((r) => r.name),
    },
  };
}
