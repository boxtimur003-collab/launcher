import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {RamJournalStore,parseRamJournal,restoreRam,type RamJournal,type RamTarget} from '../src/main/assistantRamJournal';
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
  store.clear();assert.equal(store.get(),null);
 }finally{fs.rmSync(dir,{recursive:true,force:true})}
});
