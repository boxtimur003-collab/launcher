import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseHostInviteCommand, matchesHostInvite } from '../src/shared/invite';
const command = {friendId:'userA_userB',world:'Мой мир',session:'c0c6c075-90a0-4ba9-94ce-3158894d14bf'};
test('host invite: only current actual opened world/session accepts an explicit recipient',()=>{
  const parsed=parseHostInviteCommand(JSON.stringify(command));
  assert.deepEqual(parsed,command);
  assert.ok(parsed);
  const lan = {where:'lan' as const,world:command.world,session:command.session,lanPort:25565};
  assert.equal(matchesHostInvite(parsed,lan),true);
  assert.equal(matchesHostInvite(parsed,{...lan,where:'single'}),false);
  assert.equal(matchesHostInvite(parsed,{...lan,session:'another'}),false);
  assert.equal(matchesHostInvite(parsed,{...lan,world:'Другой'}),false);
  assert.equal(matchesHostInvite(parsed,{...lan,lanPort:0}),false);
  assert.equal(matchesHostInvite(parsed,undefined),false);
});
test('host invite: rejects malformed or overlong command data and unexpected network fields',()=>{
  assert.equal(parseHostInviteCommand('not json'),null);
  assert.equal(parseHostInviteCommand(JSON.stringify({...command,friendId:''})),null);
  assert.equal(parseHostInviteCommand(JSON.stringify({...command,world:'a'.repeat(41)})),null);
  assert.equal(parseHostInviteCommand(JSON.stringify({...command,session:'fake'})),null);
  assert.equal(parseHostInviteCommand(JSON.stringify({...command,ip:'192.0.2.1'})),null);
});

import { parseHostAccessCommand,matchesHostAccess,parseWorldChatInvite } from '../src/shared/invite';
test('private LAN access selection accepts exact current single or LAN session, including explicit revoke all',()=>{
 const selected={friendIds:['guest','other'],world:command.world,session:command.session};
 const parsed=parseHostAccessCommand(JSON.stringify(selected));assert.deepEqual(parsed,selected);assert.ok(parsed);
 assert.ok(matchesHostAccess(parsed,{where:'single',world:command.world,session:command.session}));
 assert.ok(matchesHostAccess(parsed,{where:'lan',world:command.world,session:command.session}));
 assert.equal(matchesHostAccess(parsed,{where:'single',world:command.world,session:'different'}),false);
 assert.deepEqual(parseHostAccessCommand(JSON.stringify({...selected,friendIds:[]})),{...selected,friendIds:[]});
 assert.equal(parseHostAccessCommand(JSON.stringify({...selected,friendIds:['guest','guest']})),null);
 assert.equal(parseHostAccessCommand(JSON.stringify({...selected,ip:'192.0.2.1'})),null);
 assert.equal(parseHostAccessCommand(JSON.stringify({...selected,friendIds:Array.from({length:101},(_,i)=>String(i))})),null);
});
test('private chat card permits only world label and session token',()=>{
 const card={world:command.world,session:command.session};
 assert.deepEqual(parseWorldChatInvite(card),card);
 assert.equal(parseWorldChatInvite({...card,ip:'192.0.2.1'}),null);
 assert.equal(parseWorldChatInvite({...card,session:'fake'}),null);
});
