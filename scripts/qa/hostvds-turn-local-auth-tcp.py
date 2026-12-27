#!/usr/bin/env python3
"""One strict server-local TCP-to-TURN / UDP relay proof; no external endpoint or credential output.
Run only for an explicitly authorized server-local IPv4 and one temporary
allocation. Strict effective coturn MainPID/argv preflight rejects overrides.
"""
import hashlib,hmac,ipaddress,json,os,re,resource,secrets,socket,stat,struct,subprocess,sys,time,zlib
HOST=None; SERVER=None; MAGIC=0x2112A442
CONF='/etc/turnserver.conf'; MAX=4096
# Explicit conservative subset. Unknown directives stop before any credential use.
FLAGS={'lt-cred-mech','fingerprint','no-cli','no-tls','no-dtls','no-tcp-relay','no-multicast-peers','no-loopback-peers','syslog','simple-log','no-stdout-log','verbose','stale-nonce','no-tcp','no-udp','no-stun','no-rfc5780','no-software-attribute','log-binding','no-auth','use-auth-secret','allow-loopback-peers'}
VALUES={'user','realm','listening-port','listening-ip','relay-ip','external-ip','min-port','max-port','total-quota','user-quota','max-bps','bps-capacity','log-file','pidfile','cert','pkey','tls-listening-port','denied-peer-ip','allowed-peer-ip','stale-nonce','max-allocate-lifetime','static-auth-secret','rest-api-separator','proc-user','proc-group','cli-password','cli-ip','cli-port','response-origin-only-with-rfc5780','max-allocate-timeout','channel-lifetime','permission-lifetime'}
class Stop(Exception): pass
def need(ok,why):
 if not ok: raise Stop(why)
def effective_config():
 # Inspect only MainPID and its actual argv; never print any argv or value.
 def mainpid():
  raw=subprocess.check_output(['systemctl','show','--property=MainPID','--value','coturn.service'],timeout=3,stderr=subprocess.DEVNULL).strip()
  need(re.fullmatch(rb'[1-9][0-9]{0,9}',raw),'service-mainpid');return int(raw)
 pid=mainpid();proc=f'/proc/{pid}'
 need(os.path.basename(os.readlink(proc+'/exe'))=='turnserver','service-executable')
 with open(proc+'/cmdline','rb') as f:raw=f.read(16385)
 need(0<len(raw)<=16384 and raw.endswith(b'\0'),'service-argv-shape')
 args=raw[:-1].split(b'\0');need(args and os.path.basename(args[0])==b'turnserver','service-argv-executable')
 flags=set();config_seen=False;pidfile_seen=False;i=1
 pidfiles={b'/run/turnserver.pid',b'/var/run/turnserver.pid',b'/run/turnserver/turnserver.pid',b'/var/run/turnserver/turnserver.pid',b'/run/coturn/turnserver.pid',b'/var/run/coturn/turnserver.pid'}
 while i<len(args):
  a=args[i];i+=1
  if a==b'-c':
   need(not config_seen and i<len(args) and args[i]==CONF.encode(),'service-config-path');i+=1;config_seen=True
  elif a==b'--config='+CONF.encode():need(not config_seen,'service-config-duplicate');config_seen=True
  elif a==b'--pidfile':
   need(not pidfile_seen and i<len(args) and args[i] in pidfiles,'service-pidfile');i+=1;pidfile_seen=True
  elif a==b'--pidfile=':need(not pidfile_seen,'service-pidfile');pidfile_seen=True
  elif a.startswith(b'--pidfile='):
   need(not pidfile_seen and a.split(b'=',1)[1] in pidfiles,'service-pidfile');pidfile_seen=True
  elif a in {b'--no-stdout-log',b'--simple-log'}:need(a not in flags,'service-flag-duplicate');flags.add(a)
  else:raise Stop('service-unknown-argument')
 need(config_seen and mainpid()==pid and os.path.basename(os.readlink(proc+'/exe'))=='turnserver','service-config-or-restart')
 return (pid,hashlib.sha256(raw).digest())

def config():
 # Read actual config only inside this process; never dump keys, lines, or errors.
 settings={}
 fd=os.open(CONF,os.O_RDONLY|os.O_NOFOLLOW|os.O_CLOEXEC)
 with os.fdopen(fd,'rb') as f:
  st=os.fstat(f.fileno());need(stat.S_ISREG(st.st_mode) and st.st_uid==0 and not(st.st_mode&0o022) and st.st_size<=131072,'config-ownership')
  for line in f:
   line=line.strip()
   if not line or line.startswith(b'#'):continue
   key,sep,value=line.partition(b'=');key=key.strip().decode('ascii');value=value.strip()
   need((sep and key in VALUES and bool(value)) or (not sep and key in FLAGS),'unknown-config-directive')
   settings.setdefault(key,[]).append(value)
 for k,v in settings.items():need(len(v)==1 or k in {'allowed-peer-ip','denied-peer-ip','listening-ip','relay-ip'},'duplicate-config-directive')
 need(settings.get('lt-cred-mech')==[b''] and len(settings.get('user',[]))==1 and not any(k in settings for k in ('no-auth','use-auth-secret','static-auth-secret','no-udp','no-tcp','allow-loopback-peers')),'auth-or-listener-mode')
 need(settings.get('listening-port',[b'3478'])==[b'3478'],'listener-port')
 need(settings.get('listening-ip',[HOST.encode()])==[HOST.encode()] and settings.get('relay-ip',[HOST.encode()])==[HOST.encode()],'listener-or-relay-scope')
 need(settings.get('external-ip',[HOST.encode()]) in ([HOST.encode()],[f'{HOST}/{HOST}'.encode()]),'nat-mapping')
 realm=settings.get('realm',[]);need(len(realm)==1 and bool(re.fullmatch(rb'[A-Za-z0-9._-]{1,253}',realm[0])),'realm-shape')
 user,sep,pw=settings['user'][0].partition(b':');need(sep and re.fullmatch(rb'[A-Za-z0-9_.@-]{1,128}',user) and re.fullmatch(rb'[!-~]{1,256}',pw) and not pw.lower().startswith(b'0x') and not any(c in pw for c in (b'#',b'"',b"'",b'\\')),'unsupported-user-format')
 # Any deny matching our address means stop, even if an allow override exists.
 addr=ipaddress.IPv4Address(HOST)
 for rule in settings.get('denied-peer-ip',[])+settings.get('allowed-peer-ip',[]):
  a,sep,b=rule.decode('ascii').partition('-');lo=ipaddress.IPv4Address(a);hi=ipaddress.IPv4Address(b) if sep else lo;need(lo<=hi,'acl-shape')
  if rule in settings.get('denied-peer-ip',[]):need(not lo<=addr<=hi,'peer-acl-denied')
 lo=int(settings.get('min-port',[b'49152'])[0]);hi=int(settings.get('max-port',[b'65535'])[0]);need(1024<=lo<=hi<=65535,'relay-port-range')
 return user,pw,realm[0],lo,hi

def tlv(t,v):return struct.pack('!HH',t,len(v))+v+b'\0'*((-len(v))%4)
def header(t,l,tx):return struct.pack('!HHI',t,l,MAGIC)+tx
def packet(t,tx,attrs,key=None):
 body=b''.join(tlv(a,v) for a,v in attrs)
 if key is not None:
  body+=tlv(8,hmac.new(key,header(t,len(body)+24,tx)+body,hashlib.sha1).digest())
 return header(t,len(body),tx)+body

def parse(p,tx=None,typ=None,key=None):
 need(20<=len(p)<=MAX,'packet-size');t,l,m=struct.unpack_from('!HHI',p);need(m==MAGIC and not(t&0xc000) and l%4==0 and l==len(p)-20 and (tx is None or p[8:20]==tx) and (typ is None or t==typ),'packet-header')
 attrs={};off=20;mi=None
 while off<len(p):
  need(off+4<=len(p),'attribute-header');a,n=struct.unpack_from('!HH',p,off);end=off+4+n;pad=(end+3)&~3;need(pad<=len(p) and a not in attrs,'attribute-shape');v=p[off+4:end];attrs[a]=v
  if a==8:
   need(n==20,'integrity-length');mi=off
   if key is not None:
    adjusted=p[:2]+struct.pack('!H',off-20+24)+p[4:off];need(hmac.compare_digest(v,hmac.new(key,adjusted,hashlib.sha1).digest()),'integrity-failed')
  elif a==0x8028:need(n==4 and pad==len(p) and struct.unpack('!I',v)[0]==(zlib.crc32(p[:off])^0x5354554e),'fingerprint-failed')
  else:need(mi is None,'unsigned-trailing-attribute')
  off=pad
 if key is not None:need(mi is not None,'missing-integrity')
 return t,attrs

def xoraddr(ip,port):return b'\0\1'+struct.pack('!HI',port^(MAGIC>>16),int(ipaddress.IPv4Address(ip))^MAGIC)
def decodeaddr(a):
 need(len(a)==8 and a[:2]==b'\0\1','not-ipv4-relay');p,ip=struct.unpack('!HI',a[2:]);return str(ipaddress.IPv4Address(ip^MAGIC)),p^(MAGIC>>16)
def code(attrs):
 v=attrs.get(9,b'');need(len(v)>=4 and v[:2]==b'\0\0' and 3<=v[2]<=6 and v[3]<=99,'error-format');return v[2]*100+v[3]
def recv(sock):
 # TCP STUN framing only. A single absolute per-message deadline applies to
 # both fragmented header/body. ChannelData is never requested or accepted.
 deadline=time.monotonic()+2.5
 def take(n):
  out=bytearray()
  while len(out)<n:
   remaining=deadline-time.monotonic();need(remaining>0,'tcp-frame-timeout')
   sock.settimeout(remaining);more=sock.recv(n-len(out));need(bool(more),'tcp-frame-eof');out.extend(more)
  return bytes(out)
 try:
  head=take(20);t,l,m=struct.unpack_from('!HHI',head);need(not(t&0xc000) and m==MAGIC and l%4==0 and l<=MAX-20,'tcp-frame-header')
  return head+take(l)
 finally:sock.settimeout(2.5)
def request(sock,t,attrs,key=None):
 tx=secrets.token_bytes(12);sock.sendall(packet(t,tx,attrs,key));p=recv(sock);typ,a=parse(p,tx)
 if typ==t+0x110:
  c=code(a)
  if key is not None and 8 in a:parse(p,tx,key=key)
  raise Stop('turn-error-'+str(c))
 need(typ==t+0x100,'unexpected-response-type');parse(p,tx,key=key);return a

def run():
 pid=effective_config();user,pw,realm,lo,hi=config();addr=ipaddress.IPv4Address(HOST);need(not(addr.is_loopback or addr.is_multicast or addr.is_unspecified or addr.is_link_local),'host-address')
 # Explicit OS address ownership, not merely bind (nonlocal bind may be enabled).
 out=subprocess.check_output(['ip','-j','-4','addr','show'],timeout=3,stderr=subprocess.DEVNULL);need(sum(a.get('local')==HOST and a.get('scope')=='global' for i in json.loads(out) for a in i.get('addr_info',[]))==1,'host-not-local')
 s=socket.socket(socket.AF_INET,socket.SOCK_STREAM);peer=socket.socket(socket.AF_INET,socket.SOCK_DGRAM);s.settimeout(2.5);peer.settimeout(2.5);allocated=False;cleanup=False;key=None;auth=[];passed=False
 try:
  need(effective_config()==pid,'service-changed-before-test');s.bind((HOST,0));s.connect(SERVER);peer.bind((HOST,0));paddr=peer.getsockname();need(paddr!=SERVER,'peer-port')
  base=[(0x0019,b'\x11\0\0\0'),(0x000d,struct.pack('!I',60))]
  tx=secrets.token_bytes(12);s.sendall(packet(3,tx,base));t,a=parse(recv(s),tx);need(t==0x0113 and code(a)==401,'expected-auth-challenge');need(a.get(0x14)==realm and 0x15 in a and 1<=len(a[0x15])<=512 and not any(x in a for x in (0x1d,0x8002,0x1c,0x1e)),'challenge-unsupported')
  nonce=a[0x15];key=hashlib.md5(user+b':'+realm+b':'+pw).digest();del pw;auth=[(6,user),(0x14,realm),(0x15,nonce)]
  # If success is malformed, still try authenticated Refresh=0 on the tuple.
  allocated=True
  try:ans=request(s,3,base+auth,key)
  except Stop as e:
   if e.args[0].startswith('turn-error-'):allocated=False
   raise
  need(0x16 in ans and 0xd in ans and len(ans[0xd])==4,'allocation-shape');relay=decodeaddr(ans[0x16]);need(relay[0]==HOST and lo<=relay[1]<=hi and relay not in (paddr,SERVER,s.getsockname()),'relay-not-owned');need(0<struct.unpack('!I',ans[0xd])[0]<=600,'allocation-lifetime');print('AUTH_ALLOCATE_OK',flush=True)
  request(s,8,[(0x12,xoraddr(*paddr))]+auth,key);print('PEER_PERMISSION_OK',flush=True)
  marker=secrets.token_bytes(24);reply=secrets.token_bytes(24);s.sendall(packet(0x16,secrets.token_bytes(12),[(0x12,xoraddr(*paddr)),(0x13,marker)]));data,source=peer.recvfrom(1024);need(source==relay and hmac.compare_digest(data,marker),'peer-marker-mismatch');peer.sendto(reply,relay);t,a=parse(recv(s),typ=0x17);need(decodeaddr(a.get(0x12,b''))==paddr and hmac.compare_digest(a.get(0x13,b''),reply),'relay-echo-mismatch');passed=True;print('LOCAL_RELAY_MARKER_ROUNDTRIP_OK packets=2 bytes=48',flush=True)
 finally:
  if allocated and key is not None:
   try:
    a=request(s,4,[(0xd,struct.pack('!I',0))]+auth,key);cleanup=a.get(0xd)==b'\0'*4
   except Exception:cleanup=False
  s.close();peer.close()
  if allocated:print('REFRESH_ZERO_OK' if cleanup else 'REFRESH_ZERO_UNCONFIRMED',flush=True)
 need(passed and cleanup,'proof-or-cleanup-incomplete')
if __name__=='__main__':
 resource.setrlimit(resource.RLIMIT_CORE,(0,0))
 try:
  need(len(sys.argv)==2 and re.fullmatch(r'[0-9.]{7,15}',sys.argv[1]),'usage-exact-ipv4');HOST=str(ipaddress.IPv4Address(sys.argv[1]));need(HOST==sys.argv[1],'ipv4-canonical');SERVER=(HOST,3478);run();print('LOCAL_AUTH_TCP_UDP_RELAY_PASS')
 except Stop as e:print('LOCAL_AUTH_TCP_UDP_RELAY_STOP',e.args[0]);sys.exit(1)
 except (TimeoutError,socket.timeout):print('LOCAL_AUTH_TCP_UDP_RELAY_STOP timeout');sys.exit(2)
 except Exception:print('LOCAL_AUTH_TCP_UDP_RELAY_STOP local-or-unsupported-error');sys.exit(3)
