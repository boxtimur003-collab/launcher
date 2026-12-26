import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {transformSync} from 'esbuild';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');

test('existing Android sign-in entry keeps official account actions and uses a scroll-safe accessible form',()=>{
 const app=read('src/mobile/App.tsx'),start=app.indexOf('function Login(): JSX.Element'),end=app.indexOf('\nfunction ',start+1);
 assert.ok(start>=0&&end>start,'login entry must exist');const login=app.slice(start,end);
 assert.match(login,/className="mobile-login-card"/);
 assert.match(login,/<form className="mobile-login-form" noValidate onSubmit=/);
 assert.match(login,/autoComplete="email"/);
 assert.match(login,/autoComplete=\{creating \? 'new-password' : 'current-password'\}/);
 assert.match(login,/signIn\(googleLogin\)/);
 assert.match(login,/S\.register\(email\.trim\(\), password\) : S\.login\(email\.trim\(\), password\)/);
 assert.match(login,/S\.resetPassword\(email\.trim\(\)\)/);
 assert.match(login,/if \(pending \|\| inFlight.current\) return;/);assert.match(login,/if \(!validEmail\(\)\)/);
 const css=read('src/mobile/mobile.css');
 assert.match(css,/\.login:not\(\.login-loading\)\{overflow:auto/);
 assert.match(css,/\.mobile-login-card button\{min-height:44px/);
 assert.match(css,/\.mobile-login-field input\{[^}]*font-size:16px/);
});
test('existing public web sign-in component preserves original account action destinations and gets accessible fields and scrolling',()=>{
 const source=read('web/assets/chat-tc2.js'),start=source.indexOf('function cH('),end=source.indexOf('function cN(',start);
 assert.ok(start>=0&&end>start);const login=source.slice(start,end);
 assert.match(login,/n\.loginWithGoogle/);assert.match(login,/n\.register\(e,r\):n\.login\(e,r\)/);
 assert.match(login,/n\.resetPassword\(e\)/);assert.match(login,/n\.chooseName\(o\)/);
 assert.match(login,/name:"email",autoComplete:"email",inputMode:"email","aria-label":"Почта"/);
 assert.match(login,/autoComplete:c\?"new-password":"current-password","aria-label":"Пароль"/);
 assert.match(read('web/assets/web-ui-polish.css'),/\.login\{overflow-y:auto;overflow-x:hidden/);
 assert.match(read('web/assets/web-ui-polish.css'),/\.login-card input,\.login-card button\{min-height:44px/);
});

const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};};
function sourceBetween(source,start,end){
  const first=source.indexOf(start),last=source.indexOf(end,first+start.length);
  assert.ok(first>=0&&last>first,'production UI boundary');return source.slice(first,last);
}
// React-shaped isolated hook/element harness for the exact existing web entry.
// It never loads Firebase, a real user, or the remainder of the bundled script.
function hookContext(){
  const hooks=[];let cursor=0;
  return {begin(){cursor=0;},
    useState(initial){const i=cursor++;if(!(i in hooks))hooks[i]=typeof initial==='function'?initial():initial;return [hooks[i],value=>{hooks[i]=typeof value==='function'?value(hooks[i]):value;}];},
    useRef(initial){const i=cursor++;if(!(i in hooks))hooks[i]={current:initial};return hooks[i];}};
}
const jsx=(type,props)=>({type,props});
const renderNodes=(node,out=[])=>{
  if(Array.isArray(node)){for(const child of node)renderNodes(child,out);}
  else if(node&&typeof node==='object'&&node.props){out.push(node);renderNodes(node.props.children,out);}
  return out;
};
const byType=(nodes,type)=>nodes.find(x=>x.type===type);
const byText=(nodes,text)=>nodes.find(x=>x.props.children===text);
const byName=(nodes,name)=>nodes.find(x=>x.props.name===name);
function webHarness(){
  const hooks=hookContext(),calls=[],toasts=[];
  const gate={status:'signedOut'},options={};
  for(const name of ['login','register','loginWithGoogle','resetPassword','chooseName','logout']){
    gate[name]=(...args)=>{calls.push({name,args});return options[name]?options[name](...args):Promise.resolve();};
  }
  const login=sourceBetween(read('web/assets/chat-tc2.js'),'function cH()','function cN(');
  const cH=vm.runInNewContext(login+'; cH;',{Xo:()=>gate,te:hooks,S:{jsx,jsxs:jsx,Fragment:Symbol('fragment')},tcConfId:()=>null,tcH:jsx,TcGuestEntry:()=>null,ts:x=>toasts.push(x),Cr:error=>error.message});
  return {gate,calls,toasts,options,render(){hooks.begin();return renderNodes(cH());}};
}
const submitEvent=()=>{let used=false;return {preventDefault(){used=true;},get prevented(){return used;}};};
test('real web login form blocks rapid double submit and Google/reset/toggle while one auth action is pending',async()=>{
  const h=webHarness();let nodes=h.render();
  byName(nodes,'email').props.onChange({target:{value:'qa@example.invalid'}});
  byName(nodes,'password').props.onChange({target:{value:'fixture-password'}});
  nodes=h.render();
  const running=deferred();h.options.login=()=>running.promise;
  const form=byType(nodes,'form'),submit=submitEvent(),repeat=submitEvent();
  const first=form.props.onSubmit(submit);
  const second=form.props.onSubmit(repeat);
  const google=byText(nodes,'Войти через Google').props.onClick();
  const reset=byText(nodes,'Забыли пароль?').props.onClick();
  byText(nodes,'Создать аккаунт').props.onClick();
  assert.ok(submit.prevented&&repeat.prevented);
  assert.deepEqual(h.calls,[{name:'login',args:['qa@example.invalid','fixture-password']}]);
  nodes=h.render();
  assert.equal(byType(nodes,'form').props['aria-busy'],true);
  assert.equal(byName(nodes,'email').props.disabled,true);assert.equal(byName(nodes,'password').props.disabled,true);
  for(const text of ['Войти','Войти через Google','Забыли пароль?','Создать аккаунт'])assert.equal(byText(nodes,text).props.disabled,true,text);
  running.resolve();await Promise.all([first,second,google,reset]);
  nodes=h.render();
  assert.equal(byName(nodes,'email').props.disabled,false);
  assert.equal(byName(nodes,'password').props.autoComplete,'current-password');
  byText(nodes,'Создать аккаунт').props.onClick();
  nodes=h.render();
  assert.equal(byName(nodes,'password').props.autoComplete,'new-password');
  assert.equal(byText(nodes,'Забыли пароль?'),undefined);
  await byType(nodes,'form').props.onSubmit(submitEvent());
  assert.equal(h.calls.at(-1).name,'register');
});

test('real web login guard releases after sync or async error and keeps nickname submit exclusive',async()=>{
  const h=webHarness();let nodes=h.render();
  h.options.loginWithGoogle=()=>{throw Error('fixture sync failure');};
  await byText(nodes,'Войти через Google').props.onClick();
  assert.deepEqual(h.toasts,['fixture sync failure']);
  nodes=h.render();assert.equal(byText(nodes,'Войти через Google').props.disabled,false);
  h.options.loginWithGoogle=()=>Promise.reject(Error('fixture rejected'));
  await byText(nodes,'Войти через Google').props.onClick();
  assert.deepEqual(h.toasts,['fixture sync failure','fixture rejected']);
  h.options.loginWithGoogle=()=>Promise.resolve();
  await h.render().find(x=>x.props.children==='Войти через Google').props.onClick();
  assert.equal(h.calls.length,3);
  h.gate.status='needName';nodes=h.render();
  nodes.find(x=>x.props['aria-label']==='Ник').props.onChange({target:{value:'FixtureName'}});
  nodes=h.render();const running=deferred();h.options.chooseName=()=>running.promise;
  const form=byType(nodes,'form');
  const first=form.props.onSubmit(submitEvent()),second=form.props.onSubmit(submitEvent());
  const logout=byText(nodes,'Выйти').props.onClick();
  assert.deepEqual(h.calls.slice(3),[{name:'chooseName',args:['FixtureName']}]);
  nodes=h.render();assert.equal(byText(nodes,'Готово').props.disabled,true);assert.equal(byText(nodes,'Выйти').props.disabled,true);
  running.resolve();await Promise.all([first,second,logout]);
  assert.equal(byText(h.render(),'Готово').props.disabled,false);
});

test('desktop auth uses same-tick exclusive useRun guard while existing friend-list runner remains nonexclusive',async()=>{
  const source=read('src/renderer/pages/Friends.tsx');
  const fn=sourceBetween(source,'function useRun(','function SignIn(');
  const hooks=hookContext(),toasts=[];
  const useRun=vm.runInNewContext(transformSync(fn,{loader:'ts'}).code+'; useRun;',{
    useLauncher:()=>({toast:(_kind,error)=>toasts.push(error)}),useState:hooks.useState,useRef:hooks.useRef,socialError:error=>error.message});
  hooks.begin();const [,run]=useRun(true);const running=deferred();let count=0;
  const action=()=>{count++;return running.promise;};
  const first=run(action),second=run(action);
  assert.equal(count,1);
  hooks.begin();assert.equal(useRun(true)[0],true);
  running.reject(Error('fixture failure'));await Promise.all([first,second]);
  hooks.begin();assert.equal(useRun(true)[0],false);assert.deepEqual(toasts,['fixture failure']);
  await run(async()=>{count++;});assert.equal(count,2);
  // Side still opts into the original nonexclusive behavior.
  const side=sourceBetween(source,'function Side(','export function Friends(');assert.match(side,/const \[busy, run\] = useRun\(\)/);
  hooks.begin();const [,normal]=useRun();const wait=deferred();
  const a=normal(()=>{count++;return wait.promise;}),b=normal(()=>{count++;return wait.promise;});assert.equal(count,4);
  wait.resolve();await Promise.all([a,b]);
  const login=sourceBetween(source,'function SignIn(','/** Время последнего сообщения');
  assert.equal((login.match(/useRun\(true\)/g)||[]).length,2);
  assert.match(login,/name="email" autoComplete="email" inputMode="email" required disabled=\{busy\}/);
  assert.match(login,/autoComplete=\{creating \? 'new-password' : 'current-password'\}\s+disabled=\{busy\}/);
  assert.match(login,/disabled=\{busy\} onClick=\{\(\) => setCreating/);
  assert.match(login,/disabled=\{busy\} onClick=\{\(\) => void run\(S.logout\)/);
  assert.match(login,/window.timor.auth.cancelGoogle\(\)/,'official cancel action remains available');
});

test('Android login action locks on the first event before React renders pending and releases after errors',async()=>{
  const login=sourceBetween(read('src/mobile/App.tsx'),'function Login(): JSX.Element','\nfunction Screen(');
  const signIn=sourceBetween(login,'const signIn = async','/** Проверяем поля');
  const state={current:false},pending=[],toasts=[];
  const run=vm.runInNewContext(transformSync(signIn,{loader:'ts'}).code+'; signIn;',{
    pending:false,inFlight:state,setPending:x=>pending.push(x),showToast:x=>toasts.push(x),socialError:error=>error.message});
  const running=deferred();let count=0;
  const action=()=>{count++;return running.promise;};
  const first=run(action),second=run(action);
  assert.equal(count,1);assert.equal(state.current,true);
  running.reject(Error('fixture reject'));await Promise.all([first,second]);
  assert.equal(state.current,false);assert.deepEqual(pending,[true,false]);assert.deepEqual(toasts,['fixture reject']);
  await run(async()=>{count++;});assert.equal(count,2);
  assert.match(login,/name="email"[\s\S]*?disabled=\{pending\}/);
  assert.match(login,/name="password"[\s\S]*?disabled=\{pending\}/);
  assert.match(login,/if\(inFlight.current\)return;[\s\S]*?validEmail\(\)/);
  assert.match(login,/className="line mobile-login-name" noValidate onSubmit=\{event=>\{[\s\S]*?signIn\(\(\)=>S.chooseName\(name\)\)/);
});
