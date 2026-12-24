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
