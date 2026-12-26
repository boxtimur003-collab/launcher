"""One deliberate lab fetch of the requested official Q3 model only."""
from pathlib import Path
import urllib.request, urllib.error, urllib.parse, hashlib, os, sys, time
SIZE=432041824
DIGEST='590d2479d401db206fe12a4562294d2de6211e06338a6e34fbad64b32f1469d0'
FILE='qwen2.5-0.5b-instruct-q3_k_m.gguf'
URL='https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF/resolve/9217f5db79a29953eb74d5343926648285ec7e67/'+FILE
ALLOWED={'us.aws.cdn.hf.co','eu.aws.cdn.hf.co','cas-bridge.xethub.hf.co','cdn-lfs.huggingface.co','cdn-lfs-us-1.hf.co'}
class BlockRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self,*args,**kwargs): return None
def run():
    base=Path(sys.argv[1]).resolve(); base.mkdir(mode=0o700,parents=False,exist_ok=False)
    destination=base/FILE; partial=base/(FILE+'.part')
    if destination.exists() or partial.exists(): raise RuntimeError('No overwriting existing file')
    opener=urllib.request.build_opener(BlockRedirect)
    url=URL
    response=None
    for hop in range(3):
        try:
            response=opener.open(urllib.request.Request(url,headers={'Accept-Encoding':'identity','User-Agent':'Timor-Local-Qwen-Disposable-QA/1','Accept':'application/octet-stream'},method='GET'),timeout=35)
            break
        except urllib.error.HTTPError as err:
            status=err.code
            if status not in (301,302,303,307,308): print('HTTP denied/failed',status,flush=True);return 2
            location=err.headers.get('Location')
            err.close()
            if not location: raise RuntimeError('Missing redirect')
            candidate=urllib.parse.urljoin(url,location)
            p=urllib.parse.urlparse(candidate)
            if p.scheme!='https' or p.hostname not in ALLOWED or p.port or p.username or p.password or p.fragment: raise RuntimeError('Redirect denied')
            print('Official delivery host:',p.hostname,flush=True)
            url=candidate
        except urllib.error.URLError as err:
            print('Transport failed:',type(err.reason).__name__,flush=True);return 3
    if response is None: raise RuntimeError('No response')
    count=0; deadline=time.monotonic()+1200; last=0
    digest=hashlib.sha256()
    try:
        with response:
            if response.status!=200 or response.headers.get('Content-Length')!=str(SIZE) or response.headers.get('Content-Encoding','identity').lower()!='identity':
                print('Response rejected: unexpected status/length/encoding',response.status,response.headers.get('Content-Length'),flush=True); return 4
            chunk=response.read(1024*1024)
            if chunk[:4]!=b'GGUF': raise RuntimeError('Wrong file format')
            with partial.open('xb') as f:
                while chunk:
                    if time.monotonic()>deadline or count+len(chunk)>SIZE: raise RuntimeError('Exceeded bounded download')
                    f.write(chunk);digest.update(chunk);count+=len(chunk)
                    if count-last>=32*1024*1024:
                        print('downloaded',count,'of',SIZE,flush=True);last=count
                    chunk=response.read(1024*1024)
                f.flush();os.fsync(f.fileno())
            if count!=SIZE or digest.hexdigest()!=DIGEST: raise RuntimeError('Wrong size or SHA256')
            if destination.exists(): raise RuntimeError('Unexpected destination')
            partial.rename(destination)
            print('VERIFIED',count,digest.hexdigest(),flush=True)
    finally:
        if partial.exists(): partial.unlink()
    return 0
try: raise SystemExit(run())
except Exception as error:
    print('LAB_FETCH_FAILURE',type(error).__name__,str(error) if isinstance(error,RuntimeError) else '',flush=True)
    raise SystemExit(1)
