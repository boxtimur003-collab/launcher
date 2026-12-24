import test from 'node:test';
import assert from 'node:assert/strict';
import {isMinecraftNick,normalizeMinecraftNicks} from '../src/shared/minecraftNick';
import {settingsGroups} from '../src/renderer/pages/settingsGroups';
test('Minecraft validates 3–16 chars and repairs old values',()=>{
 for(const v of ['15',15,'','a b','русский','abcdefghijklmnopq',null])assert(!isMinecraftNick(v));
 assert(isMinecraftNick('abcdefghijklmnop'));
 assert.deepEqual(normalizeMinecraftNicks('Current',['current','15',15,'Friend','Friend']),{nickname:'Current',nicknames:['Current','current','Friend']});
 assert.deepEqual(normalizeMinecraftNicks('15',[15,'MyNick','Other']),{nickname:'MyNick',nicknames:['MyNick','Other']});
 assert.deepEqual(normalizeMinecraftNicks(15,'invalid'),{nickname:'Player',nicknames:['Player']});
});
test('settings admin category is conditional',()=>{
 assert.deepEqual(settingsGroups(false).map(g=>g.id),['account','game','appearance','communication','system']);
 assert.equal(settingsGroups(true).at(-1)?.id,'admin');
});

import { hasConfiguredMinecraftNick } from '../src/shared/minecraftNick';
test('new installation requires choosing a nickname; migrated explicit names remain',()=>{
 assert.equal(hasConfiguredMinecraftNick(undefined,undefined,undefined),false);
 assert.equal(hasConfiguredMinecraftNick('Player',['Player'],undefined),false);
 assert.equal(hasConfiguredMinecraftNick('Steve',['Player','Steve'],undefined),true);
 assert.equal(hasConfiguredMinecraftNick('Player',['Player'],true),true);
 assert.equal(hasConfiguredMinecraftNick(15,[],true),false);
});
