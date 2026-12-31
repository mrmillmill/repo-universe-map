# Repo universe map

A 3D map of code repositories. Repositories are drawn as nodes inside a sphere, grouped into
types and broader areas, and joined by links whose thickness shows similarity. You find a
repository by typing or speaking a description, or by rotating and zooming.

Prototype data: the 17 public repositories of github.com/mrmillmill.

## Run it

    npm install        # only needed for the browser tests (three.js is loaded from a CDN by the page)
    npm run serve      # then open http://localhost:8765
    npm test           # unit tests for the pipeline
    npm run embed      # optional: precompute embeddings into site/embeddings.json
    npm run scan -- --clones <folder>   # optional: rebuild site/structure.json from local clones

The page is static: `site/index.html` plus three scripts and one data file. No backend.

## Files

| File | Role |
| --- | --- |
| `site/repos.json` | Input data: one record per repository |
| `site/pipeline.js` | Text to vectors, similarity, graph, clustering, layout, search. Pure functions, no DOM |
| `site/embedder.js` | Loads the sentence-embedding model in the browser (Transformers.js), on demand |
| `site/scene.js` | Three.js rendering, camera, labels, depth effects |
| `site/app.js` | Search pane, details panel, list view, voice, timing log |
| `site/index.html` | Markup and styles |
| `site/structure.json` | Structural facts per repository, produced by the scanner |
| `scripts/scan.mjs` | Scans local clones and writes `site/structure.json` |
| `scripts/embed.mjs` | Precomputes repository embeddings into `site/embeddings.json` |
| `test/pipeline.test.js` | Unit tests (Node, no dependencies) |
| `test/browser/` | Headless Chrome scripts used during development (Playwright, Python) |
| `docs/DECISIONS.md` | What was built and why, in order |
| `docs/ROADMAP.md` | Planned work |
| `docs/BRANCHING.md` | Branch roles and the release flow |

## Repository records and classification

Each record in `site/repos.json` carries a `classification` with the same five fields for every repository:

| Field | Meaning | Values |
| --- | --- | --- |
| `kind` | What sort of thing it is | Interactive simulator, REST API, Static website, Mobile application, Script, Test suite, Tutorial exercise, Writing, Placeholder |
| `domain` | Subject area, as `Area: topic` | for example `Education: mathematics`, `Health: medication management` |
| `platform` | Where it runs | Browser, Node.js server, iOS, Python, Jekyll site, None |
| `purpose` | One sentence, verb first, saying what it does | free text |
| `status` | State of the code | active, archived, placeholder |

Similarity is computed from the name, `purpose`, `domain` and `kind`. The programming language is deliberately left
out: shared technology is a structural relationship, handled separately. The classifications were written after
reading each repository's files, not only its GitHub description.

## How it works

1. **Vectors.** Two kinds, both built from each repository's name, description, README excerpt and language:
   - *Meaning:* a 384-dimension vector from the sentence-embedding model `all-MiniLM-L6-v2`, run in the browser
     with Transformers.js. Used for similarity, links, types and areas when available.
   - *Keywords:* a TF-IDF vector with a small hand-written table of related terms. Always built. Used for keyword
     search, for the "shares" explanations, and for similarity when the model cannot load.
2. **Links.** Cosine similarity between vectors; each repository links to its 3 nearest neighbours above a threshold.
3. **Types.** Agglomerative clustering (average linkage).
4. **Areas.** Types and unclustered repositories are clustered again at a looser cutoff.

   Thresholds for keyword vectors are fixed (0.12 link, 0.16 type, 0.07 area). Embedding similarities sit on a
   different scale, so their thresholds are set relative to the data: mean + z standard deviations of all pairwise
   values, with z chosen to match where the keyword thresholds sit in the keyword distribution.
5. **Layout.** Deterministic. Areas get evenly spaced directions on a sphere; types form regular shapes
   inside an area; depth is scattered so nothing lies on one plane.
6. **Search.** Vector rank and BM25 keyword rank fused with reciprocal rank fusion. A meaning-based ranking is
   fused in as a third list: the query is embedded by the local model and compared with the repository vectors.
   Inside claude.ai, where the model cannot be downloaded, Claude supplies that ranking instead.

## Knowledge graph: structural links

The map can show two kinds of link, switched with the **Meaning** and **Structure** buttons. Node positions, types
sizes and areas stay the same, and so does the camera; only the links and the "connected to" list change. In Structure
mode each line carries a label saying what the two repositories share, for example "Shares Vercel · JavaScript".

With Structure selected, a row of buttons steps through the kinds of comparison: All, Languages, Dependencies,
Services, Deployment and Named in files (arrows move to the previous or next kind that has links). "All" keeps each
repository's three strongest links across every kind. A single kind shows every pair that shares something of that
kind, so no line means nothing is shared. Each button shows its link count; a kind with none is disabled.

- **Meaning:** similarity of purpose, as described above.
- **Structure:** facts found in the code. Two repositories are linked when they share a programming language, a
  dependency, an external service or a deployment target, or when one names the other in its files.
  Rare shared items count for more than common ones. HTML, CSS and documentation formats never create a link by
  themselves, because nearly every project has them.

`site/structure.json` holds the facts. To regenerate it, clone the repositories into one folder and run:

    npm run scan -- --clones <folder with one clone per repository>

The scanner reads files only and never runs repository code. It skips `node_modules` and similar vendored folders.

## Embeddings: where the vectors come from

The page looks for repository vectors in this order and uses the first complete set:

1. `site/embeddings.json`, produced by `npm run embed`. Commit it so every visitor gets a meaning-based map on
   first paint with no model download.
2. The browser's own cache (`localStorage`), filled the first time the model runs.
3. Otherwise the map opens organised by keywords, downloads the model (about 25 MB, cached by the browser),
   embeds the repositories and reorganises once. The header shows the current state.

A stored vector is reused only if the model name matches and the repository's text hash is unchanged.
The model is also loaded when the search pane opens, because search text has to be embedded too.
If the model cannot load (offline, or a host that blocks the download), everything keeps working on keywords.

## Visual encoding

| Channel | Meaning |
| --- | --- |
| Position | Area, then type |
| Colour | Type |
| Node size | Total similarity to linked repositories |
| Halo and dust | How recently the repository was updated |
| Link thickness | Cosine similarity |
| Sharpness and opacity | Distance from the viewer |
| Nebula | Area |

## Known limits

- `site/embeddings.json` is not committed yet, so the first visit starts on keywords and reorganises once.
- The embedding thresholds were derived from the keyword distribution and tested with synthetic vectors only.
- Most of the sample repositories have no description or README, so clustering has little text to use.
- `repos.json` was assembled by hand from the profile page; there is no GitHub API fetch yet.
- Structural links are coarse: whole-repository facts (languages, dependencies), not a graph of functions and files.
  For these 17 small, independent repositories they yield only four links.
- Voice search uses the browser's speech recognition where available. The Claude ranking exists only inside claude.ai.
- Area and type names are generated from shared terms and can read mechanically.

## Refreshing the data

The map's data lives in three files under `site/`: `repos.json` (one record per repository), `structure.json` (the
file scan) and `embeddings.json` (one vector per repository). The **Refresh data** workflow
(`.github/workflows/ingest.yml`) rebuilds all three every Monday, or on demand from the Actions tab, and opens a pull
request from `data/refresh` into `staging`. It follows the same branch policy as any other change.

| Step | Command | What it does |
| --- | --- | --- |
| Fetch | `npm run fetch` | Lists the owner's public repositories through the GitHub API and reads each README. |
| Clone | `npm run clone -- --into <folder>` | Shallow-clones each repository. Nothing in a clone is executed. |
| Scan | `npm run scan -- --clones <folder>` | Reads the clones and writes `structure.json`. |
| Embed | `npm run embed` | Computes the vectors and writes `embeddings.json`. |

Settings are in `repomap.config.json`: `owner` (GitHub user or organisation), `includeForks`, `includeArchived` and
`exclude` (repository names to leave off the map). To map a different account, change `owner`.

On each run, facts that GitHub owns (description, language, last push, README extract) are refreshed. Curated fields
(`words` and `classification`) are kept. A new repository appears with no classification until one is written.

One-time repository setting the workflow needs: Settings > Actions > General > Workflow permissions > tick
"Allow GitHub Actions to create and approve pull requests".

## Small screens

The bottom panel (captions, colour key, comparison buttons and map controls) collapses to a single "Controls" button.
On screens up to 760 px wide it starts collapsed so the map is clear; on wider screens it starts open. The last choice
is remembered in the browser. While collapsed in Structure mode, the button names the comparison in use.
