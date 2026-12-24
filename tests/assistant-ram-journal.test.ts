import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {RamJournalStore,MAX_JOURNAL_BYTES,parseRamJournal,restoreRam,type RamJournal,type RamTarget} from '../src/main/assistantRamJournal';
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
