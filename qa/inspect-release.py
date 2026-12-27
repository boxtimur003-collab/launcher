"""Static package structure QA only. Never starts the EXE, installer or extracted payload."""
from pathlib import Path
from html.parser import HTMLParser
from urllib.request import build_opener, HTTPRedirectHandler, Request
from urllib.parse import urlparse
import hashlib, json, os, re, struct, subprocess, sys, tempfile
ARTIFACTS = {
    'portable': ('TimorLauncher-1.17.111-portable.exe',166792474,'f73f8b278efbd02c75786b2ed7fe1569617c5c785a84c212a8de0f605debc91c'),
    'setup': ('TimorLauncher-Setup-1.17.111.exe',389195155,'7931510e603925ed9e5db691186d7f508e5ebe1ac10dddc03aeae06a3c431bc6'),
}
HOSTS={'github.com','release-assets.githubusercontent.com','objects.githubusercontent.com'}
class SafeRedirect(HTTPRedirectHandler):
    def redirect_request(self,req,fp,code,msg,headers,newurl):
        p=urlparse(newurl)
        if p.scheme!='https' or p.hostname not in HOSTS or p.username or p.password or p.port not in (None,443):
            raise RuntimeError('unexpected artifact redirect')
        return super().redirect_request(req,fp,code,msg,headers,newurl)
def ensure(v,msg):
    if not v:raise RuntimeError(msg)
def checked_download(kind,root):
    name,size,sha=ARTIFACTS[kind];target=root/name
    url='https://github.com/boxtimur003-collab/launcher/releases/download/v1.17.111/'+name
    digest=hashlib.sha256();n=0
    with build_opener(SafeRedirect()).open(Request(url,headers={'User-Agent':'Timor static package QA'}),timeout=90) as r:
        ensure(r.status==200 and urlparse(r.geturl()).hostname in HOSTS,'artifact response')
        length=r.headers.get('Content-Length')
        ensure(length is None or int(length)==size,'artifact length mismatch')
        with target.open('xb') as f:
            while True:
                chunk=r.read(1024*1024)
                if not chunk:break
                n+=len(chunk);ensure(n<=size,'artifact exceeds pin');f.write(chunk);digest.update(chunk)
    ensure(n==size and digest.hexdigest()==sha,'published artifact digest mismatch')
    print(json.dumps({'artifact':kind,'size':n,'sha256':sha,'verified':True}),flush=True)
    return target
def pe_header(path):
    with path.open('rb') as f:
        h=f.read(64);ensure(len(h)==64 and h[:2]==b'MZ','PE header missing')
        off=struct.unpack_from('<I',h,60)[0];ensure(64<=off<=min(path.stat().st_size-26,32*1024*1024),'PE header offset')
        f.seek(off);h=f.read(26);ensure(h[:4]==b'PE\0\0','PE signature missing')
        machine=struct.unpack_from('<H',h,4)[0];magic=struct.unpack_from('<H',h,24)[0]
        ensure((machine,magic) in ((0x14c,0x10b),(0x8664,0x20b)),'unexpected PE machine')
        return machine
def archive_members(seven,path):
    r=subprocess.run([str(seven),'l','-slt','-ba','-sccUTF-8','--',str(path)],capture_output=True,timeout=240)
    ensure(r.returncode==0 and len(r.stdout)<=16*1024*1024,'archive listing failed')
    entries=[]
    for block in re.split(r'\r?\n\r?\n',r.stdout.decode('utf-8','strict')):
        values={}
        for line in block.splitlines():
            if ' = ' in line:
                key,value=line.split(' = ',1);values[key]=value
        if 'Path' in values and 'Size' in values:
            try:size=int(values['Size'])
            except ValueError:continue
            entries.append((values['Path'],size,values.get('Folder','-')))
    ensure(entries,'archive has no members')
    return entries
def member(entries,expected):
    def norm(s):return s.replace('\\','/').lstrip('./')
    matches=[(p,n) for p,n,folder in entries if folder!='+' and norm(p) in expected]
    ensure(len(matches)==1,'required archive member absent/ambiguous')
    p,n=matches[0]
    ensure(not p.startswith(('/', '\\')) and ':' not in p and '..' not in p.replace('\\','/').split('/'),'unsafe member name')
    return p,n
def extract_member(seven,archive,entry,target,max_size):
    name,size=entry;ensure(0<size<=max_size,'member size outside bound')
    # stdout only, fixed fresh local target; no archive-provided path is created.
    with target.open('xb') as out:
        r=subprocess.run([str(seven),'x','-so','-spd','-y','--',str(archive),name],stdout=out,stderr=subprocess.PIPE,timeout=300)
    ensure(r.returncode==0 and target.stat().st_size==size,'member extraction failed')
    return target
def asar_header(path):
    with path.open('rb') as f:
        prefix=f.read(8);ensure(len(prefix)==8 and struct.unpack_from('<I',prefix)[0]==4,'ASAR size pickle')
        size=struct.unpack_from('<I',prefix,4)[0];ensure(8<=size<=32*1024*1024 and size+8<path.stat().st_size,'ASAR header bounds')
        buf=f.read(size);ensure(len(buf)==size,'ASAR short header')
        pay,n=struct.unpack_from('<II',buf);ensure(pay+4==size and n<=size-8,'ASAR header pickle bounds')
        data=json.loads(buf[8:8+n].decode('utf-8'))
    ensure(isinstance(data.get('files'),dict),'ASAR files missing')
    return data['files'],8+size
def asar_file(path,header,data_start,name,cap=32*1024*1024):
    files=header
    for part in name.split('/'):
        ensure(part not in ('','.','..') and isinstance(files,dict),'ASAR path invalid')
        entry=files.get(part);ensure(isinstance(entry,dict) and 'link' not in entry,'ASAR critical file missing/link')
        files=entry.get('files')
    ensure(not entry.get('unpacked') and 'files' not in entry,'ASAR critical file not embedded')
    size=entry.get('size');off=entry.get('offset')
    ensure(type(size) is int and 0<size<=cap and isinstance(off,str) and off.isdigit(),'ASAR critical entry metadata')
    pos=data_start+int(off);ensure(pos>=data_start and pos+size<=path.stat().st_size,'ASAR critical file bounds')
    with path.open('rb') as f:f.seek(pos);b=f.read(size)
    ensure(len(b)==size,'ASAR critical short read')
    return b
class Assets(HTMLParser):
    def __init__(self):super().__init__();self.refs=[]
    def handle_starttag(self,tag,attrs):
        a=dict(attrs)
        if tag=='script' and a.get('src'):self.refs.append(a['src'])
        if tag=='link' and a.get('rel') in ('stylesheet','modulepreload') and a.get('href'):self.refs.append(a['href'])
def inspect():
    ensure(len(sys.argv)==2 and sys.argv[1] in ARTIFACTS,'fixed kind only')
    ensure(os.environ.get('GITHUB_ACTIONS')=='true' and os.environ.get('RUNNER_ENVIRONMENT')=='github-hosted','hosted disposable runner only')
    base=Path(os.environ['RUNNER_TEMP']);ensure(base.is_dir() and not base.is_symlink() and base.resolve()==base,'runner temp not canonical')
    root=Path(tempfile.mkdtemp(prefix='timor-static-111-',dir=base));seven=Path(r'C:\Program Files\7-Zip\7z.exe');ensure(seven.is_file() and not seven.is_symlink(),'preinstalled 7-Zip unavailable')
    artifact=checked_download(sys.argv[1],root);outer_machine=pe_header(artifact)
    entries=archive_members(seven,artifact)
    nested=member(entries,{'$PLUGINSDIR/app-64.7z','app-64.7z'})
    archive=extract_member(seven,artifact,nested,root/'payload.7z',500*1024*1024)
    payload=archive_members(seven,archive)
    embedded=member(payload,{'resources/app.asar'})
    asar=extract_member(seven,archive,embedded,root/'app.asar',1024*1024*1024)
    executable=member(payload,{'Timor Launcher.exe','TimurCalls.exe','TimorLauncher.exe'})
    exe=extract_member(seven,archive,executable,root/'payload-pe.bin',350*1024*1024)
    ensure(pe_header(exe)==0x8664,'payload not Windows x64')
    header,offset=asar_header(asar)
    def read(name,cap=32*1024*1024):return asar_file(asar,header,offset,name,cap)
    package=json.loads(read('package.json',128*1024));ensure(package['version']=='1.17.111' and package['main']=='dist/main/index.js','package version/entry mismatch')
    critical={}
    for name in ['dist/main/index.js','dist/preload/index.js','dist/renderer/index.html']:
        content=read(name);critical[name]={'size':len(content),'sha256':hashlib.sha256(content).hexdigest()}
    html=Assets();html.feed(read('dist/renderer/index.html',1024*1024).decode('utf-8'))
    ensure(html.refs and any(r.endswith('.js') for r in html.refs),'renderer entry missing')
    for ref in html.refs:
        ensure(re.fullmatch(r'\./assets/[A-Za-z0-9._-]+\.(?:js|css)',ref) is not None,'unexpected renderer reference')
        name='dist/renderer/'+ref[2:];content=read(name);critical[name]={'size':len(content),'sha256':hashlib.sha256(content).hexdigest()}
    print(json.dumps({'kind':sys.argv[1],'outerPE':hex(outer_machine),'payloadPE':'0x8664','payloadMemberCount':len(payload),'packageVersion':package['version'],'criticalFiles':critical,'staticStructure':'PASS','exeExecuted':False,'installerExecuted':False,'realProfileTouched':False}),flush=True)
if __name__=='__main__':inspect()
