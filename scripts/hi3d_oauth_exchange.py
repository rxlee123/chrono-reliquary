#!/usr/bin/env python3
"""Exchange Hi3D OAuth authorization codes without exposing credentials."""
import argparse, json, os, time, urllib.parse, urllib.request
from pathlib import Path
PENDING=Path(__file__).resolve().parents[1] / '.secrets' / 'hi3d-oauth-pending.json'
TOKEN=Path(__file__).resolve().parents[1] / '.secrets' / 'hi3d-mcp-token.json'
def post(url, data):
    req=urllib.request.Request(url, urllib.parse.urlencode(data).encode(), {'Content-Type':'application/x-www-form-urlencoded'})
    with urllib.request.urlopen(req, timeout=30) as r: return json.load(r)
def main():
    p=argparse.ArgumentParser(); p.add_argument('--input'); p.add_argument('--input-file'); p.add_argument('--refresh',action='store_true'); a=p.parse_args()
    cfg=json.loads(PENDING.read_text()); old=json.loads(TOKEN.read_text()) if TOKEN.exists() else {}
    if a.refresh:
        if not old.get('refresh_token'): p.error('No refresh token available')
        data={'grant_type':'refresh_token','refresh_token':old['refresh_token'],'client_id':cfg['client_id']}
    else:
        raw=Path(a.input_file).read_text().strip() if a.input_file else (a.input or '')
        parsed=urllib.parse.urlparse(raw); q=urllib.parse.parse_qs(parsed.query)
        code=q.get('code',[''])[0] if parsed.scheme else raw
        if parsed.scheme and q.get('state',[''])[0] != cfg['state']: p.error('OAuth state mismatch')
        if not code: p.error('Provide --input or --input-file')
        data={'grant_type':'authorization_code','code':code,'code_verifier':cfg['code_verifier'],'client_id':cfg['client_id'],'redirect_uri':cfg['redirect_uri'],'resource':'https://agent.hi3d.ai/mcp'}
    result=post(cfg['token_endpoint'],data); result['obtained_at']=int(time.time()); TOKEN.parent.mkdir(mode=0o700,parents=True,exist_ok=True); TOKEN.write_text(json.dumps(result,indent=2)); os.chmod(TOKEN,0o600)
    print(json.dumps({'status':'ok','token_type':result.get('token_type'),'expires_in':result.get('expires_in'),'scope':result.get('scope')}))
if __name__=='__main__': main()
