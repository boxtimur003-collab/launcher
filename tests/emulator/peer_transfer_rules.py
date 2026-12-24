"""Local Firestore emulator integration; never targets production.

Run emulator with demo-timor-peer project on 127.0.0.1:8899 and the repository rules.
"""
import base64, json, time, urllib.error, urllib.request, uuid

BASE='http://127.0.0.1:8899/v1/projects/demo-timor-peer/databases/(default)/documents'
NAME='projects/demo-timor-peer/databases/(default)/documents/'
SUFFIX=uuid.uuid4().hex[:8]
a,b,c=[x+SUFFIX for x in ('a','b','c')]
n=0

def encoded(x):
    return base64.urlsafe_b64encode(json.dumps(x,separators=(',',':')).encode()).decode().rstrip('=')
def token(uid):
    if uid=='owner': return 'owner'
    now=int(time.time())
    return encoded({'alg':'none','typ':'JWT'})+'.'+encoded({'iss':'https://securetoken.google.com/demo-timor-peer','aud':'demo-timor-peer','sub':uid,'user_id':uid,'iat':now,'exp':now+3600,'firebase':{'sign_in_provider':'custom'}})+'.'
def val(x):
    if isinstance(x,str):return {'stringValue':x}
    if isinstance(x,bool):return {'booleanValue':x}
    if isinstance(x,int):return {'integerValue':str(x)}
    if isinstance(x,list):return {'arrayValue':{'values':[val(v) for v in x]}}
    if isinstance(x,dict):return {'mapValue':{'fields':fields(x)}}
    raise TypeError(x)
def fields(d):return {k:val(v) for k,v in d.items()}
def request(uid,method,suffix='',data=None):
    req=urllib.request.Request(BASE+suffix,method=method,headers={'Authorization':'Bearer '+token(uid),'Content-Type':'application/json'},data=None if data is None else json.dumps(data).encode())
    try:
        with urllib.request.urlopen(req,timeout=10) as r:return r.status,r.read().decode()
    except urllib.error.HTTPError as e:return e.code,e.read().decode()
def verify(label,ok,result,also=()):
    global n
    status,detail=result
    if ok: assert status in (200,204,*also),(label,status,detail)
    else: assert status in (401,403,*also),(label,status,detail)
    n+=1;print('PASS',label)
def put(uid,path,data):return request(uid,'PATCH','/'+path,{'fields':fields(data)})
def get(uid,path):return request(uid,'GET','/'+path)
def delete(uid,path):return request(uid,'DELETE','/'+path)
def write(path,data,stamp=False,mask=None):
    w={'update':{'name':NAME+path,'fields':fields(data)}}
    if stamp:w['updateTransforms']=[{'fieldPath':'at','setToServerValue':'REQUEST_TIME'}]
    if mask:w['updateMask']={'fieldPaths':mask}
    return w
def commit(uid,*writes):return request(uid,'POST',':commit',{'writes':writes})
def friend(u,v):return '_'.join(sorted((u,v)))
def cap(u):return 'localBuildCapabilities/'+u
def transfer(u):return 'localBuildTransfers/'+u
def lock(u):return 'localBuildLocks/'+u
def rate(u):return 'localBuildRate/'+u
def session(u,v,**change):
    issued=int(time.time()*1000)
    return dict(id=str(uuid.uuid4()),from_=u,to=v,friendId=friend(u,v),issuedAt=issued,expiresAt=issued+1800000,bytes=1000,fingerprint='a'*128,state='offered',offerSdp='v=0\na=candidate:1 1 udp 123 31.56.196.196 40000 typ relay',**{})|{'from':u}|change
def clean(p):return {k:v for k,v in p.items() if k!='from_'}
def lockfields(p):return {k:p[k] for k in ('id','from','to','expiresAt')}
def offer(uid,p):
    return commit(uid,write(lock(uid),lockfields(p)),write(rate(uid),{'id':p['id'],'to':p['to']},stamp=True),write(transfer(p['to']),clean(p)))
def answer(uid,p,**change):
    return commit(uid,write(lock(uid),lockfields(p)),write(transfer(p['to']),{'state':'connecting','answerSdp':p['offerSdp']}|change,mask=['state','answerSdp',*change.keys()]))
def drop(uid,p):
    return commit(uid,{'delete':NAME+transfer(p['to'])},{'delete':NAME+lock(uid)})
verify('seed accepted friendship',True,put('owner','friendships/'+friend(a,b),{'status':'accepted','users':[a,b]}))
for u in (a,b,c):verify('own capability '+u,True,commit(u,write(cap(u),{'kind':'windows-exe-peer-build-v1'},stamp=True)))
verify('friend capability visible',True,get(a,cap(b)))
verify('unrelated capability denied',False,get(c,cap(b)))
verify('forged capability denied',False,commit(c,write(cap(b),{'kind':'windows-exe-peer-build-v1'},stamp=True)))
verify('recipient owns empty inbox',True,get(b,transfer(b)),also=(404,))
p=session(a,b)
verify('cannot publish without lock or rate',False,put(a,transfer(b),clean(p)))
verify('wrong sender denied',False,offer(c,p))
verify('missing friendship denied',False,offer(a,session(a,c)))
verify('extra metadata denied',False,offer(a,session(a,b,privatePath='do-not-store')))
verify('direct route denied',False,offer(a,session(a,b,offerSdp='v=0\na=candidate:1 1 udp 123 192.168.0.1 40000 typ host')))
verify('oversize denied',False,offer(a,session(a,b,bytes=4294967297)))
verify('bad fingerprint denied',False,offer(a,session(a,b,fingerprint='invalid')))
old=session(a,b);old['issuedAt']-=1900000;old['expiresAt']=old['issuedAt']+1800000
verify('expired offer denied',False,offer(a,old))
verify('real offer and atomic lock/rate',True,offer(a,p))
verify('recipient sees offer',True,get(b,transfer(b)))
verify('sender sees offer',True,get(a,transfer(b)))
verify('unrelated cannot read offer',False,get(c,transfer(b)))
verify('third party cannot delete',False,delete(c,transfer(b)))
verify('collection listing denied',False,request(c,'GET','/localBuildTransfers'))
verify('lock not independently deletable',False,delete(a,lock(a)))
verify('second active offer denied',False,offer(a,session(a,b)))
verify('sender cannot approve',False,answer(a,p))
verify('third party cannot approve',False,answer(c,p))
verify('recipient cannot mutate fingerprint',False,answer(b,p,fingerprint='b'*128))
verify('recipient cannot transmit direct answer',False,answer(b,p,answerSdp='v=0\na=candidate:1 1 udp 123 192.168.0.1 40000 typ host'))
verify('receiver answers via lock transaction',True,answer(b,p))
verify('cannot rewrite accepted session',False,answer(b,p))
verify('revoke friendship',True,put('owner','friendships/'+friend(a,b),{'status':'pending','users':[a,b]}))
verify('sender revocation blocks read',False,get(a,transfer(b)))
verify('recipient revocation blocks read',False,get(b,transfer(b)))
verify('recipient can clean after revocation',True,drop(b,p))
verify('sender can clean lock after session deleted',True,delete(a,lock(a)))
verify('restore friendship',True,put('owner','friendships/'+friend(a,b),{'status':'accepted','users':[a,b]}))
verify('rate limit blocks immediate next offer',False,offer(a,session(a,b)))
verify('rate doc cannot be reset by sender',False,delete(a,rate(a)))
print(n,'emulator assertions passed')
