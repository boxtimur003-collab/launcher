import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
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
 assert.match(login,/if \(pending\) return;/);assert.match(login,/if \(!validEmail\(\)\)/);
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
