#!/usr/bin/env python3
"""Synthetic loopback-only VLESS TCP/TLS core QA. Never use user credentials."""
import argparse, hashlib, http.server, ipaddress, json, os, pathlib, socket, struct, signal, subprocess, tempfile, threading, time

PIN='3e061edbe5b44c1d6fcaa56858ed68bd3dec500151c2d183f7788dbc130b04a5'
UUID='11111111-2222-4333-8444-555555555555'
WRONG='11111111-2222-4333-8444-555555555556'
USER=b'fixture-user'; PASSWORD=b'fixture-password'; MARKER=b'TIMOR_SYNTHETIC_PROXIED_OK'

def need(ok,why):
    if not ok: raise RuntimeError(why)

def readn(sock,n):
    b=b''
    while len(b)<n:
        part=sock.recv(n-len(b))
        if not part: raise ConnectionError('Unexpected EOF')
        b+=part
    return b

def clean_env(root): return {'PATH':'/usr/bin:/bin','HOME':str(root),'TMPDIR':str(root)}

def checked(args,root):
    p=subprocess.run(args,cwd=root,env=clean_env(root),stdin=subprocess.DEVNULL,stdout=subprocess.PIPE,stderr=subprocess.PIPE,timeout=15,check=False)
    if p.returncode!=0:
        print('FAIL synthetic child check:',p.returncode,p.stderr.decode(errors='replace')[:2200]);raise RuntimeError('Synthetic child check refused')
    return p.stdout

def network_isolation(host_ns):
    need(os.readlink('/proc/self/ns/net')!=host_ns,'Host network namespace refused')
    links=json.loads(subprocess.check_output(['ip','-j','link','show'],timeout=3))
    need([x['ifname'] for x in links]==['lo'],'Non-loopback device exists')
    subprocess.run(['ip','link','set','lo','up'],check=True,timeout=3)
    for af in ('-4','-6'):
        routes=json.loads(subprocess.check_output(['ip',af,'-j','route','show','table','all'],timeout=3))
        for r in routes:
            need(r.get('dev')=='lo' and r.get('dst')!='default','Nonloopback/default route present')
            dst=r.get('dst','')
            network=ipaddress.ip_network(dst,strict=False)
            need(network.subnet_of(ipaddress.ip_network('127.0.0.0/8') if af=='-4' else ipaddress.ip_network('::1/128')) or (af=='-6' and dst=='ff00::/8'),'Unexpected namespace route')
    print('PASS distinct isolated namespace; only loopback, no default route')

def reserved_port():
    with socket.socket() as s:
        s.bind(('127.0.0.1',0));return s.getsockname()[1]

def cfgfile(root,name,config):
    p=root/(name+'.json')
    with p.open('x') as out:json.dump(config,out,separators=(',',':'))
    p.chmod(0o600);return p

def start(binary,config,root):
    checked([str(binary),'check','--config',str(config)],root)
    return subprocess.Popen([str(binary),'run','--config',str(config)],cwd=root,env=clean_env(root),stdin=subprocess.DEVNULL,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,close_fds=True)

def ready(proc,port):
    deadline=time.monotonic()+10
    while time.monotonic()<deadline:
        need(proc.poll() is None,'Core exited before listener readiness')
        try:
            with socket.create_connection(('127.0.0.1',port),timeout=.25):return
        except OSError:time.sleep(.1)
    raise RuntimeError('Listener readiness timeout')

def stop(proc):
    if proc.poll() is None:proc.terminate()
    try:proc.wait(timeout=4)
    except subprocess.TimeoutExpired:proc.kill();proc.wait(timeout=3)
    need(proc.poll() is not None,'Owned child not exited')

def socks_request(port,origin,password=PASSWORD):
    with socket.create_connection(('127.0.0.1',port),timeout=4) as s:
        s.settimeout(4);s.sendall(b'\x05\x01\x02');need(readn(s,2)==b'\x05\x02','SOCKS auth method refused');s.sendall(b'\x01'+bytes([len(USER)])+USER+bytes([len(password)])+password)
        if readn(s,2)!=b'\x01\x00':raise ConnectionError('SOCKS authentication refused')
        s.sendall(b'\x05\x01\x00\x01'+socket.inet_aton('127.0.0.1')+struct.pack('!H',origin));head=readn(s,4)
        if head[:3]!=b'\x05\x00\x00':raise ConnectionError('SOCKS connect refused')
        n={1:4,4:16}.get(head[3]);n=readn(s,1)[0] if head[3]==3 else n;need(n is not None,'Unknown SOCKS reply');readn(s,n+2)
        s.sendall(b'GET /fixture HTTP/1.1\r\nHost: local.fixture\r\nConnection: close\r\n\r\n');data=b''
        while len(data)<4096:
            part=s.recv(4096-len(data))
            if not part:break
            data+=part
        return data

def refuse(sockport,origin,password=PASSWORD):
    try:data=socks_request(sockport,origin,password)
    except (OSError,ConnectionError):return
    need(MARKER not in data,'Unexpected successful origin response')

def no_listener(port):
    try:
        with socket.create_connection(('127.0.0.1',port),timeout=.3):raise RuntimeError('Owned listener survived teardown')
    except ConnectionRefusedError:return

def main():
    p=argparse.ArgumentParser();p.add_argument('--host-ns',required=True);p.add_argument('--binary',type=pathlib.Path,required=True);args=p.parse_args()
    need(os.getuid()!=0,'Root fixture refused');network_isolation(args.host_ns)
    b=args.binary;need(b.is_absolute() and b.is_file() and not b.is_symlink() and b.stat().st_size<128*1024*1024,'Bad executable path');need(hashlib.sha256(b.read_bytes()).hexdigest()==PIN,'Incorrect executable pin')
    seen=[]
    class Origin(http.server.BaseHTTPRequestHandler):
        def log_message(self,*a):pass
        def do_GET(self):
            seen.append((self.client_address[0],self.path));self.send_response(200);self.send_header('Content-Length',str(len(MARKER)));self.end_headers();self.wfile.write(MARKER)
    with tempfile.TemporaryDirectory(prefix='timor-core-runtime-') as d:
        root=pathlib.Path(d);os.umask(0o077)
        ca=root/'ca.pem';cak=root/'ca.key';cert=root/'server.pem';key=root/'server.key';csr=root/'server.csr';ext=root/'ext.cnf';ext.write_text('subjectAltName=DNS:synthetic.example.com\nextendedKeyUsage=serverAuth\n')
        checked(['openssl','req','-x509','-newkey','rsa:2048','-nodes','-days','1','-subj','/CN=Synthetic QA CA','-addext','basicConstraints=critical,CA:TRUE','-keyout',str(cak),'-out',str(ca)],root)
        checked(['openssl','req','-new','-newkey','rsa:2048','-nodes','-subj','/CN=synthetic.example.com','-keyout',str(key),'-out',str(csr)],root)
        checked(['openssl','x509','-req','-in',str(csr),'-CA',str(ca),'-CAkey',str(cak),'-CAcreateserial','-days','1','-extfile',str(ext),'-out',str(cert)],root)
        origin=http.server.ThreadingHTTPServer(('127.0.0.1',0),Origin);thread=threading.Thread(target=origin.serve_forever,daemon=True);thread.start();origin_port=origin.server_address[1]
        server_port=reserved_port();client_port=reserved_port();need(len({origin_port,server_port,client_port})==3,'Port collision')
        server_cfg={'log':{'disabled':True},'inbounds':[{'type':'vless','tag':'vless-in','listen':'127.0.0.1','listen_port':server_port,'users':[{'uuid':UUID}],'tls':{'enabled':True,'certificate_path':str(cert),'key_path':str(key)}}], 'outbounds':[{'type':'direct','tag':'origin-egress','inet4_bind_address':'127.0.0.2'}],'route':{'final':'origin-egress'}}
        def client_cfg(uuid,sni='synthetic.example.com'):
            return {'log':{'disabled':True},'inbounds':[{'type':'mixed','tag':'socks-in','listen':'127.0.0.1','listen_port':client_port,'users':[{'username':USER.decode(),'password':PASSWORD.decode()}],'set_system_proxy':False}],'outbounds':[{'type':'vless','tag':'only-upstream','server':'127.0.0.1','server_port':server_port,'uuid':uuid,'tls':{'enabled':True,'server_name':sni,'insecure':False,'certificate_path':str(ca)}}],'route':{'final':'only-upstream'}}
        server=client=None
        try:
            server=start(b,cfgfile(root,'server',server_cfg),root);ready(server,server_port)
            client=start(b,cfgfile(root,'good',client_cfg(UUID)),root);ready(client,client_port)
            response=socks_request(client_port,origin_port);need(MARKER in response and response.startswith(b'HTTP/1.0 200'),'Origin response missing');need(seen==[('127.0.0.2','/fixture')],'Proxy provenance not proven');print('PASS SOCKS authentication + VLESS/TLS + HTTP origin sees server source 127.0.0.2')
            refuse(client_port,origin_port,b'wrong-password');need(len(seen)==1,'Wrong SOCKS password reached origin');print('PASS wrong local SOCKS credentials denied')
            stop(client);client=None;no_listener(client_port)
            for label,uuid,sni in [('wrong-uuid',WRONG,'synthetic.example.com'),('wrong-sni',UUID,'wrong.example.com')]:
                client=start(b,cfgfile(root,label,client_cfg(uuid,sni)),root);ready(client,client_port);refuse(client_port,origin_port);need(len(seen)==1,'Bad profile reached origin/direct fallback');stop(client);client=None;no_listener(client_port);print('PASS '+label+' denied with no origin request/direct fallback')
            stop(server);server=None;no_listener(server_port)
            client=start(b,cfgfile(root,'server-stopped',client_cfg(UUID)),root);ready(client,client_port);refuse(client_port,origin_port);need(len(seen)==1,'Stopped server caused direct fallback');print('PASS stopped upstream no direct fallback')
        finally:
            if client is not None:stop(client)
            if server is not None:stop(server)
            origin.shutdown();origin.server_close();thread.join(timeout=3);need(not thread.is_alive(),'Origin thread survived');no_listener(client_port);no_listener(server_port);no_listener(origin_port)
        print('PASS all owned child exits and loopback listeners closed; no production provider or live account')
def interrupted(signum,frame):
    raise SystemExit(128+signum)
if __name__=='__main__':
    signal.signal(signal.SIGTERM,interrupted)
    main()
