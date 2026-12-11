#!/usr/bin/env python3
"""Sequential Hi3D MCP asset generation pipeline for CHRONO RELIQUARY.

Executes one job at a time (respecting concurrency=1), enforces a hard credit
budget cap, downloads all GLBs / segmented parts / EXR relief depth map into
app/public/assets/hi3d/, and writes manifest.json.
"""
from __future__ import annotations

import json
import subprocess
import sys
import time
import urllib.error
import urllib.request
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
VENTURE = ROOT
OUT_DIR = VENTURE / "app/public/assets/hi3d"
PARTS_DIR = OUT_DIR / "parts"
TOKEN_FILE = ROOT / ".secrets/hi3d-mcp-token.json"
QUOTES_FILE = ROOT / ".tmp/hi3d-quotes.json"
LOG_FILE = ROOT / ".tmp/hi3d-pipeline-state.json"
ENDPOINT = "https://agent.hi3d.ai/mcp"

AUTOMATON_TASK_ID = "7ec0b51d390e4a9495042464f78cd9b0"
MAX_EXTRA_CREDITS = 60  # Hard safety guard on top of the 7 already spent


class McpSession:
    def __init__(self) -> None:
        self.sid: str | None = None
        self.rid = 0
        self.token = self._load_token()
        self._init()

    def _load_token(self) -> str:
        data = json.loads(TOKEN_FILE.read_text())
        obtained = int(data.get("obtained_at", 0))
        expires_in = int(data.get("expires_in", 3600))
        if obtained and (time.time() > obtained + expires_in - 180):
            subprocess.run(
                [sys.executable, str(VENTURE / "scripts/hi3d_oauth_exchange.py"), "--refresh"],
                check=True,
            )
            data = json.loads(TOKEN_FILE.read_text())
        return data["access_token"]

    def _rpc(self, method: str, params: dict | None = None, notify: bool = False) -> dict:
        self.token = self._load_token()
        payload: dict = {"jsonrpc": "2.0", "method": method}
        if not notify:
            self.rid += 1
            payload["id"] = self.rid
        if params is not None:
            payload["params"] = params
        headers = {
            "Authorization": f"Bearer {self.token}",
            "Content-Type": "application/json",
            "Accept": "application/json, text/event-stream",
        }
        if self.sid:
            headers["Mcp-Session-Id"] = self.sid
        req = urllib.request.Request(ENDPOINT, json.dumps(payload).encode(), headers)
        with urllib.request.urlopen(req, timeout=90) as r:
            self.sid = r.headers.get("Mcp-Session-Id", self.sid)
            ct = r.headers.get("Content-Type", "")
            body = r.read().decode("utf-8", "ignore").strip()
            if not body:
                return {}
            if "text/event-stream" in ct:
                evs = []
                for line in body.splitlines():
                    if line.startswith("data:"):
                        raw = line[5:].strip()
                        if raw:
                            try:
                                evs.append(json.loads(raw))
                            except Exception:
                                pass
                for ev in reversed(evs):
                    if notify or ev.get("id") == payload.get("id"):
                        return ev
                return evs[-1] if evs else {}
            return json.loads(body)

    def _init(self) -> None:
        self._rpc(
            "initialize",
            {
                "protocolVersion": "2024-11-05",
                "capabilities": {},
                "clientInfo": {"name": "chrono-reliquary-pipeline", "version": "1.0"},
            },
        )
        self._rpc("notifications/initialized", notify=True)

    def call(self, tool: str, args: dict) -> dict:
        res = self._rpc("tools/call", {"name": tool, "arguments": args})
        result = res.get("result", res)
        sc = result.get("structuredContent")
        if sc is not None:
            return sc
        content = result.get("content", [])
        for item in content:
            if item.get("type") == "text":
                try:
                    return json.loads(item["text"])
                except Exception:
                    return {"raw_text": item["text"]}
        return result


def poll_task(mcp: McpSession, label: str, task_id: str, timeout_s: int = 480) -> dict:
    deadline = time.time() + timeout_s
    while time.time() < deadline:
        res = mcp.call("get_task", {"task_id": task_id})
        status = (res.get("status") or res.get("stage") or "").lower()
        print(f"[POLL] {label} ({task_id}): status={status} progress={res.get('progress')} pts={res.get('actual_points')}", flush=True)
        if status in ("succeeded", "completed", "success", "done"):
            outs = mcp.call("get_task_outputs", {"task_id": task_id})
            return {"task": res, "outputs": outs}
        if status in ("failed", "error", "canceled", "cancelled"):
            return {"task": res, "outputs": None, "failed": True}
        wait_s = int(res.get("next_poll_after") or 8)
        time.sleep(max(4, min(wait_s, 15)))
    return {"task": {"task_id": task_id, "status": "timeout"}, "failed": True}


def extract_asset_urls(task_bundle: dict) -> list[dict]:
    found: list[dict] = []
    seen: set[str] = set()

    def walk(obj, hint: str = "") -> None:
        if isinstance(obj, dict):
            url = obj.get("url") or obj.get("download_url") or obj.get("model_url") or obj.get("file_url")
            if isinstance(url, str) and url.startswith("http") and url not in seen:
                seen.add(url)
                found.append({
                    "url": url,
                    "name": obj.get("name") or obj.get("filename") or obj.get("format") or obj.get("kind") or hint,
                    "format": (obj.get("format") or obj.get("file_type") or "").lower(),
                    "kind": (obj.get("kind") or obj.get("type") or hint).lower(),
                })
            for k, v in obj.items():
                if k in ("preview_url", "model_page_url", "thumbnail_url", "cover_url"):
                    continue
                if isinstance(v, str) and v.startswith("http") and any(ext in v.lower() for ext in (".glb", ".obj", ".stl", ".fbx", ".zip", ".exr", ".png")) and v not in seen:
                    seen.add(v)
                    found.append({"url": v, "name": k, "format": "", "kind": k})
                elif isinstance(v, (dict, list)):
                    walk(v, k)
        elif isinstance(obj, list):
            for idx, item in enumerate(obj):
                walk(item, f"{hint}_{idx}")

    walk(task_bundle.get("outputs") or {})
    walk(task_bundle.get("task") or {})
    return found


def download_file(url: str, dest: Path) -> int:
    dest.parent.mkdir(parents=True, exist_ok=True)
    req = urllib.request.Request(url, headers={"User-Agent": "chrono-reliquary/1.0"})
    with urllib.request.urlopen(req, timeout=180) as r:
        data = r.read()
    dest.write_bytes(data)
    return len(data)


def submit_with_retry(mcp: McpSession, tool: str, quote_id: str, label: str) -> dict:
    for attempt in range(4):
        res = mcp.call(tool, {"quote_id": quote_id, "confirmed": True})
        if res.get("task_id"):
            print(f"[SUBMIT] {label}: task_id={res['task_id']}", flush=True)
            return res
        print(f"[SUBMIT RETRY {attempt+1}] {label}: {json.dumps(res, ensure_ascii=False)[:300]}", flush=True)
        time.sleep(10)
    return res


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    PARTS_DIR.mkdir(parents=True, exist_ok=True)
    quotes_cache = json.loads(QUOTES_FILE.read_text())
    file_tokens = {k: v["file_token"] for k, v in quotes_cache["tokens"].items()}

    mcp = McpSession()
    state: dict = {"jobs": {}, "extra_credits_spent": 0, "files": {}}

    def save_state() -> None:
        LOG_FILE.write_text(json.dumps(state, indent=2, ensure_ascii=False))

    # 1. Poll already-submitted Hero Automaton (v3.0 flash, 7 credits)
    print("=== STEP 1: Wait for Hero Automaton (v3.0 flash) ===", flush=True)
    auto_res = poll_task(mcp, "automaton", AUTOMATON_TASK_ID)
    state["jobs"]["automaton"] = auto_res
    save_state()
    if not auto_res.get("failed"):
        urls = extract_asset_urls(auto_res)
        print("[ASSETS automaton]", json.dumps(urls, ensure_ascii=False)[:500], flush=True)
        glb = next((u for u in urls if ".glb" in u["url"].lower() or u["format"] == "glb"), urls[0] if urls else None)
        if glb:
            sz = download_file(glb["url"], OUT_DIR / "automaton.glb")
            state["files"]["automaton"] = {"path": "./assets/hi3d/automaton.glb", "bytes": sz}
            print(f"[SAVED] automaton.glb ({sz} bytes)", flush=True)
    save_state()

    # 2. Model Segmentation (create_split, character template 'a', 20 credits) on Hero Automaton
    if not auto_res.get("failed") and state["extra_credits_spent"] + 20 <= MAX_EXTRA_CREDITS:
        print("=== STEP 2: Model Segmentation (character split) ===", flush=True)
        q_split = mcp.call("quote_split", {
            "model_task_id": AUTOMATON_TASK_ID,
            "split_type": "character",
            "template": "a",
            "license": "private",
        })
        print("[QUOTE split]", json.dumps(q_split, ensure_ascii=False)[:500], flush=True)
        pts = int(q_split.get("estimated_points") or 20)
        if q_split.get("can_submit") and state["extra_credits_spent"] + pts <= MAX_EXTRA_CREDITS:
            sub = submit_with_retry(mcp, "create_split", q_split["quote_id"], "split")
            if sub.get("task_id"):
                state["extra_credits_spent"] += pts
                split_res = poll_task(mcp, "split", sub["task_id"])
                state["jobs"]["split"] = split_res
                save_state()
                if not split_res.get("failed"):
                    urls = extract_asset_urls(split_res)
                    print("[ASSETS split]", json.dumps(urls, ensure_ascii=False)[:800], flush=True)
                    part_entries = []
                    for idx, u in enumerate(urls):
                        lower = u["url"].lower()
                        if ".zip" in lower or u["format"] == "zip":
                            zpath = ROOT / ".tmp/split-parts.zip"
                            download_file(u["url"], zpath)
                            with zipfile.ZipFile(zpath) as zf:
                                for m in zf.namelist():
                                    if m.lower().endswith(".glb") and not m.startswith("__MACOSX"):
                                        fname = Path(m).name
                                        target = PARTS_DIR / fname
                                        target.write_bytes(zf.read(m))
                                        part_entries.append({"name": Path(fname).stem, "url": f"./assets/hi3d/parts/{fname}"})
                        elif ".glb" in lower or u["format"] == "glb":
                            fname = f"part_{idx:02d}.glb"
                            sz = download_file(u["url"], PARTS_DIR / fname)
                            part_entries.append({"name": u.get("name") or f"Part {idx+1}", "url": f"./assets/hi3d/parts/{fname}", "bytes": sz})
                    state["files"]["segmented_parts"] = part_entries
                    print(f"[SAVED] segmented_parts count={len(part_entries)}", flush=True)
        save_state()

    # 3. Floating Shrine Pedestal (v3.0 flash, 7 credits)
    if state["extra_credits_spent"] + 7 <= MAX_EXTRA_CREDITS:
        print("=== STEP 3: Floating Shrine Pedestal (v3.0 flash) ===", flush=True)
        q_shrine = mcp.call("quote_generation", {
            "file_tokens": [file_tokens["shrine"]],
            "version": "v3.0",
            "model_type": "flash",
            "generation_type": "model_with_texture",
            "pbr": True,
            "license": "private",
        })
        pts = int(q_shrine.get("estimated_points") or 7)
        if q_shrine.get("can_submit") and state["extra_credits_spent"] + pts <= MAX_EXTRA_CREDITS:
            sub = submit_with_retry(mcp, "create_generation", q_shrine["quote_id"], "shrine")
            if sub.get("task_id"):
                state["extra_credits_spent"] += pts
                shrine_res = poll_task(mcp, "shrine", sub["task_id"])
                state["jobs"]["shrine"] = shrine_res
                save_state()
                if not shrine_res.get("failed"):
                    urls = extract_asset_urls(shrine_res)
                    glb = next((u for u in urls if ".glb" in u["url"].lower() or u["format"] == "glb"), urls[0] if urls else None)
                    if glb:
                        sz = download_file(glb["url"], OUT_DIR / "shrine.glb")
                        state["files"]["shrine"] = {"path": "./assets/hi3d/shrine.glb", "bytes": sz}
                        print(f"[SAVED] shrine.glb ({sz} bytes)", flush=True)
        save_state()

    # 4. Star-Map Medallion 3D GLB (v3.0 flash, 7 credits)
    if state["extra_credits_spent"] + 7 <= MAX_EXTRA_CREDITS:
        print("=== STEP 4: Star-Map Medallion GLB (v3.0 flash) ===", flush=True)
        q_med = mcp.call("quote_generation", {
            "file_tokens": [file_tokens["starmap"]],
            "version": "v3.0",
            "model_type": "flash",
            "generation_type": "model_with_texture",
            "pbr": True,
            "license": "private",
        })
        pts = int(q_med.get("estimated_points") or 7)
        if q_med.get("can_submit") and state["extra_credits_spent"] + pts <= MAX_EXTRA_CREDITS:
            sub = submit_with_retry(mcp, "create_generation", q_med["quote_id"], "medallion_glb")
            if sub.get("task_id"):
                state["extra_credits_spent"] += pts
                med_res = poll_task(mcp, "medallion_glb", sub["task_id"])
                state["jobs"]["medallion_glb"] = med_res
                save_state()
                if not med_res.get("failed"):
                    urls = extract_asset_urls(med_res)
                    glb = next((u for u in urls if ".glb" in u["url"].lower() or u["format"] == "glb"), urls[0] if urls else None)
                    if glb:
                        sz = download_file(glb["url"], OUT_DIR / "medallion.glb")
                        state["files"]["medallion_glb"] = {"path": "./assets/hi3d/medallion.glb", "bytes": sz}
                        print(f"[SAVED] medallion.glb ({sz} bytes)", flush=True)
        save_state()

    # 5. Star-Map 3D Relief EXR Depth Map (create_relief, 10 credits)
    if state["extra_credits_spent"] + 10 <= MAX_EXTRA_CREDITS:
        print("=== STEP 5: Star-Map 3D Relief EXR Depth Map ===", flush=True)
        q_rel = mcp.call("quote_relief", {
            "file_tokens": [file_tokens["starmap"]],
            "remove_background": True,
            "license": "private",
        })
        pts = int(q_rel.get("estimated_points") or 10)
        if q_rel.get("can_submit") and state["extra_credits_spent"] + pts <= MAX_EXTRA_CREDITS:
            sub = submit_with_retry(mcp, "create_relief", q_rel["quote_id"], "relief")
            if sub.get("task_id"):
                state["extra_credits_spent"] += pts
                rel_res = poll_task(mcp, "relief", sub["task_id"])
                state["jobs"]["relief"] = rel_res
                save_state()
                if not rel_res.get("failed"):
                    urls = extract_asset_urls(rel_res)
                    exr = next((u for u in urls if ".exr" in u["url"].lower() or u["format"] == "exr"), urls[0] if urls else None)
                    if exr:
                        exr_path = OUT_DIR / "starmap-relief.exr"
                        sz = download_file(exr["url"], exr_path)
                        state["files"]["relief_exr"] = {"path": "./assets/hi3d/starmap-relief.exr", "bytes": sz}
                        print(f"[SAVED] starmap-relief.exr ({sz} bytes)", flush=True)
                        # Convert EXR depth map to normalized PNG for WebGL displacement/preview
                        png_path = OUT_DIR / "starmap-relief-depth.png"
                        r = subprocess.run(
                            ["ffmpeg", "-y", "-loglevel", "error", "-i", str(exr_path), "-vf", "normalize,format=gray", str(png_path)],
                            capture_output=True, text=True
                        )
                        if r.returncode == 0 and png_path.exists():
                            state["files"]["relief_depth_png"] = {"path": "./assets/hi3d/starmap-relief-depth.png", "bytes": png_path.stat().st_size}
                            print(f"[CONVERTED] starmap-relief-depth.png ({png_path.stat().st_size} bytes)", flush=True)
        save_state()

    # Final balance check & manifest.json generation
    bal = mcp.call("get_balance", {})
    state["final_balance"] = bal
    total_spent = 7 + state["extra_credits_spent"]
    seg_parts = state["files"].get("segmented_parts") or []
    manifest = {
        "mode": "hi3d_live",
        "modelVersion": "v3.0 flash (PBR)",
        "automatonUrl": state["files"].get("automaton", {}).get("path"),
        "segmentedParts": seg_parts,
        "reliefUrl": state["files"].get("medallion_glb", {}).get("path"),
        "reliefDepthUrl": state["files"].get("relief_depth_png", {}).get("path"),
        "shrineUrl": state["files"].get("shrine", {}).get("path"),
        "toolCalls": [
            "upload_input",
            "quote_generation (v3.0 flash)",
            "create_generation (Automaton, 7 pts)",
            "create_split (Character Segmentation, 20 pts)",
            "create_generation (Floating Shrine, 7 pts)",
            "create_generation (Star-Map Medallion, 7 pts)",
            "create_relief (EXR Depth Map, 10 pts)",
        ],
        "creditsSpent": total_spent,
        "remainingPoints": bal.get("available_points"),
        "tasks": {
            k: {
                "task_id": (v.get("task") or {}).get("task_id"),
                "status": (v.get("task") or {}).get("status"),
                "model_page_url": (v.get("task") or {}).get("model_page_url") or (v.get("outputs") or {}).get("model_page_url"),
            }
            for k, v in state["jobs"].items()
        },
    }
    (OUT_DIR / "manifest.json").write_text(json.dumps(manifest, indent=2, ensure_ascii=False))
    save_state()
    print("=== PIPELINE COMPLETE ===", flush=True)
    print(json.dumps({"creditsSpent": total_spent, "remainingPoints": bal.get("available_points"), "files": state["files"]}, indent=2), flush=True)


if __name__ == "__main__":
    main()
