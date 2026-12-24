import { test } from 'node:test';
import assert from 'node:assert/strict';
import { layoutTiles, swapTiles } from '../web/assets/call-layout.mjs';

test('call tile swap preserves IDs and never duplicates or deletes a participant',()=>{
  const ids=['a','b','c'];assert.deepEqual(swapTiles(ids,'a','c'),['c','b','a']);assert.deepEqual(ids,['a','b','c']);assert.deepEqual(swapTiles(ids,'a','missing'),ids);
});
test('call tiles and focused/resized tiles are bounded, non-overlapping on portrait/landscape/desktop',()=>{
  for(const [w,h] of [[320,196],[360,420],[430,600],[780,195],[1280,500],[50,70]])for(const count of [1,2,3,4,8])for(const fraction of [-1,.5,.74,2]){
    const ids=Array.from({length:count},(_,i)=>'tile-'+i);
    for(const featured of [null,ids.at(-1)!]){
      const {rects}=layoutTiles(ids,w,h,featured,fraction);
      assert.equal(Object.keys(rects).length,count);
      const rows=Object.values(rects);
      for(const r of rows){assert.ok(r.x>=0&&r.y>=0&&r.w>=0&&r.h>=0);assert.ok(r.x+r.w<=w+.01&&r.y+r.h<=h+.01);}
      for(let i=0;i<rows.length;i++)for(let j=i+1;j<rows.length;j++){
        const a=rows[i],b=rows[j];assert.ok(a.x+a.w<=b.x+.01||b.x+b.w<=a.x+.01||a.y+a.h<=b.y+.01||b.y+b.h<=a.y+.01,'must not overlap');
      }
    }
  }
});
test('resize uses the longer stage direction and limits dominant share',()=>{
  const wide=layoutTiles(['camera','screen'],800,350,'screen',.98);assert.equal(wide.wide,true);assert.ok(wide.rects.screen.w<800*.75);assert.ok(wide.rects.screen.w>wide.rects.camera.w);
  const tall=layoutTiles(['camera','screen'],300,500,'screen',.7);assert.equal(tall.wide,false);assert.ok(tall.rects.screen.h>tall.rects.camera.h);
});
