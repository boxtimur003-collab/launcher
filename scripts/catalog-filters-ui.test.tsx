import { test } from 'node:test';
import assert from 'node:assert/strict';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {CatalogFilters} from '../src/renderer/components/CatalogFilters';
import {FALLBACK_CATALOG_CATEGORIES} from '../src/shared/catalogFilters';
test('catalog filter controls render accessible controls and categories scoped to current kind',()=>{
 const html=renderToStaticMarkup(createElement(CatalogFilters,{kind:'mod',categories:FALLBACK_CATALOG_CATEGORIES,options:{categories:['optimization'],sort:'downloads'},hideInstalled:true,setHideInstalled:()=>{},apply:()=>{},disabled:false}));
 assert.match(html,/class="catalog-filters"/);assert.doesNotMatch(html,/catalog-filters-two/);assert.match(html,/Скрыть установленные/);assert.match(html,/role="switch"/);assert.match(html,/aria-haspopup="dialog"/);assert.match(html,/aria-label="Выбрать категории"/);assert.doesNotMatch(html,/role="dialog"/);assert.match(html,/Сортировка результатов Modrinth/);assert.match(html,/role="combobox"/);assert.match(html,/aria-expanded="false"/);assert.match(html,/По загрузкам/);assert.match(html,/Оптимизация/);assert.match(html,/Категории · 1/);
 assert.doesNotMatch(html,/Разрешение|512x\+/);
 const packs=renderToStaticMarkup(createElement(CatalogFilters,{kind:'modpack',categories:FALLBACK_CATALOG_CATEGORIES,options:{categories:[],sort:'relevance'},hideInstalled:true,setHideInstalled:()=>{},apply:()=>{},disabled:false}));
 assert.match(packs,/class="catalog-filters catalog-filters-two"/);assert.match(packs,/aria-label="Выбрать категории"/);assert.doesNotMatch(packs,/role="dialog"/);assert.doesNotMatch(packs,/Скрыть установленные/);
});

test('actual closed catalog controls never expose invisible active filters after categories refresh',()=>{
 const latest=FALLBACK_CATALOG_CATEGORIES.filter(c=>!(c.kind==='mod'&&c.name==='optimization'));
 const html=renderToStaticMarkup(createElement(CatalogFilters,{kind:'mod',categories:latest,options:{categories:['optimization','utility','quests'],sort:'downloads'},hideInstalled:false,setHideInstalled:()=>{},apply:()=>{},disabled:false}));
 assert.match(html,/Категории · 1/);assert.match(html,/Утилиты/);
 assert.doesNotMatch(html,/Оптимизация|Квесты/);
 assert.match(html,/По загрузкам/);assert.match(html,/Скрыть установленные/);
});
