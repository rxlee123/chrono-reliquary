# CHRONO RELIQUARY — The Shattered Automaton

> An interactive 3D browser puzzle & playable diorama built end-to-end with **Hi3D MCP** (`https://agent.hi3d.ai/mcp`) for the **Hi3D Creative Hackathon**.

- **Play Live**: [https://rxlee123.github.io/chrono-reliquary/](https://rxlee123.github.io/chrono-reliquary/)
- **Source Code**: [https://github.com/rxlee123/chrono-reliquary](https://github.com/rxlee123/chrono-reliquary)

![CHRONO RELIQUARY Assembled Hero](qa/02-assembled-hero.png)

## What You Can Play

1. **Act I — Align the Hi3D Star-Map Relief**: Click the carved brass 3D medallion inset on the floating observatory to align its pointer with the North Crystal Beacon and ignite the constellation beam.
2. **Act II — Attune the Harmonic Astrolabe Rings**: Click the Inner, Middle, and Outer brass rings in resonance order, guided by cyan pulse cues and procedural Web Audio chimes.
3. **Act III — Magnetize the Hi3D-Segmented Automaton**: Click each hovering semantic body part—or press **Magnetize Core (`M`)**—to call all 6 Hi3D-segmented meshes home with damped spring physics and spark bursts.
4. **Studio & Judge Tools**:
   - **Part Dispersion (`0%–100%`)**: Live exploded view of the Hi3D Model Segmentation output with 3D-projected callout labels.
   - **Shading Inspector**: Switch live between `PBR`, `CLAY`, `WIRE`, and custom GLSL `DEPTH` contour shading.
   - **35s Choreographed Cinema Demo**: Click **Begin Cinema Demo** (or append `?cinema=1&clean=1`) for an automated camera sweep through every puzzle beat, exploded view, and shader pass.
   - **How It Was Built Drawer**: Inspect all 3 concept sheets, the Hi3D Relief EXR depth map, and the live MCP asset manifest in-app.

![Pipeline Drawer](qa/05-pipeline-drawer.png)

## How It Was Built with Hi3D MCP

Every hero 3D asset was generated programmatically through the Streamable HTTP **Hi3D MCP** server (`https://agent.hi3d.ai/mcp`) using OAuth 2.1 + PKCE and our sequential pipeline script (`scripts/run_hi3d_pipeline.py`) for **51 free credits total** (`$0` cash spend):

| Step | Hi3D MCP Tool | Output | Credits | Model Link |
| --- | --- | --- | --- | --- |
| 1 | `create_generation` (`v3.0 flash`, PBR) | Clockwork Arcane Guardian GLB | 7 pts | [View on Hi3D](https://www.hi3d.ai/3d-model/7ec0b51d390e4a9495042464f78cd9b0) |
| 2 | `create_split` (`character`, template `a`) | 6 Semantic Parts (`Head`, `Torso`, `LeftArm`, `RightArm`, `LeftLeg`, `RightLeg`) | 20 pts | [View on Hi3D](https://www.hi3d.ai/3d-model/cf9f8c45fabf406eaf72ab1e57030260) |
| 3 | `create_generation` (`v3.0 flash`, PBR) | Floating Observatory Shrine GLB | 7 pts | [View on Hi3D](https://www.hi3d.ai/3d-model/6849c31823d445aaa921eb5b5265d651) |
| 4 | `create_generation` (`v3.0 flash`, PBR) | Celestial Star-Map Medallion GLB | 7 pts | [View on Hi3D](https://www.hi3d.ai/3d-model/de1c97072b9f4705b4de2fe35c9b27dc) |
| 5 | `create_relief` (3D Bas-Relief) | High-precision EXR Depth Map | 10 pts | [View on Hi3D](https://www.hi3d.ai/3d-model/b9e60aaf530d488fac284a6ad0e0f448) |

Raw Hi3D GLBs (94.5 MB combined, ~1M tris each) were simplified and texture-compressed with `scripts/optimize_hi3d_glbs.mjs` (`@gltf-transform` + `meshoptimizer` + `sharp`) down to **6.24 MB total** while preserving all 6 semantic mesh names and full PBR shading for instant browser loading.

## Run Locally

```bash
cd app
npm install
npm run dev
```

Build for production:

```bash
cd app
npm run build
```
