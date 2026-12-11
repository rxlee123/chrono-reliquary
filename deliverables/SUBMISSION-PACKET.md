# CHRONO RELIQUARY — Hi3D Creative Hackathon Submission Packet

- **Live Playable Demo**: https://rxlee123.github.io/chrono-reliquary/
- **GitHub Repository**: https://github.com/rxlee123/chrono-reliquary
- **1080p Demo Video (35s w/ synced audio)**: `deliverables/chrono-reliquary-demo-1080p.mp4`
- **Event Post to Quote on X**: https://x.com/Hi3D_AI/status/2122338262903906789
- **Google Submission Form**: https://docs.google.com/forms/d/e/1FAIpQLSd8L6Y0oVS3qlocyB1YcZh4EmDMbq1fHqXtijweU79SOPiQDQ/viewform?usp=send_form
- **Deadline**: December 16, 2026
- **Credits Used**: 51 free Hi3D credits (`$0` cash spent, 254 credits remaining)

---

## Step 1 — Quote-Post on X

Quote https://x.com/Hi3D_AI/status/2122338262903906789 and attach **`deliverables/chrono-reliquary-demo-1080p.mp4`**.

### Ready-to-Paste X Quote-Post Copy

> Built **CHRONO RELIQUARY** — a playable 3D clockwork puzzle diorama powered end-to-end by **Hi3D MCP** (`agent.hi3d.ai/mcp`)!
>
> Instead of a static model viewer, I combined 3 Hi3D MCP tools in one live Three.js game (51 free credits total):
> • `create_generation` (v3.0 flash PBR) → Hero Automaton, Floating Observatory & Star-Map Medallion
> • `create_split` (Character Segmentation) → split the Guardian into 6 semantic 3D parts (`Head`, `Torso`, `LeftArm`, `RightArm`, `LeftLeg`, `RightLeg`) that physically orbit, magnetically snap home, & explode with live 3D callouts
> • `create_relief` → carved Star-Map EXR depth map
>
> Play it right in your browser (including Explode View, Clay/Wire/Depth shaders & Cinema Mode):
> https://rxlee123.github.io/chrono-reliquary/
>
> Code + MCP pipeline: https://github.com/rxlee123/chrono-reliquary
>
> @Hi3D_AI #Hi3D #GameDev #VibeCoding #Animation

### Optional Reply #1 (Attach `qa/05-pipeline-drawer.png`)

> How it was built under the hood:
> 1. Connected directly to Hi3D's Streamable HTTP MCP endpoint via OAuth 2.1 + PKCE
> 2. Ran `upload_input` → `quote_*` → `create_generation`, `create_split`, & `create_relief` sequentially in Python (`51` credits total)
> 3. Compressed the raw Hi3D GLBs from 94.5 MB → 6.2 MB with `gltf-transform` + `meshoptimizer` while keeping all 6 semantic part meshes intact for instant WebGL loading!

---

## Step 2 — Submit the Google Form

Open https://docs.google.com/forms/d/e/1FAIpQLSd8L6Y0oVS3qlocyB1YcZh4EmDMbq1fHqXtijweU79SOPiQDQ/viewform?usp=send_form and fill the 2 required fields:

1. **X Post Link**: Paste the URL of your quote-post from Step 1
2. **Hi3D Account Email**: Enter your Hi3D account email
