import {test} from 'node:test';
import assert from 'node:assert/strict';
import {localVpnGuard,type GuardInfo} from '../src/main/vpn/localGuard';
const expected='file:///C:/Program%20Files/Timor/resources/app.asar/renderer/index.html';
const frame={processId:41,routingId:23,hasParent:false,url:expected};
const valid:GuardInfo={eligible:true,currentWindow:true,senderId:3,expectedSenderId:3,frame,main:{processId:41,routingId:23},contentsUrl:expected};
test('exact canonical packaged Windows file and stable top frame identity',()=>{
  assert.equal(localVpnGuard(valid,expected),null);
  const canonical='file:///c:/Program%20Files/Timor/resources/app.asar/renderer/index.html';
  assert.equal(localVpnGuard({...valid,contentsUrl:canonical,frame:{...frame,url:canonical}},expected),null);
});
test('guard fails closed for second window/remote file/origin/subframe/query/hash/unexpected file',()=>{
  assert.equal(localVpnGuard({...valid,eligible:false},expected),'ineligible');
  assert.equal(localVpnGuard({...valid,currentWindow:false},expected),'window');
  assert.equal(localVpnGuard({...valid,senderId:4},expected),'sender');
  for(const f of [null,{...frame,hasParent:true},{...frame,routingId:24},{...frame,processId:99}]){
    assert.equal(localVpnGuard({...valid,frame:f},expected),'frame');
  }
  for(const url of [
    'https://timurcall.web.app/index.html','file://otherhost/C:/Program%20Files/Timor/resources/app.asar/renderer/index.html',
    expected+'?q=1',expected+'#x',expected+'?',expected+'#',expected.replace('index.html','INDEX.html'),expected.replace('index.html','other.html'),
    expected.replace('renderer/','renderer%2f'),'file:///D:/Program%20Files/Timor/resources/app.asar/renderer/index.html',
  ]){
    assert.equal(localVpnGuard({...valid,contentsUrl:url,frame:{...frame,url}},expected),'url');
    assert.equal(localVpnGuard({...valid,contentsUrl:expected,frame:{...frame,url}},expected),'url');
  }
});
