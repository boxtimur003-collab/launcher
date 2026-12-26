import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {LocalWorldImport,MapPreviewActions,MapPreviewNote,MapCatalogSummary} from '../src/renderer/components/MapPreview';
import {AUTHOR_MAP_PACKS,mapPackPage,type MapInstallStatus} from '../src/shared/worldCatalog';
const noop=()=>{};
const local=(busy=false,importing=false,running=false)=>renderToStaticMarkup(createElement(LocalWorldImport,{busy,importing,running,onImport:noop,onOpenFolder:noop}));
const map=AUTHOR_MAP_PACKS[0];
const authorPage=mapPackPage(map.projectId,map.versionId);
const actions=(status:MapInstallStatus,busy=false,installing=false)=>renderToStaticMarkup(createElement(MapPreviewActions,{status,authorPage,busy,installing,onOpenAuthor:noop,onInstall:noop}));
test('local ZIP actual controls show a single import action and explicit limits',()=>{
 const html=local();assert.match(html,/Импорт из ZIP/);assert.equal((html.match(/Импортировать мир \(\.zip\)/g)||[]).length,1);assert.match(html,/Папка миров/);
 assert.match(html,/После проверки потребуется подтверждение/);assert.match(html,/существующие миры не заменяются/);assert.match(html,/датапаки могут содержать игровые команды/);
 assert.doesNotMatch(html,/<button[^>]*class="btn primary"[^>]*disabled/);
 for(const args of [[true,false,false],[false,true,false],[false,false,true]] as const)assert.match(local(...args),/<button[^>]*class="btn primary"[^>]*disabled/);
 assert.match(local(false,false,true),/Закройте игру перед импортом/);
});
test('full pack preview offers author link only and a conditional local ZIP fallback',()=>{
 const html=actions('full-pack');assert.match(html,/Открыть выпуск автора/);assert.doesNotMatch(html,/Скачать и проверить/);assert.equal((html.match(/<button/g)||[]).length,1);
 const note=renderToStaticMarkup(createElement(MapPreviewNote,{map,status:'full-pack',blockedReason:null}));
 assert.match(note,/Отдельный импорт недоступен/);assert.match(note,/Если автор публикует отдельный ZIP мира/);assert.doesNotMatch(note,/установите\s+полный модпак/);
 assert.equal(authorPage,'https://modrinth.com/modpack/nvu0RURV/version/Vi0go3mr');
});
test('eligible preview preserves guarded two-step action; incompatible/busy disable it',()=>{
 assert.match(actions('check-required'),/Скачать и проверить/);
 assert.doesNotMatch(actions('check-required'),/<button[^>]*class="btn primary"[^>]*disabled/);
 for(const state of ['different-target','loader-version-required'] as const)assert.match(actions(state),/<button[^>]*class="btn primary"[^>]*disabled/);
 assert.match(actions('check-required',true),/<button[^>]*class="btn primary"[^>]*disabled/);
 assert.match(actions('check-required',false,true),/<button[^>]*class="btn primary"[^>]*disabled/);
 const note=renderToStaticMarkup(createElement(MapPreviewNote,{map:{...map,fullPackOnly:undefined,evidence:'better-worlds-marker'},status:'check-required',blockedReason:null}));
 assert.match(note,/отдельно подтвердить добавление одного мира/);assert.match(note,/Дополнительные моды не скачиваются/);
});

test('catalog placement keeps one local import block visible before the online listing',()=>{
 const source=readFileSync('src/renderer/pages/Modrinth.tsx','utf8');
 const block=source.indexOf('<LocalWorldImport '),search=source.indexOf('className="map-search-controls"');
 assert.ok(block>=0&&search>block);assert.equal((source.match(/<LocalWorldImport /g)||[]).length,1);
 assert.doesNotMatch(source,/установите модпак отдельно|className="map-local-actions"/);
});

test('actual map catalog summary distinguishes metadata-check candidates from full packs and local ZIP',()=>{
 const target={mcVersion:'1.20.1',loader:'fabric' as const,loaderVersion:'0.16.0'};
 const html=(maps:readonly (typeof map)[],opts=target,searching=false)=>renderToStaticMarkup(createElement(MapCatalogSummary,{maps,total:maps.length,target:opts,searching}));
 const curated=html(AUTHOR_MAP_PACKS);assert.match(curated,/Показано 9 из 9 выпусков · Для проверки архива: 0 · Требуют полной сборки: 9/);assert.match(curated,/нет выпусков для отдельной проверки архива/);assert.match(curated,/отдельный ZIP мира/);
 const candidate={...map,projectId:'QAmap001',versionId:'QAVER001',fullPackOnly:undefined,evidence:'better-worlds-marker' as const};
 const mixed=html([map,candidate]);assert.match(mixed,/Для проверки архива: 1 · Требуют полной сборки: 1/);assert.match(mixed,/Содержимое архивов ещё не проверено/);assert.doesNotMatch(mixed,/можно установить|готово к установке/);
 const noLoader=renderToStaticMarkup(createElement(MapCatalogSummary,{maps:[candidate],total:1,target:{...target,loaderVersion:null},searching:false}));assert.match(noLoader,/Для проверки архива: 0/);
 const wrong=html([{...candidate,mcVersion:'1.21.1'}]);assert.match(wrong,/Для проверки архива: 0/);assert.match(html([]),/Подтверждённых заявленных карт не найдено/);assert.doesNotMatch(html([],target,true),/не найдено/);
 assert.doesNotMatch(html([map],target,true),/нет выпусков/);
});
