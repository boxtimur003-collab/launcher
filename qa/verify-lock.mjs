import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const lock=JSON.parse(readFileSync(new URL('../package-lock.json',import.meta.url),'utf8'));
const p=lock.packages;
assert.equal(lock.lockfileVersion,3);
assert.equal(Object.keys(p).length,27);
for(const [name,v] of Object.entries(p))if(name){assert.ok(v.resolved.startsWith('https://registry.npmjs.org/'));assert.match(v.integrity,/^sha512-[A-Za-z0-9+/=]+$/);}
assert.equal(p['node_modules/mediasoup'].version,'3.40.0');
assert.equal(p['node_modules/mediasoup'].integrity,'sha512-jZpMM1dg3bn0D+igdyC6oALRvn3UvGiyiuXgQ0acoEzqMV7i7CwrooDTCJH2R2RwmQt4HYzpQhhMD02+Il+ZXw==');
assert.equal(p['node_modules/mediasoup-client'].version,'3.29.2');
assert.equal(p['node_modules/mediasoup-client'].integrity,'sha512-TtCtMXAZk7bd6AX9t2K5dK+/mj3pVXdr34Tc1RMB+GHdZWMNywixx9bZjAGJRm2mRBQ5DRJ+i6wau3oJe+A9tw==');
assert.deepEqual(Object.keys(p).filter(k=>p[k].hasInstallScript),['node_modules/mediasoup']);
console.log('LOCK_ONLY_SAFE_REGISTRY_PIN_PASS');
