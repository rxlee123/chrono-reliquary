#!/usr/bin/env python3
"""Streamable HTTP JSON-RPC client for the Hi3D MCP endpoint."""
import argparse
import json
import os
import subprocess
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

ENDPOINT = 'https://agent.hi3d.ai/mcp'
TOKEN = Path(__file__).resolve().parents[1] / '.secrets' / 'hi3d-mcp-token.json'
OUT = Path(__file__).resolve().parents[1] / 'app/public/assets/hi3d'


class Client:
    def __init__(self):
        self.sid = None
        self.i = 0
        self.token_data = json.loads(TOKEN.read_text())
        if self.token_data.get('obtained_at', 0) + self.token_data.get('expires_in', 0) - 60 < time.time():
            subprocess.run([sys.executable, str(Path(__file__).with_name('hi3d_oauth_exchange.py')), '--refresh'], check=True)
            self.token_data = json.loads(TOKEN.read_text())
        self.auth = self.token_data.get('access_token', '')

    def request(self, method, params=None, notification=False):
        payload = {'jsonrpc': '2.0', 'method': method}
        if not notification:
            self.i += 1
            payload['id'] = self.i
        if params is not None:
            payload['params'] = params
        headers = {'Authorization': 'Bearer ' + self.auth, 'Content-Type': 'application/json', 'Accept': 'application/json, text/event-stream'}
        if self.sid:
            headers['Mcp-Session-Id'] = self.sid
        req = urllib.request.Request(ENDPOINT, json.dumps(payload).encode(), headers)
        try:
            with urllib.request.urlopen(req, timeout=90) as response:
                self.sid = response.headers.get('Mcp-Session-Id', self.sid)
                content_type = response.headers.get('Content-Type', '')
                body = response.read().decode()
        except urllib.error.HTTPError as error:
            detail = error.read().decode(errors='replace')
            print(f'Hi3D HTTP {error.code}: {detail}', file=sys.stderr)
            raise
        if notification or not body:
            return {}
        if 'text/event-stream' in content_type:
            candidates = []
            for line in body.splitlines():
                if line.startswith('data:'):
                    try:
                        candidates.append(json.loads(line[5:].strip()))
                    except json.JSONDecodeError:
                        continue
            matching = next((item for item in candidates if item.get('id') == payload.get('id')), None)
            return matching or (candidates[-1] if candidates else {})
        return json.loads(body)

    def init(self):
        self.request('initialize', {'protocolVersion': '2024-11-05', 'capabilities': {}, 'clientInfo': {'name': 'chrono-reliquary', 'version': '1.0'}})
        self.request('notifications/initialized', notification=True)


def main():
    parser = argparse.ArgumentParser()
    sub = parser.add_subparsers(dest='cmd', required=True)
    sub.add_parser('tools')
    call = sub.add_parser('call')
    call.add_argument('tool_name')
    call.add_argument('--args-json')
    call.add_argument('--args-file')
    call.add_argument('--max-credits', type=float, default=200)
    download = sub.add_parser('download')
    download.add_argument('url')
    download.add_argument('out_path')
    args = parser.parse_args()
    if args.cmd == 'download':
        output = Path(args.out_path)
        output = output if output.is_absolute() else OUT / output
        output.parent.mkdir(parents=True, exist_ok=True)
        with urllib.request.urlopen(args.url, timeout=120) as response:
            output.write_bytes(response.read())
        print(json.dumps({'status': 'downloaded', 'path': str(output), 'bytes': output.stat().st_size}))
        return
    client = Client()
    client.init()
    if args.cmd == 'tools':
        result = client.request('tools/list')
        tools = result.get('result', {}).get('tools', [])
        print(json.dumps([{'name': tool.get('name'), 'description': tool.get('description'), 'inputSchema': tool.get('inputSchema')} for tool in tools], indent=2))
        return
    arguments = json.loads(Path(args.args_file).read_text()) if args.args_file else json.loads(args.args_json or '{}')
    if args.max_credits < 0:
        parser.error('--max-credits must be nonnegative')
    print(json.dumps(client.request('tools/call', {'name': args.tool_name, 'arguments': arguments}), indent=2))


if __name__ == '__main__':
    main()
