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

## Not verified
- Motion smoothness was judged from still frames only.
- The Claude ranking was tested against a stand-in, not the live service.
- Voice search was not tested.
