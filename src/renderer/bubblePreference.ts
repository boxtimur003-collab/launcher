import { useEffect, useSyncExternalStore } from 'react';
import { isStyleName } from '../shared/styles';
import type { StyleName } from '../shared/types';
import {nativeLegacyDecoration,readDecorChoice,validDecorChoice,writeDecorChoice,chatBackground,liveWallpaperEnabled,writeLiveWallpaper,type ChatBackground,type NativeDecorChoice} from '../../web/assets/decor-preferences.mjs';
import { normalizeFxSpeed, themeFxSpeed } from '../../web/assets/live-fx.mjs';

/** Local, per-theme decoration choice. The old global bubble setting is a migration default only. */
const KEY='timor.fx.choiceByStyle';
const LEGACY_KEY='timor.fx.bubbleOverride';
const EVENT='timor:fx-preference';
let sessionChoices:Partial<Record<string,NativeDecorChoice>>={};
let sessionOnly=false;
function choices():unknown {
  if(sessionOnly)return sessionChoices;
  try {const raw=localStorage.getItem(KEY);return raw?JSON.parse(raw):sessionChoices;}
  catch{return sessionChoices;}
}
function fallback():NativeDecorChoice{
  try{return nativeLegacyDecoration(localStorage.getItem(LEGACY_KEY));}catch{return 'native';}
}
function subscribe(listener:()=>void):()=>void{
  const update=()=>listener();
  window.addEventListener(EVENT,update);window.addEventListener('storage',update);
  return()=>{window.removeEventListener(EVENT,update);window.removeEventListener('storage',update);};
}
export function getDecorationChoice(style:StyleName):NativeDecorChoice {
  return readDecorChoice(choices(),style,fallback());
}
export function setDecorationChoice(style:StyleName,value:NativeDecorChoice):void{
  if(!isStyleName(style)||!validDecorChoice(value))return;
  sessionChoices=writeDecorChoice(choices(),style,value);
  try{localStorage.setItem(KEY,JSON.stringify(sessionChoices));sessionOnly=false;}catch{sessionOnly=true;}
  window.dispatchEvent(new Event(EVENT));
}
export function useDecorationChoice(style:StyleName):readonly[NativeDecorChoice,(value:NativeDecorChoice)=>void]{
  return [useSyncExternalStore(subscribe,()=>getDecorationChoice(style),()=> 'native' as NativeDecorChoice),value=>setDecorationChoice(style,value)] as const;
}

// Motion speed is a per-style preference, stored locally; malformed entries fall back to 1x.
const SPEED_KEY = 'timor.fx.speedByStyle';
let sessionSpeeds: Partial<Record<StyleName, number>> = {};
function speedMap(): Partial<Record<StyleName, number>> {
  try {
    const raw = localStorage.getItem(SPEED_KEY);
    if (!raw) return sessionSpeeds;
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
    return value as Partial<Record<StyleName, number>>;
  } catch {
    return sessionSpeeds;
  }
}
export function getFxSpeed(style: StyleName): number {
  return themeFxSpeed(speedMap(), style);
}
export function setFxSpeed(style: StyleName, value: number): void {
  if (!isStyleName(style)) return;
  sessionSpeeds = { ...speedMap(), [style]: normalizeFxSpeed(value) };
  try { localStorage.setItem(SPEED_KEY, JSON.stringify(sessionSpeeds)); } catch { /* session-only */ }
  window.dispatchEvent(new Event(EVENT));
}
export function useFxSpeed(style: StyleName): readonly [number, (value: number) => void] {
  return [useSyncExternalStore(subscribe, () => getFxSpeed(style), () => 1),
    (value) => setFxSpeed(style, value)] as const;
}

function motionSnapshot(): boolean {
  return typeof window !== 'undefined' && document.documentElement.dataset.motion !== 'off' && document.documentElement.dataset.holidayMotion !== 'off'
    && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}
function subscribeMotion(listener: () => void): () => void {
  const media = window.matchMedia('(prefers-reduced-motion: reduce)');
  const observer = new MutationObserver(listener);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-motion','data-holiday-motion'] });
  media.addEventListener('change', listener);
  return () => { observer.disconnect(); media.removeEventListener('change', listener); };
}
export function useEffectsMotionAllowed(): boolean {
  return useSyncExternalStore(subscribeMotion, motionSnapshot, () => false);
}

// Optional higher interaction response, local and per-theme; never changes
// global frame budget or resumes background decoration.
const FAST_KEY = 'timor.fx.fastBubblesByStyle';
let sessionFast: Partial<Record<StyleName, boolean>> = {};
let fastSessionOnly = false;
function fastMap(): Partial<Record<StyleName, boolean>> {
  if (fastSessionOnly) return sessionFast;
  try {
    const value: unknown = JSON.parse(localStorage.getItem(FAST_KEY) ?? '{}');
    return value && typeof value === 'object' && !Array.isArray(value) ? value as Partial<Record<StyleName, boolean>> : {};
  } catch { return sessionFast; }
}
export function getFastBubbles(style: StyleName): boolean {
  const values = fastMap();
  return isStyleName(style) && Object.hasOwn(values,style) && values[style] === true;
}
export function setFastBubbles(style: StyleName, value: boolean): void {
  if (!isStyleName(style)) return;
  sessionFast = {...fastMap(), [style]:value === true};
  try { localStorage.setItem(FAST_KEY,JSON.stringify(sessionFast)); fastSessionOnly = false; }
  catch { fastSessionOnly = true; }
  window.dispatchEvent(new Event(EVENT));
}
export function useFastBubbles(style: StyleName): readonly [boolean,(value:boolean)=>void] {
  return [useSyncExternalStore(subscribe,()=>getFastBubbles(style),()=>false),value=>setFastBubbles(style,value)] as const;
}

// Chat background is one global choice; the native live wallpaper remains per theme.
const CHAT_KEY='timor.fx.chatBackground', LIVE_KEY='timor.fx.liveByStyle', CHAT_FAST_KEY='timor.fx.chatFast';
let chatMemory:ChatBackground|undefined, fastMemory:boolean|undefined, liveMemory:unknown={};
function safeRead(key:string):string|null{try{return localStorage.getItem(key);}catch{return null;}}
function safeWrite(key:string,value:string):void{try{localStorage.setItem(key,value);}catch{/* session fallback */}window.dispatchEvent(new Event(EVENT));}
function storedChat(style:StyleName):ChatBackground{
  if(chatMemory)return chatMemory;
  const raw=safeRead(CHAT_KEY);
  const choice=chatBackground(raw,getDecorationChoice(style));return choice==='image'?'none':choice;
}
function storeChat(choice:ChatBackground):void{chatMemory=choice;safeWrite(CHAT_KEY,choice);}
export function useChatBackground(style:StyleName):readonly[ChatBackground,(value:ChatBackground)=>void]{
  const value=useSyncExternalStore(subscribe,()=>storedChat(style),()=> 'none' as ChatBackground);
  return [value,storeChat] as const;
}
function chatFast(style:StyleName):boolean{
  const raw=safeRead(CHAT_FAST_KEY);return fastMemory??(raw===null?getFastBubbles(style):raw==='true');
}
export function useChatFast(style:StyleName):readonly[boolean,(value:boolean)=>void]{
  const value=useSyncExternalStore(subscribe,()=>chatFast(style),()=>false);
  return [value,enabled=>{fastMemory=enabled;safeWrite(CHAT_FAST_KEY,String(enabled));}] as const;
}
let liveSessionOnly=false;
function liveMap():unknown{if(liveSessionOnly)return liveMemory;try{return JSON.parse(safeRead(LIVE_KEY)??'null')??liveMemory;}catch{return liveMemory;}}
export function useLiveWallpaper(style:StyleName):readonly[boolean,(value:boolean)=>void]{
  const value=useSyncExternalStore(subscribe,()=>liveWallpaperEnabled(liveMap(),style,getDecorationChoice(style)),()=>false);
  return [value,enabled=>{liveMemory=writeLiveWallpaper(liveMap(),style,enabled);try{localStorage.setItem(LIVE_KEY,JSON.stringify(liveMemory));liveSessionOnly=false;}catch{liveSessionOnly=true;}window.dispatchEvent(new Event(EVENT));}] as const;
}
// Migration uses the actual loaded provider preference, never a transient initial DOM style.
export function useInitializeChatPreferences(style:StyleName|undefined):void{
  useEffect(()=>{
    if(!style)return;
    if(!safeRead(CHAT_KEY)&&!chatMemory)storeChat(storedChat(style));
    if(safeRead(CHAT_FAST_KEY)===null&&fastMemory===undefined){fastMemory=chatFast(style);safeWrite(CHAT_FAST_KEY,String(fastMemory));}
  },[style]);
}
// A mounted ChatScroll owns the single effect canvas while a conversation is visible.
let chatSurfaces=0;
const CHAT_EVENT='timor:chat-fx-surface';
export function useChatFxSurface():void{
  useEffect(()=>{chatSurfaces++;window.dispatchEvent(new Event(CHAT_EVENT));return()=>{chatSurfaces=Math.max(0,chatSurfaces-1);window.dispatchEvent(new Event(CHAT_EVENT));};},[]);
}
export function useHasChatFxSurface():boolean{
  return useSyncExternalStore(listener=>{window.addEventListener(CHAT_EVENT,listener);return()=>window.removeEventListener(CHAT_EVENT,listener);},()=>chatSurfaces>0,()=>false);
}
export function useCurrentFxStyle():StyleName{
  return useSyncExternalStore(listener=>{
    const observer=new MutationObserver(listener);observer.observe(document.documentElement,{attributes:true,attributeFilter:['data-style']});return()=>observer.disconnect();
  },()=>{const v=document.documentElement.dataset.style;return isStyleName(v)?v:'classic';},()=> 'classic');
}
