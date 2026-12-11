# CHRONO RELIQUARY: The Shattered Automaton — Design & Contract

**Venture**: `hi3d-hackathon` | **Target**: Hi3D Creative Hackathon ($3,000 Grand Prize / $200 × 10 winners)
**Deadline**: 2026-12-16 (Submission: X quote-post of `@Hi3D_AI` status `2122338262903906789` + Google Form)
**Budget**: `$0` cash spend | `<= 200` free Hi3D credits (promo code `Hi3DCreator`)

## 1. Grand-Prize Concept
**CHRONO RELIQUARY** is a tactile, Studio-Ghibli-meets-*The Room* **interactive 3D browser puzzle & playable diorama** built end-to-end with **Hi3D MCP** (`https://agent.hi3d.ai/mcp`).

### Why This Wins
1. **Triple Hi3D MCP Showcase** (not just a static model viewer):
   - **`Image-to-3D` (Hero Automaton)**: Generates the central Clockwork Arcane Guardian `.glb` from studio concept art.
   - **`Model Segmentation` (Semantic Part Splitting)**: Splits the Hero Automaton via Hi3D MCP into real semantic 3D sub-parts so the game can **physically scatter, orbit, inspect, explode-view, and magnetically reassemble** the real segmented meshes!
   - **`Image-to-3D Relief` (Celestial Star-Map Medallion)**: Generates a real carved 3D bas-relief `.glb` + depth map that serves as the **interactive rotating sundial/compass lock** embedded in the diorama pedestal!
   - *(Optional 4th job if credits permit after quoting)*: **`Image-to-3D` (Floating Observatory Pedestal)** or **`Multicolor` variant** toggle for stylized 4-color collectible mode.
2. **Playable 60-Second Game Loop (Instant Wow on X)**:
   - **Act I — Fractured Awakening**: The floating clockwork island drifts in a twilight sky filled with golden dust motes and orbital astrolabe rings. The Guardian's Hi3D-segmented parts hover fractured in slow-motion orbit around the pedestal.
   - **Act II — 3-Step Tactile Puzzle**:
     1. **Align the Hi3D Relief Star-Map**: Drag/click the carved 3D bas-relief medallion on the pedestal to align its glowing constellation beam with the north crystal pylon.
     2. **Tune the Harmonic Rings**: Click the 3 rotating brass astrolabe rings in resonance order (guided by visual pulse + musical Web Audio chime harmonics).
     3. **Reassemble the Segmented Automaton**: Click each floating Hi3D-segmented part (or hit **Magnetize All**) — every part rockets inward with spring physics, sparks, and mechanical lock-in audio!
   - **Act III — Ascension**: When all segmented parts lock in, the Automaton ignites with turquoise bloom, levitates above the pedestal, and unlocks **Free Play / Studio Modes**!
3. **Interactive Studio & Judge Modes** (1-click bottom HUD):
   - **Play Mode** (guided 3-step interactive puzzle with subtle objective pill)
   - **Explode Mode** (smooth interactive slider `0% -> 100%` exploding the Hi3D-segmented 3D parts outward with technical callout labels!)
   - **Shading Inspector** (`PBR` / `Clay` / `Wireframe` / `Relief Depth`)
   - **Auto-Cinema Camera** (silky 35-second choreographed camera sweep + explode + reassemble showcase ideal for recording the X demo video at 60fps!)
   - **Hi3D MCP Pipeline Drawer** (shows exact concept art -> live MCP tool calls -> credit quotes/spend -> segmented part inventory -> GitHub repo link)

## 2. Technical Architecture
- **Directory**: `/srv/profit-machine/ventures/hi3d-hackathon/app/` (Vite + React/TypeScript or Vanilla TypeScript + Three.js `three`, `EffectComposer` + `UnrealBloomPass` + `RoomEnvironment` PMREM studio lighting, `OrbitControls`, `GLTFLoader`, `DRACOLoader` if needed, zero heavy bloat).
- **MCP Pipeline Scripts**: `/srv/profit-machine/ventures/hi3d-hackathon/scripts/`:
  - `hi3d_oauth_exchange.py`: Exchanges OAuth `code` + PKCE verifier from `.secrets/hi3d-oauth-pending.json` into `.secrets/hi3d-mcp-token.json` (`chmod 600`), supports automatic refresh token flow.
  - `hi3d_mcp_client.py`: Clean Streamable HTTP JSON-RPC 2.0 MCP client for `https://agent.hi3d.ai/mcp` (`initialize`, `tools/list`, `tools/call`), with hard credit-cap guard (`--max-credits`), quote-before-confirm check, task polling, and automatic download into `app/public/assets/hi3d/` + manifest logging to `app/public/assets/hi3d/manifest.json`.
- **Asset Contract (`app/public/assets/hi3d/manifest.json`)**:
  - App reads `manifest.json` on startup.
  - Supports BOTH:
    - `mode: "procedural_fallback"` (high-craft procedural brass/obsidian placeholder parts & procedural relief so the entire game, shaders, physics, audio, and UI are 100% testable immediately!)
    - `mode: "hi3d_live"` (loads actual Hi3D MCP-generated `automaton.glb`, `parts/*.glb` from Hi3D Model Segmentation, `relief.glb` + `relief-depth.png` from Hi3D Image-to-3D Relief, and `shrine.glb` if generated, auto-normalizing bounding boxes, center pivots, and scale!).
- **Deployment & Demo Video**:
  - Static production build (`npm run build`) with `base: './'` so it deploys cleanly to GitHub Pages (`gh`) at `$0` cost.
  - Video capture: Install headless Playwright/Chromium (in `.cache/playwright`) OR WebGL canvas capture + `ffmpeg` to render a crisp 1080p 60fps 45-second MP4 demo video with synchronized Web Audio / music-box SFX + title cards for the X quote-post!

## 3. Acceptance Criteria
- [ ] `hi3d_mcp_client.py` connects to `https://agent.hi3d.ai/mcp`, lists tools, checks balance/quotes, and generates real assets within `<= 200` free credits (`$0` cash).
- [ ] Every generated asset is genuinely integrated into the playable Three.js scene and visibly highlighted in Explode Mode + MCP Pipeline Drawer.
- [ ] Zero console errors, `npm run build` passes cleanly, responsive desktop + mobile layout, smooth WebGL rendering with ACES Filmic lighting + bloom + procedural Web Audio.
- [ ] Verified live deployment URL (GitHub Pages) + recorded 45s 1080p MP4 X demo video + ready-to-paste X quote-post copy + Google Form submission packet.
