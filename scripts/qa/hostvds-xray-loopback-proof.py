import os,sys,socket,struct,time,uuid,json,tempfile,subprocess,http.server,threading,pathlib
def need(x,msg):
    if not x: raise RuntimeError(msg)
xray=os.path.abspath(sys.argv[1])
need(os.geteuid()!=0,'root refused')
need(os.readlink('/proc/self/ns/net')!=sys.argv[2],'host namespace refused')
need([n for _,n in socket.if_nameindex()]==['lo'],'nonloopback interface refused')
need(not any(l.split()[1]=='00000000' for l in open('/proc/net/route').readlines()[1:] if l.split()),'default route refused')
print('PASS isolated loopback namespace',flush=True)
hits=[]
mark=uuid.uuid4().hex.encode()
class Origin(http.server.BaseHTTPRequestHandler):
    def log_message(self,*a): pass
    def do_GET(self):
        hits.append((self.client_address[0],self.path))
        self.send_response(200);self.send_header('Content-Length',str(len(mark)));self.end_headers();self.wfile.write(mark)
origin=http.server.HTTPServer(('127.0.0.1',0),Origin)
threading.Thread(target=origin.serve_forever,daemon=True).start()
op=origin.server_port
def port():
    with socket.socket() as s:
        s.bind(('127.0.0.1',0));return s.getsockname()[1]
sp=port();uid=str(uuid.uuid4());wrong=str(uuid.uuid4())
stream={'network':'xhttp','security':'none','xhttpSettings':{'path':'/fixture/','mode':'packet-up'}}
log={'loglevel':'none'}
server={'log':log,'inbounds':[{'listen':'127.0.0.1','port':sp,'protocol':'vless','settings':{'users':[{'id':uid}],'decryption':'none'},'streamSettings':stream}],'outbounds':[{'protocol':'blackhole','tag':'deny'},{'protocol':'freedom','tag':'origin','sendThrough':'127.0.0.2'}],'routing':{'rules':[{'type':'field','ip':['127.0.0.1'],'port':str(op),'outboundTag':'origin'}]}}
def client(p,u):
    return {'log':log,'inbounds':[{'listen':'127.0.0.1','port':p,'protocol':'socks','settings':{'auth':'noauth','udp':False}}],'outbounds':[{'protocol':'vless','settings':{'address':'127.0.0.1','port':sp,'id':u,'encryption':'none'},'streamSettings':stream}]}
def take(s,n):
    b=b''
    while len(b)<n:
        v=s.recv(n-len(b))
        if not v: raise EOFError()
        b+=v
    return b
def query(p):
    with socket.create_connection(('127.0.0.1',p),timeout=4) as s:
        s.sendall(b'\x05\x01\x00');need(take(s,2)==b'\x05\x00','SOCKS negotiation')
        s.sendall(b'\x05\x01\x00\x01'+socket.inet_aton('127.0.0.1')+struct.pack('!H',op))
        h=take(s,4)
        if h[:3]!=b'\x05\x00\x00':raise EOFError()
        n={1:4,4:16}.get(h[3]);n=take(s,1)[0] if h[3]==3 else n;need(n is not None,'SOCKS reply')
        take(s,n+2);s.sendall(b'GET /fixture HTTP/1.0\r\nHost: local\r\n\r\n')
        b=b''
        while mark not in b and len(b)<4096:
            v=s.recv(4096-len(b))
            if not v:break
            b+=v
        return b
def stop(p):
    if p.poll() is None:p.terminate()
    try:p.wait(timeout=3)
    except subprocess.TimeoutExpired:p.kill();p.wait(timeout=3)
def ready(p,prt):
    for _ in range(60):
        need(p.poll() is None,'core exited')
        try:
            with socket.create_connection(('127.0.0.1',prt),timeout=.2):return
        except OSError:time.sleep(.1)
    raise RuntimeError('listener timeout')
with tempfile.TemporaryDirectory(prefix='xray-proof-') as d:
    env={'PATH':'/usr/bin:/bin','HOME':d,'TMPDIR':d}
    def start(name,cfg):
        f=pathlib.Path(d)/(name+'.json');f.write_text(json.dumps(cfg));f.chmod(0o600)
        subprocess.run([xray,'run','-test','-config',str(f)],check=True,timeout=10,cwd=d,env=env,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
        return subprocess.Popen([xray,'run','-config',str(f)],cwd=d,env=env,stdin=subprocess.DEVNULL,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    srv=start('server',server)
    try:
        ready(srv,sp)
        for label,u in [('good',uid),('wrong',wrong)]:
            cp=port();p=start(label,client(cp,u))
            try:
                ready(p,cp)
                try:r=query(cp)
                except (OSError,EOFError):
                    if label=='good':raise
                    r=b''
                if label=='good':
                    need(mark in r and r.startswith(b'HTTP/1.0 200') and hits==[('127.0.0.2','/fixture')],'positive/provenance failed')
                else:
                    need(mark not in r and len(hits)==1 and p.poll() is None and srv.poll() is None,'wrong UUID/origin denial failed')
                print('PASS '+label+' UUID',flush=True)
            finally:stop(p)
    finally:stop(srv);origin.shutdown();origin.server_close()
print('XRAY_XHTTP_LOOPBACK_PASS no TLS/REALITY, no public VPN',flush=True)
