import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import fs from 'node:fs/promises';import path from 'node:path';import zlib from 'node:zlib';import AdmZip from 'adm-zip';
import {writeNbt,type Tag} from '../../src/main/nbt';
import {previewTinyWorldTerrainDraft} from '../../src/main/worldImport';
import {TerrainHeightGridPreviewDraft} from '../../src/renderer/components/TerrainHeightGridPreviewDraft';
const n=(value:number):Tag=>({type:3,value}),str=(value:string):Tag=>({type:8,value}),compound=(value:Record<string,Tag>):Tag=>({type:10,value:new Map(Object.entries(value))});
function syntheticArchive():Buffer{
 const SECTOR=4096,header=Buffer.alloc(SECTOR*2),blocks=[header];let offset=2;
 for(const [x,z] of [[0,0],[1,0],[0,1]]){
  const values=Array.from({length:256},(_,i)=>{const gx=x*16+i%16,gz=z*16+Math.floor(i/16);return gx<3&&gz<3?0:Math.round(85+38*Math.sin(gx/7)+48*Math.cos(gz/9)+120*Math.exp(-((gx-14)**2+(gz-13)**2)/110));});
  const words=Array<bigint>(37).fill(0n);for(let i=0;i<256;i++)words[Math.floor(i/7)]|=BigInt(values[i])<<BigInt(9*(i%7));
  const raw=writeNbt(new Map(Object.entries({DataVersion:n(3465),xPos:n(x),zPos:n(z),yPos:n(-4),Status:str('minecraft:full'),Heightmaps:compound({WORLD_SURFACE:{type:12,value:words}})}))),payload=zlib.deflateSync(raw),count=Math.ceil((payload.length+5)/SECTOR),b=Buffer.alloc(count*SECTOR);b.writeUInt32BE(payload.length+1,0);b[4]=2;payload.copy(b,5);const idx=(x+z*32)*4;header.writeUIntBE(offset,idx,3);header[idx+3]=count;blocks.push(b);offset+=count;
 }
 const level=zlib.gzipSync(writeNbt(new Map([['Data',compound({LevelName:str('Original synthetic QA world'),DataVersion:n(3465),Version:compound({Name:str('1.20.1')}),DataPacks:compound({Enabled:{type:9,itemType:8,value:[str('vanilla')]},Disabled:{type:9,itemType:8,value:[]}}),WorldGenSettings:compound({dimensions:compound({'minecraft:overworld':compound({type:str('minecraft:overworld'),generator:compound({type:str('minecraft:noise'),settings:str('minecraft:overworld')})})})})})]])));
 const zip=new AdmZip();zip.addFile('fixture/level.dat',level);zip.addFile('fixture/region/r.0.0.mca',Buffer.concat(blocks));return zip.toBuffer();
}
test('actual synthetic ZIP decoder to SVG component: bounded facets, null holes, clear label and accessible description',async()=>{
 const grid=await previewTinyWorldTerrainDraft(syntheticArchive());assert.ok(grid);assert.equal(grid.decodedChunks,3);const html=renderToStaticMarkup(createElement(TerrainHeightGridPreviewDraft,{grid}));
 assert.match(html,/Предпросмотр сохранённых высот — не блоки и не 3D-мир Minecraft/);assert.match(html,/role="img" aria-labelledby=/);assert.match(html,/<title[^>]*>Предпросмотр сохранённых высот<\/title>/);assert.match(html,/<desc[^>]*>[^<]*Положительные значения: 759; пустые столбцы: 9; неизвестные: 256/);
 assert.equal((html.match(/data-face-kind="missing"/g)||[]).length,256);assert.equal((html.match(/data-face-kind="empty"/g)||[]).length,9);assert.equal((html.match(/data-face-kind="surface"/g)||[]).length,759);assert.doesNotMatch(html,/<(?:script|image|foreignObject)|(?:href|src)="|Original synthetic QA world|r\.0\.0\.mca/);
 const svg=html.match(/<svg[\s\S]*?<\/svg>/)?.[0];assert.ok(svg);const out=process.env.TERRAIN_PREVIEW_FIXTURE_OUT;if(out){await fs.mkdir(out,{recursive:true});await fs.writeFile(path.join(out,'cached-height-synthetic.svg'),svg);await fs.writeFile(path.join(out,'cached-height-synthetic-grid.json'),JSON.stringify(grid,null,2)+'\n');}
});
test('actual SVG component refuses malformed grid; never mounts empty fabricated geometry',()=>{
 const html=renderToStaticMarkup(createElement(TerrainHeightGridPreviewDraft,{grid:{source:'cached-world-surface-heightmap',seed:'not exposed'}}));assert.match(html,/Предпросмотр сохранённых высот недоступен/);assert.match(html,/role="status"/);assert.doesNotMatch(html,/<svg|seed|not exposed/);
});
