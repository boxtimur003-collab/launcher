"""Synthetic local Firestore emulator verification only; never production."""
import base64, json, time, urllib.error, urllib.request, uuid
BASE='http://127.0.0.1:8899/v1/projects/demo-timor-peer/databases/(default)/documents/'
SUFFIX=uuid.uuid4().hex[:8]
def encoded(x):return base64.urlsafe_b64encode(json.dumps(x,separators=(',',':')).encode()).decode().rstrip('=')
def token(uid,mail='synthetic@example.invalid',verified=False):
    now=int(time.time()); uid=uid+SUFFIX
    return encoded({'alg':'none','typ':'JWT'})+'.'+encoded({'iss':'https://securetoken.google.com/demo-timor-peer','aud':'demo-timor-peer','sub':uid,'user_id':uid,'iat':now,'exp':now+3600,'email':mail,'email_verified':verified,'firebase':{'sign_in_provider':'custom'}})+'.'
def fields(d):
    return {k:({'booleanValue':v} if isinstance(v,bool) else {'integerValue':str(v)} if isinstance(v,int) else {'stringValue':v}) for k,v in d.items()}
def request(auth,method='GET',path='config/chatMedia',value=None):
    headers={'Content-Type':'application/json'}
    if auth:headers['Authorization']='Bearer '+auth
    req=urllib.request.Request(BASE+path,method=method,headers=headers,data=None if value is None else json.dumps({'fields':fields(value)}).encode())
    try:
        with urllib.request.urlopen(req,timeout=10) as r:return r.status,r.read().decode()
    except urllib.error.HTTPError as e:return e.code,e.read().decode()
count=0
def check(label,expected,result):
    global count
    assert result[0] in expected,(label,result);count+=1;print('PASS',label)
valid={'enabled':False,'protocol':1}
admin=token('admin','boxtimur003@gmail.com',True);unverified=token('fake','boxtimur003@gmail.com',False);user=token('member')
check('initial absent read by signed-in', (404,), request(user))
check('anonymous read denied',(401,403),request(None))
check('member cannot activate',(403,),request(user,'PATCH',value=valid))
check('unverified owner cannot activate',(403,),request(unverified,'PATCH',value=valid))
check('verified synthetic owner may configure',(200,),request(admin,'PATCH',value=valid))
check('signed-in can read flag',(200,),request(user))
for bad in ({'enabled':'true','protocol':1},{'enabled':True,'protocol':2},{'enabled':True},{'enabled':True,'protocol':1,'other':'bad'}):
    check('invalid config rejected',(403,),request(admin,'PATCH',value=bad))
check('member cannot change flag',(403,),request(user,'PATCH',value={'enabled':True,'protocol':1}))
check('deleted synthetic user seeded',(200,),request('owner','PATCH','deletedAccounts/member'+SUFFIX,{'deleted':True}))
check('deleted user denied read',(403,),request(user))
check('verified owner may clear config',(200,204),request(admin,'DELETE'))
print(f'CHAT MEDIA RULES: {count} passed')
