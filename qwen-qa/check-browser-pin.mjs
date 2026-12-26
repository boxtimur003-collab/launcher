import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const root=path.dirname(fileURLToPath(import.meta.url));
for(const pkg of ['playwright','playwright-core']){
 const j=JSON.parse(readFileSync(path.join(root,'playwright','node_modules',pkg,'package.json'),'utf8'));
 assert.equal(j.version,'1.62.0');
}
const manifest=readFileSync(path.join(root,'playwright','node_modules','playwright-core','browsers.json'));
assert.equal(createHash('sha256').update(manifest).digest('hex'),'f306eed529599b1eaf2f8a85db9de2b23e1a3fe36c2b66434b7c9434fb627a99');
const j=JSON.parse(manifest);
for(const name of ['chromium','chromium-headless-shell']){
 const b=j.browsers.find(x=>x.name===name);assert.equal(b.revision,'1234');assert.equal(b.browserVersion,'151.0.7922.34');
}
console.log('Playwright 1.62.0 exact manifest SHA verified; Chromium shell revision 1234 / 151.0.7922.34');
