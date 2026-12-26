import { useEffect, useSyncExternalStore } from 'react';
import { isStyleName } from '../shared/styles';
import type { StyleName } from '../shared/types';
import {nativeLegacyDecoration,readDecorChoice,validDecorChoice,writeDecorChoice,CHAT_BACKGROUND_CHOICES,chatBackground,liveWallpaperEnabled,writeLiveWallpaper,createLocalDecorValue,type ChatBackground,type NativeDecorChoice} from '../../web/assets/decor-preferences.mjs';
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
const speedValue=createLocalDecorValue<Partial<Record<StyleName,number>>>(()=>localStorage,SPEED_KEY,raw=>{
  if(raw===null)return undefined;
  try{
    const value:unknown=JSON.parse(raw);
    if(!value||typeof value!=='object'||Array.isArray(value))return undefined;
    const clean:Partial<Record<StyleName,number>>={};
    for(const [key,n] of Object.entries(value)){
      if(isStyleName(key)&&typeof n==='number'&&Number.isFinite(n))clean[key]=normalizeFxSpeed(n);
    }
    return clean;
  }catch{return undefined;}
},JSON.stringify);
function speedMap():Partial<Record<StyleName,number>>{return speedValue.get({});}
export function getFxSpeed(style: StyleName): number {
  return themeFxSpeed(speedMap(), style);
}
export function setFxSpeed(style: StyleName, value: number): void {
  if (!isStyleName(style)) return;
  speedValue.set({...speedMap(),[style]:normalizeFxSpeed(value)});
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
const chatValue=createLocalDecorValue<ChatBackground>(()=>localStorage,CHAT_KEY,raw=>
  CHAT_BACKGROUND_CHOICES.includes(raw as ChatBackground)?raw as ChatBackground:undefined,value=>value);
const chatFastValue=createLocalDecorValue<boolean>(()=>localStorage,CHAT_FAST_KEY,raw=>
  raw==='true'?true:raw==='false'?false:undefined,String);
const liveValue=createLocalDecorValue<Partial<Record<string,boolean>>>(()=>localStorage,LIVE_KEY,raw=>{
  if(raw===null)return undefined;
  try{
    const parsed:unknown=JSON.parse(raw);
    return parsed&&typeof parsed==='object'&&!Array.isArray(parsed)?writeLiveWallpaper(parsed,null,null):undefined;
  }catch{return undefined;}
},value=>JSON.stringify(value));
function notifyPreference():void{window.dispatchEvent(new Event(EVENT));}
// The economy preference only adjusts decoration rendering; calls and game activity are independent.
const economyValue=createLocalDecorValue<boolean>(()=>localStorage,'timor.fx.economy',raw=>
  raw==='true'?true:raw==='false'?false:undefined,String);
export function useFxEconomy():readonly[boolean,(value:boolean)=>void]{
  const value=useSyncExternalStore(subscribe,()=>economyValue.get(false),()=>false);
  return [value,enabled=>{economyValue.set(enabled===true);notifyPreference();}] as const;
}
function legacyChat(style:StyleName):ChatBackground{
  const choice=chatBackground(undefined,getDecorationChoice(style));return choice==='image'?'none':choice;
}
function storedChat(style:StyleName):ChatBackground{return chatValue.get(legacyChat(style));}
function storeChat(choice:ChatBackground):void{
  if(!CHAT_BACKGROUND_CHOICES.includes(choice))return;
  chatValue.set(choice);notifyPreference();
}
export function useChatBackground(style:StyleName):readonly[ChatBackground,(value:ChatBackground)=>void]{
  const value=useSyncExternalStore(subscribe,()=>storedChat(style),()=> 'none' as ChatBackground);
  return [value,storeChat] as const;
}
function chatFast(style:StyleName):boolean{return chatFastValue.get(getFastBubbles(style));}
export function useChatFast(style:StyleName):readonly[boolean,(value:boolean)=>void]{
  const value=useSyncExternalStore(subscribe,()=>chatFast(style),()=>false);
  return [value,enabled=>{chatFastValue.set(enabled===true);notifyPreference();}] as const;
}
function liveMap():unknown{return liveValue.get({});}
export function useLiveWallpaper(style:StyleName):readonly[boolean,(value:boolean)=>void]{
  const value=useSyncExternalStore(subscribe,()=>liveWallpaperEnabled(liveMap(),style,getDecorationChoice(style)),()=>false);
  return [value,enabled=>{liveValue.set(writeLiveWallpaper(liveMap(),style,enabled));notifyPreference();}] as const;
}
// Migration uses the actual loaded provider preference, never a transient initial DOM style.
// Malformed legacy values migrate once as well; future theme switches cannot reselect chat background.
export function useInitializeChatPreferences(style:StyleName|undefined):void{
  useEffect(()=>{
    if(!style)return;
    const chatChanged=chatValue.ensure(legacyChat(style));
    const fastChanged=chatFastValue.ensure(getFastBubbles(style));
    if(chatChanged||fastChanged)notifyPreference();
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
