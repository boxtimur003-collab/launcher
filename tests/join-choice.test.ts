import {test} from 'node:test';
import assert from 'node:assert/strict';
import { joinCompatibility, recommendJoinBuild } from '../src/shared/joinChoice';
import type { PlayInfo } from '../src/shared/activity';
import type { Instance } from '../src/shared/types';

type Candidate=Pick<Instance,'id'|'mcVersion'|'loader'|'loaderVersion'|'packProject'>;
const same:Candidate={id:'same',mcVersion:'1.21.11',loader:'fabric',loaderVersion:'0.18.1'};
const exact:Candidate={...same,id:'exact',packProject:'pack'};
const other:Candidate={...same,id:'other',loader:'forge',loaderVersion:'1'};
const old:Candidate={...same,id:'old',mcVersion:'1.21.1'};
const lan:PlayInfo={where:'lan',mc:'1.21.11',loader:'fabric',lv:'0.18.1',pack:'pack'};
const server:PlayInfo={...lan,where:'server',server:'example.invalid'};
test('recommendation is a choice only, including a single local compatible build',()=>{
  assert.equal(recommendJoinBuild([same],server,new Set(),new Set()),'same');
  assert.equal(recommendJoinBuild([same],lan,new Set(),new Set()),'same');
  assert.equal(recommendJoinBuild([],server,new Set(),new Set()),null);
  assert.equal(recommendJoinBuild([same],server,new Set(['same']),new Set()),null);
});
test('LAN requires same version, loader and declared loader version; an exact snapshot ranks first',()=>{
  assert.equal(joinCompatibility(same,lan),'same-version');
  assert.equal(joinCompatibility({...same,loaderVersion:'other'},lan),null);
  assert.equal(joinCompatibility(other,lan),null);
  assert.equal(joinCompatibility(old,lan),null);
  assert.equal(recommendJoinBuild([same,exact,other],lan,new Set(),new Set(['same'])),'same');
  assert.equal(recommendJoinBuild([same,exact,other],lan,new Set(),new Set()),'exact');
  assert.equal(recommendJoinBuild([same,exact,other],lan,new Set(['exact']),new Set()),'same');
});
test('public server may allow another client loader at same Minecraft version, never an unknown or mismatched game version',()=>{
  assert.equal(joinCompatibility(other,server),'server-version');
  assert.equal(joinCompatibility(old,server),null);
  assert.equal(joinCompatibility(same,{where:'server'}),null);
  assert.equal(recommendJoinBuild([old,other],server,new Set(),new Set()),'other');
  assert.equal(recommendJoinBuild([other,same],server,new Set(),new Set()),'same');
});
