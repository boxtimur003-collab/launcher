import { test } from 'node:test';
import assert from 'node:assert/strict';
import { studioLight } from '../src/shared/skinStudio';

test('studio retains visible pixel texture on every face with modest key/fill/rim', () => {
  for (const n of [
    [1, 0, 0],
    [-1, 0, 0],
    [0, 1, 0],
    [0, -1, 0],
    [0, 0, 1],
    [0, 0, -1],
  ] as [number, number, number][]) {
    const light = studioLight(n);
    assert.ok(light >= 0.74 && light <= 1.08);
  }
  assert.ok(studioLight([0, 1, 0]) > studioLight([0, -1, 0]));
  assert.ok(studioLight([0, 0, -1]) > 0.8, 'rim maintains rear visibility');
  assert.ok(studioLight([-0.52, 0.56, 0.64]) > studioLight([0.52, -0.56, -0.64]));
});

test('default rig is unchanged, direction rotates key, temperature and intensity bounded', async () => {
  const { DEFAULT_STUDIO_LIGHTING, prepareStudioLight, litStudioChannel } = await import('../src/shared/skinStudio');
  const def = prepareStudioLight(DEFAULT_STUDIO_LIGHTING);
  const old = (n: [number,number,number]) => Math.max(.74,Math.min(1.08,.74+.26*Math.max(0,-.52*n[0]+.56*n[1]+.64*n[2])+.12*Math.max(0,.8*n[0]+.16*n[1]+.58*n[2])+.15*Math.max(0,.25*n[0]+.68*n[1]-.69*n[2])));
  for(const n of [[1,0,0],[-1,0,0],[0,1,0],[0,0,1],[0,0,-1]] as [number,number,number][]) assert.equal(studioLight(n,def),old(n));
  const turn=prepareStudioLight({intensity:100,direction:180,temperature:'neutral'});
  assert.ok(Math.abs(studioLight([0,0,1],turn)-studioLight([0,0,-1],def))<1e-8);
  const warm=prepareStudioLight({intensity:135,direction:0,temperature:'warm'}),cool=prepareStudioLight({intensity:70,direction:0,temperature:'cool'});
  assert.ok(warm.color[0]>warm.color[2]);assert.ok(cool.color[0]<cool.color[2]);
  assert.ok(studioLight([0,0,1],warm)>studioLight([0,0,1],def));assert.ok(studioLight([0,0,1],cool)<studioLight([0,0,1],def));
  assert.equal(litStudioChannel(255,1.5,1.2),255);assert.equal(litStudioChannel(12,1,1),12);
  const malformed=prepareStudioLight({intensity:Infinity,direction:NaN,temperature:'neutral'});
  assert.deepEqual(malformed,def);
});
