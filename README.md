# Repo universe map

A 3D map of code repositories. Repositories are drawn as nodes inside a sphere, grouped into
types and broader areas, and joined by links whose thickness shows similarity. You find a
repository by typing or speaking a description, or by rotating and zooming.

Prototype data: the 17 public repositories of github.com/mrmillmill.

## Run it

    npm install        # only needed for the browser tests (three.js is loaded from a CDN by the page)
    npm run serve      # then open http://localhost:8765
    npm test           # unit tests for the pipeline

The page is static: `site/index.html` plus three scripts and one data file. No backend.

## Files

| File | Role |
| --- | --- |
| `site/repos.json` | Input data: one record per repository |
| `site/pipeline.js` | Text to vectors, similarity, graph, clustering, layout, search. Pure functions, no DOM |
| `site/scene.js` | Three.js rendering, camera, labels, depth effects |
| `site/app.js` | Search pane, details panel, list view, voice, timing log |
| `site/index.html` | Markup and styles |
| `test/pipeline.test.js` | Unit tests (Node, no dependencies) |
| `test/browser/` | Headless Chrome scripts used during development (Playwright, Python) |
| `docs/DECISIONS.md` | What was built and why, in order |
| `docs/ROADMAP.md` | Planned work |
| `docs/BRANCHING.md` | Branch roles and the release flow |

## How it works

1. **Vectors.** Each repository's name, description, README excerpt and language become a TF-IDF vector,
   with a small hand-written table of related terms.
2. **Links.** Cosine similarity between vectors; each repository links to its 3 nearest neighbours above 0.12.
3. **Types.** Agglomerative clustering (average linkage, cutoff 0.16).
4. **Areas.** Types and unclustered repositories are clustered again at a looser cutoff (0.07).
5. **Layout.** Deterministic. Areas get evenly spaced directions on a sphere; types form regular shapes
   inside an area; depth is scattered so nothing lies on one plane.
6. **Search.** Vector rank and BM25 keyword rank fused with reciprocal rank fusion. Where the host page
   can ask Claude, a meaning-based ranking is fused in as a third list.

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

- Similarity is lexical, not a sentence-embedding model. It only matches words it has seen.
- Most of the sample repositories have no description or README, so clustering has little text to use.
- `repos.json` was assembled by hand from the profile page; there is no GitHub API fetch yet.
- Voice search and the Claude ranking depend on capabilities of the page host (built as a claude.ai artifact).
  Outside that host, voice uses the browser's speech recognition where available and the Claude ranking is skipped.
- Area and type names are generated from shared terms and can read mechanically.
