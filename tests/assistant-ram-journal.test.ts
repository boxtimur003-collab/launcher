import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {RamJournalStore,MAX_JOURNAL_BYTES,parseRamJournal,restoreRam,sameRamDirectory,priorRamJournalMatches,type RamJournal,type RamTarget} from '../src/main/assistantRamJournal';
const target:RamTarget={id:'Мой мир',createdAt:123,mcVersion:'1.21.11',loader:'fabric',loaderVersion:'0.17.3',ramMb:null};
const j:RamJournal={version:1,status:'prepared',target:{id:target.id,createdAt:target.createdAt,mcVersion:target.mcVersion,loader:target.loader,loaderVersion:target.loaderVersion},before:null,after:4096};
test('journal preserves inherited RAM and refuses to overwrite subsequent manual edits or reused instance ID',()=>{
 assert.equal(restoreRam(target,j),'unchanged');
 assert.equal(restoreRam({...target,ramMb:4096},j),'restore');
 assert.equal(restoreRam({...target,ramMb:6144},j),'conflict');
 assert.equal(restoreRam({...target,mcVersion:'26.4',ramMb:4096},j),'conflict');
 assert.equal(restoreRam({...target,createdAt:124,ramMb:4096},j),'conflict');
 assert.equal(parseRamJournal({...j,after:-1}),null);
});
test('durable journal can reload prepared and committed state, malformed journal is not automatically deleted',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'timor-ram-journal-'));
 try{
  const file=path.join(dir,'journal.json'),store=new RamJournalStore(file);
  assert.equal(store.get(),null);store.put(j);assert.deepEqual(new RamJournalStore(file).get(),j);
  store.put({...j,status:'committed'});assert.equal(new RamJournalStore(file).get()?.status,'committed');
  fs.writeFileSync(file,'no');assert.throws(()=>store.get());assert.ok(fs.existsSync(file));
  assert.throws(()=>store.clear());assert.equal(fs.readFileSync(file,'utf8'),'no');fs.writeFileSync(file,JSON.stringify(j));store.clear();assert.equal(store.get(),null);assert.deepEqual(JSON.parse(fs.readFileSync(file,'utf8')),{version:1,status:'cleared'});
 }finally{fs.rmSync(dir,{recursive:true,force:true})}
});

test('journal flush uses writable nontruncating handle, matching Windows FlushFileBuffers',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'timor-ram-journal-flush-'));
 try{
  const file=path.join(dir,'journal.json');const open=fs.openSync,flush=fs.fsyncSync;const modes=new Map<number,fs.OpenMode|undefined>();const flushed:fs.OpenMode[]=[];
  t.mock.method(fs,'openSync',(p:fs.PathLike,flags?:fs.OpenMode,mode?:fs.Mode)=>{
   const fd=open(p,flags??'r',mode);if(typeof p==='string'&&path.basename(p).startsWith('assistant-ram-journal-')&&p.endsWith('.tmp'))modes.set(fd,flags);return fd;
  });
  t.mock.method(fs,'fsyncSync',(fd:number)=>{
   if(modes.has(fd)){const mode=modes.get(fd);assert.equal(mode,'wx+','exclusive writable new handle is durably flushed before rename');flushed.push(mode!);}flush(fd);
  });
  const store=new RamJournalStore(file);store.put(j);store.put({...j,status:'committed'});
  assert.deepEqual(flushed,['wx+','wx+']);assert.deepEqual(store.get(),{...j,status:'committed'});
 }finally{fs.rmSync(dir,{recursive:true,force:true})}
});


test('bounded ordinary journal rejects oversized, symlink, hardlink and old predictable temp sentinel',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'assistant-journal-safety-'));try{
  const file=path.join(dir,'journal.json'),outside=path.join(dir,'outside.txt'),oldTmp=file+'.tmp';fs.writeFileSync(outside,'KEEP');
  fs.symlinkSync(outside,oldTmp,'file');const store=new RamJournalStore(file);store.put(j);assert.equal(fs.readFileSync(outside,'utf8'),'KEEP');assert.ok(fs.lstatSync(oldTmp).isSymbolicLink());
  fs.writeFileSync(file,'x'.repeat(MAX_JOURNAL_BYTES+1));assert.throws(()=>store.get());assert.throws(()=>store.put(j));assert.throws(()=>store.clear());assert.equal(fs.statSync(file).size,MAX_JOURNAL_BYTES+1);
  fs.unlinkSync(file);fs.linkSync(outside,file);assert.throws(()=>store.get());assert.throws(()=>store.put(j));assert.throws(()=>store.clear());assert.equal(fs.readFileSync(outside,'utf8'),'KEEP');
  fs.unlinkSync(file);fs.symlinkSync(outside,file,'file');assert.throws(()=>store.get());assert.throws(()=>store.put(j));assert.throws(()=>store.clear());assert.equal(fs.readFileSync(outside,'utf8'),'KEEP');
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});

test('AI RAM journal never transfers across root A-B-A, cloned directory or legacy missing binding',async()=>{
 const {beginAssistantMutation,assistantMutationBusy}=await import('../src/main/assistantInstanceGuard');
 const identity='a'.repeat(64),epochA='11111111-1111-4111-8111-111111111111',epochB='22222222-2222-4222-8222-222222222222',epochAgain='33333333-3333-4333-8333-333333333333';
 const bound:RamJournal={...j,target:{...j.target,directoryIdentity:identity,rootEpoch:epochA}};
 assert.deepEqual(parseRamJournal(bound),bound);assert.equal(sameRamDirectory(j.target,identity,epochA),false,'legacy unbound journal remains readable but cannot repair');
 assert.equal(sameRamDirectory(bound.target,identity,epochA),true);assert.equal(sameRamDirectory(bound.target,'b'.repeat(64),epochA),false);
 let root='A',epoch=epochA;const change=(next:string,nextEpoch:string)=>{if(assistantMutationBusy())throw Error('busy');root=next;epoch=nextEpoch;};
 const lease=beginAssistantMutation('fixture');try{assert.throws(()=>change('B',epochB));assert.equal(sameRamDirectory(bound.target,identity,epoch),true);}finally{lease.release();}
 change('B',epochB);change('A',epochAgain);assert.equal(root,'A');assert.equal(sameRamDirectory(bound.target,identity,epoch),false,'return to exact same directory cannot revive old journal');
 assert.equal(parseRamJournal({...bound,target:{...bound.target,rootEpoch:undefined}}),null);
});

test('prior journal requires exact existing canonical target and matching committed value',()=>{
 const epoch='11111111-1111-4111-8111-111111111111',identity='a'.repeat(64);
 const committed:RamJournal={...j,status:'committed',target:{...j.target,directoryIdentity:identity,rootEpoch:epoch}};
 const current={...target,ramMb:4096};
 assert.equal(priorRamJournalMatches(current,committed,identity,epoch),true);
 assert.equal(priorRamJournalMatches(null,committed,identity,epoch),false);
 assert.equal(priorRamJournalMatches({...current,createdAt:124},committed,identity,epoch),false);
 assert.equal(priorRamJournalMatches(current,committed,'b'.repeat(64),epoch),false);
 assert.equal(priorRamJournalMatches(current,committed,identity,'22222222-2222-4222-8222-222222222222'),false);
 assert.equal(priorRamJournalMatches({...current,ramMb:8192},committed,identity,epoch),false);
 assert.equal(priorRamJournalMatches(current,{...committed,status:'prepared'},identity,epoch),false);
 assert.equal(priorRamJournalMatches(current,{...j,status:'committed'},identity,epoch),false);
});
test('CAS journal publication and clear preserve a changed, missing or invalid record',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'timor-ram-journal-cas-'));
 try{
  const pathName=path.join(dir,'journal.json'),store=new RamJournalStore(pathName);
  store.putExpected(j,null);
  assert.throws(()=>store.putExpected({...j,status:'committed'},null));
  assert.deepEqual(store.get(),j);
  const other:RamJournal={...j,after:8192};
  store.put(other);
  assert.throws(()=>store.putExpected({...j,status:'committed'},j));
  assert.throws(()=>store.clearExpected(j));
  assert.deepEqual(store.get(),other);
  fs.writeFileSync(pathName,'unreadable');
  assert.throws(()=>store.putExpected(j,other));
  assert.equal(fs.readFileSync(pathName,'utf8'),'unreadable');
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
