import test from 'node:test';
import assert from 'node:assert/strict';
import { selectUpdatePlan } from '../src/shared/modUpdates';
import type { ModUpdate } from '../src/shared/types';
const item=(name:string,newName:string,version='2'):ModUpdate=>({fileName:name,newFileName:newName,version,oldSha1:'a'.repeat(40),newSha1:'b'.repeat(40)});
test('applies exactly reviewed selected updates, not newly discovered extras',()=>{
 const a=item('a.jar','a2.jar'),b=item('b.jar','b2.jar'),c=item('c.jar','c2.jar');
 assert.deepEqual(selectUpdatePlan([a,b,c],[b]),[b]);
 assert.deepEqual(selectUpdatePlan([a,b,c],[a,c]),[a,c]);
});
test('refuses stale, changed hash, absent, duplicate, or destructive collision plans',()=>{
 const a=item('a.jar','a2.jar'),b=item('b.jar','b2.jar');
 assert.throws(()=>selectUpdatePlan([a,b],[]));
 assert.throws(()=>selectUpdatePlan([a,b],[item('a.jar','a2.jar','3')]));
 assert.throws(()=>selectUpdatePlan([a,b],[{...a,newSha1:'c'.repeat(40)}]));
 assert.throws(()=>selectUpdatePlan([a,b],[item('z.jar','z2.jar')]));
 assert.throws(()=>selectUpdatePlan([a,b],[a,a]));
 const a2=item('a.jar','b.jar'),b2=item('b.jar','c.jar');
 assert.throws(()=>selectUpdatePlan([a2,b2],[a2,b2]));
 const b3=item('b.jar','A2.jar');
 assert.throws(()=>selectUpdatePlan([a,b3],[a,b3]));
});
