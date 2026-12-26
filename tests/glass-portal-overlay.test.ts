import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
test('Glass portal menus share overlay tokens without overriding forced-color and reduced-transparency fallbacks',()=>{
 const css=readFileSync('src/renderer/styles/overlay-surfaces.css','utf8');
 const portal=css.slice(css.indexOf('/* Portal dropdowns'),css.indexOf(':root :is(.modal-backdrop'));
 assert.match(portal,/@media \(forced-colors: none\)/);
 assert.match(portal,/:root\[data-style='glass'\]\[data-theme\] :is\(\.themed-select-list,\.catalog-category-panel\)/);
 for(const declaration of ['background: var(--overlay-fill)','color: var(--overlay-ink)','-webkit-backdrop-filter: var(--overlay-filter)','backdrop-filter: var(--overlay-filter)'])assert.ok(portal.includes(declaration));
 assert.match(css,/@media \(prefers-reduced-transparency: reduce\)[\s\S]*?--overlay-fill: var\(--overlay-solid\)[\s\S]*?--overlay-filter: none/);
 for(const name of ['src/renderer/components/themed-select.css','src/renderer/styles/catalog-filters.css'])assert.match(readFileSync(name,'utf8'),/@media \(forced-colors:active\)[\s\S]*?background:Canvas;color:CanvasText/);
});
