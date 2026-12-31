# Roadmap

## Next
1. **Code knowledge graph.** *Phase 1 in review (feature/knowledge-graph): repository-level facts and a Meaning/Structure
   link toggle. Phase 2: files, functions and calls inside each repository, and exposing the graph to agents.*
   Parse each repository (files, imports, dependencies) and add structural links
   alongside similarity links, with a toggle for what the links mean. Expose the same graph to coding agents.
2. **In-browser embedding model.** *In review (feature/embedding-model).* Replace TF-IDF with a sentence-embedding model run locally through WebGPU
   (for example Transformers.js), for meaning-based similarity and search with no service call.

## Supporting work
- Fetch repository data from the GitHub API instead of a hand-built `repos.json`.
- Have a language model write area and type names and descriptions.
- Manual corrections: rename a type, move a repository, mark two as related.
- Recent and pinned repositories; shareable view addresses.

## Later
3. Conversation as the main control. 4. Coding agents visible on the map. 5. Spatial computing (WebXR).
6. Gaze-driven focus. 7. Live health per repository. 8. Machine-checked correctness status.
9. Brain-computer input. 10. Purpose-level maps for AI-generated software.
