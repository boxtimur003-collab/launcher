import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('web entry, changed decoration modules, and offline cache use the same release revision',()=>{
 const index=read('web/index.html'),sw=read('web/sw.js'),chat=read('web/assets/chat-tc2.js'),effects=read('web/assets/chat-fx.mjs');
 const version=index.match(/chat-tc2\.js\?v=(\d+)/)?.[1];
 assert.ok(version);
 assert.match(sw,new RegExp("const CACHE='timor-web-v"+version+"'"));
 for(const name of ['decor-preferences','chat-fx','live-fx']) assert.ok(chat.includes(name+'.mjs?v='+version),name);
 assert.ok(effects.includes('live-fx.mjs?v='+version));
 assert.ok(chat.includes('turn-selftest.mjs?v=3'));
 assert.ok(index.includes('web-ui-polish.css?v=3'));
 assert.ok(index.includes('accounts.css?v=55'));
 assert.ok(index.includes('call-layout.css?v=2'));
 assert.ok(!chat.includes('user-capability-admin.mjs'));
 assert.ok(!chat.includes('call-voice-v2.mjs'));
 assert.match(sw,/cache:'no-cache'/);
});
