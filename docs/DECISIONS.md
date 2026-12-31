# Decisions and build history

Built in one working session on 30 December 2026. Each entry is a decision that changed the product.

## Purpose
Test whether a spherical, spatial organization helps a person find and relate projects faster than a linear list.
Rule adopted at the start: every visual element must encode something about the data.

## Data and pipeline
- Stable identifier is `owner/name`. Position is never an identifier, because layout changes when data changes.
- TF-IDF vectors with cosine similarity were used because the page could not load an embedding model.
- k-nearest-neighbour graph (k = 3, minimum similarity 0.12) keeps the link count readable.
- Hybrid search: vector rank + BM25, fused with reciprocal rank fusion. A Claude ranking is fused as a third list, weighted double.
- Results and links show the terms that explain the match.

## Layout
1. First version: 3D force-directed layout. Distance encoded similarity.
2. Replaced by a structured layout: evenly spaced slots, regular polygons per type. Reason: regular, symmetric
   groups of at most six are recognised faster (proximity, symmetry, subitizing), and a fixed layout can be learned.
   Cost: distance no longer encodes fine similarity; link thickness carries it.
3. Areas added as a level above types, each a compact cluster with empty space between areas, for 50+ repositories.
4. Spacing inside types doubled, spacing between types in an area multiplied by 1.7, sphere enlarged to fit.
5. Areas wrapped onto the sphere and scattered in depth so nodes never line up on one plane. Offsets are
   deterministic. The earlier force layout remains available with `layout: 'force'`.

## Depth and focus
- Fog darkens the far side; node, halo and dust opacity fall with distance from the nearest node.
- Labels are two fixed layers, sharp text and a pre-blurred coloured copy, cross-faded by opacity only.
  An earlier version animated the blur radius and stuttered.
- Only the four nearest repositories can have readable labels. Hover always reveals a label.
- Labels avoid each other and other nodes, and choose the side facing open space.
- Bug fixed: labels were projected with the previous frame's camera and lagged during drags.

## Selection
- The camera flies to the node, faces it from outside the sphere, and stops where the node fills 44% of the view height.
- Sequence: zoom stops, panel backdrop fades in and scene dims, text types in, frame draws.
- The selected node turns grey and fades once the panel is open, so the text is easiest to read.

## Look
- Neon colour per type; unclustered repositories are violet. Less colourblind-safe than the first palette.
- Star dust per node (amount = recency), particle cloud per type, nebula per area, background star field.

## Controls
- Search pane is hidden by default behind a "Search" toggle and hides again when a repository opens.
- Zoom buttons, Reset view, Overview, Rotate. Zoomed out, areas show a name and a one-line description.
- Time-to-find log (first keystroke to opening a repository), per view, stored in the browser.

## Spacing guarantee (added during review of the embedding model)
- With the real model, one type gained five or six members and its nodes sat too close: the polygon radius grew
  slowly with group size, so the gap between neighbours shrank as groups got larger.
- The radius is now derived from a fixed neighbour distance (64 units), so spacing is the same for any group size.
- The sphere radius is a minimum and grows automatically until no two areas touch.
- Areas are wrapped onto the sphere with an azimuthal equidistant projection, which keeps spacing at the rim of a
  large area. The earlier projection squeezed it.

## Uniform classification (added during review of the embedding model)
- With raw fields, the model grouped five unrelated repositories as "Html + Web": most had no description, so the
  language was the only signal. Every repository now has the same five classification fields, written after reading
  its files. Similarity uses name, purpose, domain and kind, and ignores the programming language.
- Two repositories are empty and one holds only a README; they are classified as placeholders, by their stated intent.

## Embedding model (feature/embedding-model)
- Similarity now comes from `all-MiniLM-L6-v2` run in the browser with Transformers.js 4.3.2 (WebAssembly, 8-bit
  quantised). WebGPU was not needed at this scale and is left for larger sets.
- Keyword (TF-IDF) vectors are kept: for BM25 search, for term explanations, and as the fallback.
- Thresholds for embedding similarity are relative (mean + z standard deviations), because cosine values from an
  embedding model have a non-zero baseline and fixed keyword thresholds would merge everything into one cluster.
- Link weights are rescaled for drawing; the panel shows the true cosine value.
- Vectors are looked up in `embeddings.json`, then the browser cache, then computed. Reorganising the map waits
  until no repository is open, because it moves every node.

## Knowledge graph, phase 1 (feature/knowledge-graph)
- A scanner reads local clones and records, per repository: file count, languages, dependencies (npm, RubyGems,
  Python and Swift imports), external services, deployment targets, and mentions of other repositories.
- Structural links use those facts with inverse-frequency weighting. Generic formats (HTML, CSS, Markdown) are
  excluded after the first run linked every web page to every other one.
- Cross-references need a whole-word match on a name longer than five characters, after "Story" matched "history".
- Links are a second link set over the same layout, switched in the page. Layout still comes from meaning.
- Scope is deliberately whole-repository. A graph of files, functions and calls inside each repository is phase 2.

## Not verified
- Motion smoothness was judged from still frames only.
- The Claude ranking was tested against a stand-in, not the live service.
- Voice search was not tested.
- The embedding feature was tested with a stand-in model that returns bag-of-words vectors. The real model
  download, its speed, and the quality of its clusters were not verified before the pull request.

## Automated ingestion (December 2026)

- **Data refresh is a pull request, not a push.** The workflow commits to `data/refresh` and opens a pull request into
  `staging`, so refreshed data is reviewed and promoted like code.
- **Refreshed versus curated fields.** GitHub owns description, language, last push and README; those are overwritten
  each run. `words` and `classification` are curated and survive a refresh.
- **Stable order.** Known repositories keep their position in `repos.json`; new ones are appended. Colours and layout
  therefore do not reshuffle when a repository is added.
- **README extract, not the README.** At most 600 characters of plain prose (code, images, badges, tables and HTML
  removed), cut at a sentence or word boundary.
- **Public repositories only.** The fetch drops anything the API marks private, whatever token is used.
- **Algorithm tests use frozen fixtures** (`test/fixtures`); `test/data.test.js` checks the live data. A data refresh
  cannot break an algorithm test, and bad data cannot pass unnoticed.
- **Embedding failure is not fatal.** If the model cannot be downloaded in the workflow, `embeddings.json` is removed
  and the browser computes the vectors, as before.
- **Lockfile.** `package-lock.json` is committed and the workflow installs with `npm ci`.

