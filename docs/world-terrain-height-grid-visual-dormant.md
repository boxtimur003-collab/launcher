# Dormant visual proof: relative cached terrain heights, not blocks

`TERRAIN_HEIGHT_GRID_VISUAL_READY` is false. `TerrainHeightGridPreviewDraft` is not mounted in App, the catalog, import confirmation, native bridge or online flows. This component is a source-only illustration of the earlier tiny Java 1.20.1 cached WORLD_SURFACE metadata proof. It is not a map renderer, actual world geometry, a playable world, or a full 3D Minecraft view.

## Data and rendering contract

- Exact bounded contract from `worldTerrainDraft.ts`: one of 16×16, 16×32, 32×16 or 32×32 relative grids, at most four complete 16×16 chunks, DataVersion 3465 and stored offsets 0…384 from `minY=-64`. Every missing chunk has 256 null samples, a zero is a stored empty column, positive values are cached offsets. Reject wrong data version, extra keys (including seed/coordinates), accessors, sparse/oversized arrays, partial chunks, malformed values or chunk counts. Validation snapshots the accepted values. This is a defensive display validation for a bounded decoded/structured-cloned contract, not a sandbox against arbitrary JavaScript execution.
- Original isometric SVG projection: each positive stored height is a discrete colored top facet; a side join shows relative step only when both adjacent samples are positive and known. Missing chunks/columns have separate dashed plane marks; stored empty columns are different plane marks. No wall to a missing column, no interpolation, no textured/material/block geometry, no absolute location, no files, links or external visual resources. A fixed schematic vertical scale is explicitly labeled, not a game-scale measurement. Shapes are limited to at most 3 per cell, within a bounded local view box. Color bands encode low-to-high stored offsets, not Minecraft block IDs, biome colors or actual terrain appearance.
- Visible figure and SVG label say **Предпросмотр сохранённых высот — не блоки и не 3D-мир Minecraft**. SVG has title and descriptive accessible name including positive, empty and missing counts; legend distinguishes those states without depending on color alone. Invalid data yields a plain status message with no SVG.

## Synthetic proof

`tests/terrain-height-grid-draft.test.ts` exercises relative projection, cell counts, bounded finite face points, no side joins on uniform/empty grids, wrong version/dimensions, hole integrity, value bounds, extra keys and getters that must not execute. `scripts/qa/terrain-height-grid-visual.test.tsx` independently authors a tiny in-memory Minecraft-format ZIP+MCA cached-height metadata fixture, invokes actual dormant decoder and then actual React SVG component through `renderToStaticMarkup`. It validates the visible disclaimer, accessible title/desc, exact counts (759 positive, 9 zero, 256 missing), no path/private metadata, no external resource/HTML injection, and invalid input fallback. The generated synthetic SVG and relative grid JSON are test-only output if `TERRAIN_PREVIEW_FIXTURE_OUT` is explicitly set. This fixture is not a game-generated/verified playable world; no real user archive is accessed.

Reproduce the targeted visual proof locally with existing project dependencies:

```sh
node node_modules/esbuild/bin/esbuild tests/terrain-height-grid-draft.test.ts scripts/qa/terrain-height-grid-visual.test.tsx --bundle --platform=node --format=cjs --target=node20 --loader:.css=empty --outdir=dist/terrainvisual
TERRAIN_PREVIEW_FIXTURE_OUT=/tmp/terrain-visual-proof node --test dist/terrainvisual/tests/*.js dist/terrainvisual/scripts/qa/*.js
```

Actual browser screenshot is separate evidence. Local Chromium executable was unavailable; existing rasterizer did not render SVG because its SVG delegate was missing/security-restricted. The original component-generated standalone SVG is retained as test-only visual illustration, not a browser screenshot. No dependency, service or network workaround used. Before any product mount, complete the decoder's separate real-authorized tiny world verification, review the consent/ownership and renderer budget, and verify actual browser/native display and accessibility. Do not claim real 3D or installed map support.
