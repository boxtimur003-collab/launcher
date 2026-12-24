import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {UpdateBannerStatus} from '../src/renderer/components/UpdateBannerStatus';
import {ModrinthHitCard} from '../src/renderer/components/ModrinthHitCard';
import type {ModrinthHit,UpdateState} from '../src/shared/types';
const state=(status:UpdateState['status'],percent:number|null=null):UpdateState=>({status,percent,version:'1.17.77',message:status==='error'?'Не удалось скачать обновление.':null,manual:false});
const draw=(status:UpdateState['status'],percent:number|null=null)=>renderToStaticMarkup(createElement(UpdateBannerStatus,{update:state(status,percent)}));
const hit:ModrinthHit={project_id:'fixture',slug:'fixture',title:'Example API',description:'Example description',author:'Example',downloads:10,icon_url:null,categories:[]};
test('update strip exposes real 0, 37, 100 percent, indeterminate and no phantom install',()=>{
 for(const percent of [0,37,100]){const html=draw('downloading',percent);assert.match(html,new RegExp('value="'+percent+'"'));assert.match(html,new RegExp('>'+percent+'%<'));assert.doesNotMatch(html,/перезапустить/);}
 const unknown=draw('downloading');assert.match(unknown,/<progress max="100" aria-label="Скачивание/);assert.doesNotMatch(unknown,/value="0"|null%/);
 assert.equal(draw('idle'),'');assert.match(draw('checking'),/Проверяю обновления/);assert.equal(draw('latest'),'');assert.equal(draw('unsupported'),'');
 assert.match(draw('ready'),/1\.17\.77 скачана/);assert.match(draw('ready'),/вход и данные не очищаются/);
 assert.match(draw('error'),/role="alert"/);assert.match(draw('error'),/Не удалось скачать обновление/);
});
test('catalog installed and placeholder have identical DOM shape, accessible real status and action',()=>{
 const installed=renderToStaticMarkup(createElement(ModrinthHitCard,{hit,installed:true,installing:false,disabled:false,onInstall:()=>{}}));
 const missing=renderToStaticMarkup(createElement(ModrinthHitCard,{hit,installed:false,installing:false,disabled:true,onInstall:()=>{}}));
 assert.match(installed,/badge-installed" aria-hidden="false"/);assert.match(installed,/Переустановить/);
 assert.match(missing,/badge-installed is-placeholder" aria-hidden="true"/);assert.match(missing,/Установить/);assert.match(missing,/disabled=""/);
});
