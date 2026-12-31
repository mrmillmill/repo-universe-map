# Roadmap

## Done
- **In-browser embedding model.** A sentence-embedding model (all-MiniLM-L6-v2 through Transformers.js) organises and
  searches by meaning, with keyword similarity as the fallback. Released December 2026.
- **Code knowledge graph, phase 1.** Repository-level facts (languages, dependencies, services, deployment,
  cross-references) from a file scan; Meaning/Structure switch; per-kind comparisons; line labels; heat scale.
  Released December 2026.

## Next, in order
1. **Automated ingestion.** A scheduled GitHub Action fetches the repository list from the GitHub API, runs the
   structure scan, computes embeddings and proposes the result as a pull request. Replaces the hand-built `repos.json`.
2. **Model-written classification.** A language model fills in kind, domain, platform, purpose and status for each
   repository and names the areas. Replaces hand-written classifications.
3. **Code knowledge graph, phase 2.** Files, functions and calls inside each repository, so Structure can show shared
   code and one repository calling another. Expose the graph to coding agents through a Model Context Protocol server.
4. **Conversation as the main control.** Ask in plain language; the map moves, filters and explains.

## Supporting work
- Manual corrections: rename a type, move a repository, mark two as related.
- Recent and pinned repositories; shareable view addresses.

## Later
4. Coding agents visible on the map. 5. Spatial computing (WebXR).
6. Gaze-driven focus. 7. Live health per repository. 8. Machine-checked correctness status.
9. Brain-computer input. 10. Purpose-level maps for AI-generated software.
