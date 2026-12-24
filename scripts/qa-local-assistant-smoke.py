"""Local synthetic Chromium inference fixture, never a production browser or user model."""
import argparse, hashlib, json, re, subprocess, tempfile, threading, time, urllib.request
from pathlib import Path
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from urllib.parse import urlsplit
from websockets.sync.client import connect
parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument('--chromium',required=True,help='Path to a test Chromium executable, not an existing user browser session')
parser.add_argument('--model',type=Path,required=True,help='Trusted tiny public GGUF fixture selected for test')
parser.add_argument('--renderer',type=Path,default=Path('dist/renderer'))
parser.add_argument('--container-no-sandbox',action='store_true',help='Only for an isolated CI/container test that cannot run Chromium sandbox')
args=parser.parse_args()
root=args.renderer.resolve();model=args.model.resolve()
assert model.is_file() and model.stat().st_size==1185376 and hashlib.sha256(model.read_bytes()).hexdigest()=='270cba1bd5109f42d03350f60406024560464db173c0e387d91f0426d3bd256d', 'Use only the pinned tiny public vendor test fixture'
requests=[]
headers={'Content-Security-Policy':"default-src 'none'; script-src 'self' 'wasm-unsafe-eval' blob:; worker-src 'self' blob:; connect-src 'self' blob:; img-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'",'Cross-Origin-Opener-Policy':'same-origin','Cross-Origin-Embedder-Policy':'require-corp','Cross-Origin-Resource-Policy':'same-origin','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}
class Handler(BaseHTTPRequestHandler):
 def do_GET(self):
  p=urlsplit(self.path); url=p.path; requests.append(url)
  if p.query or p.fragment: self.send_error(404); return
  if url=='/model': f=model;mime='application/octet-stream'
  elif url=='/assistant-inference.html':f=root/'assistant-inference.html';mime='text/html; charset=utf-8'
  elif re.fullmatch(r'/assets/(?:assistant|assistantCrash|modulepreload-polyfill|wllama)-[A-Za-z0-9_-]+\.(?:js|wasm)',url):
   f=root/url[1:];mime='application/wasm' if f.suffix=='.wasm' else 'text/javascript'
  else:self.send_error(404);return
  if not f.is_file():self.send_error(404);return
  self.send_response(200)
  for k,v in headers.items():self.send_header(k,v)
  self.send_header('Content-Type',mime);self.send_header('Content-Length',str(f.stat().st_size));self.end_headers();self.wfile.write(f.read_bytes())
 def log_message(self,*a): pass
srv=ThreadingHTTPServer(('127.0.0.1',0),Handler);threading.Thread(target=srv.serve_forever,daemon=True).start()
with tempfile.TemporaryDirectory(prefix='timor-inference-chromium-') as profile:
 url=f'http://127.0.0.1:{srv.server_port}/assistant-inference.html'
 flags=['--no-sandbox'] if args.container_no_sandbox else []
 p=subprocess.Popen([args.chromium,'--headless',*flags,'--disable-dev-shm-usage','--disable-gpu','--no-first-run','--disable-background-networking','--disable-component-update','--no-default-browser-check','--remote-debugging-port=0','--remote-allow-origins=*','--user-data-dir='+profile,url],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
 try:
  pf=Path(profile,'DevToolsActivePort'); start=time.monotonic()
  while not pf.exists():
   assert p.poll() is None and time.monotonic()-start<20, 'Chromium did not launch';time.sleep(.1)
  port=int(pf.read_text().splitlines()[0]);page=None
  while page is None:
   assert time.monotonic()-start<30,'test page unavailable'; tabs=json.load(urllib.request.urlopen(f'http://127.0.0.1:{port}/json/list',timeout=5));page=next((x for x in tabs if x.get('url')==url),None)
   if page is None:time.sleep(.15)
  with connect(page['webSocketDebuggerUrl']) as ws:
   n=0
   def evaluate(js,awaited=False):
    global n;n+=1;ws.send(json.dumps({'id':n,'method':'Runtime.evaluate','params':{'expression':js,'awaitPromise':awaited,'returnByValue':True}}))
    while True:
     x=json.loads(ws.recv(timeout=65))
     if x.get('id')!=n:continue
     r=x.get('result',{});assert 'exceptionDetails' not in r,r.get('exceptionDetails');return r.get('result',{}).get('value')
   while not evaluate("typeof window.runLocalAssistant === 'function'"):
    assert time.monotonic()-start<30,'inference JS not loaded';time.sleep(.2)
   assert evaluate('crossOriginIsolated') is True
   assert requests.count('/model')==0,'model fetched before explicit request'
   output=evaluate("window.runLocalAssistant('Choose safe memory for Minecraft: 4096 MB now, total 16GB, free 8GB. Reply JSON only.')",True)
   assert isinstance(output,str) and 1<=len(output)<=8000,repr(output)
   value=json.loads(output);assert value.get('version')==1 and isinstance(value.get('actions'),list) and len(value['actions'])<=1
   for action in value['actions']:
    assert action.get('kind')=='ram' and type(action.get('mb')) is int and 1024<=action['mb']<=65536
   print('Bundled WASM generated grammar-constrained JSON:',repr(output))
   print('Model requested exactly once after explicit request:',requests.count('/model'))
   assert requests.count('/model')==1
   markers=['heap-memory','native-memory','java-version','java-option','missing-class','mod-loader','graphics','archive','disk-space','file-access','network','null-reference','illegal-state','wrong-argument','exception','failure']
   prompt=json.dumps({'instruction':'Choose one known marker, output version/cause/evidence JSON only, do not suggest actions.','operation':'import','exitCode':None,'markers':['archive']})
   output=evaluate('window.runLocalAssistant('+json.dumps(prompt)+',"diagnosis")',True)
   value=json.loads(output);assert set(value)=={'version','cause','evidence'} and value['version']==1 and value['cause'] in markers and isinstance(value['evidence'],list) and 1<=len(value['evidence'])<=4 and all(v in markers for v in value['evidence'])
   # Host validates model output against the actual supplied markers, otherwise baseline fallback.
   print('Bundled WASM generated grammar-constrained diagnosis (not a repair):',repr(output))
   assert requests.count('/model')==2
   assert any(re.fullmatch(r'/assets/wllama-[A-Za-z0-9_-]+\.wasm',p) for p in requests)
   print('Cross-origin isolated restrictive CSP fixture passed')
 finally:
  print('Local fixture requests:',requests,flush=True);p.terminate()
  try:p.wait(timeout=5)
  except subprocess.TimeoutExpired:p.kill();p.wait()
srv.shutdown()
