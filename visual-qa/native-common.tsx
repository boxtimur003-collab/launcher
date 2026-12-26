import {useChatBackground,useChatFast,useFxEconomy,useCurrentFxStyle,useFxSpeed,useLiveWallpaper,useEffectsMotionAllowed} from '../src/renderer/bubblePreference';
import {ChatScroll} from '../src/renderer/components/ChatScroll';
export function NativeState(){
 const style=useCurrentFxStyle(),[wall]=useChatBackground(style),[fast]=useChatFast(style),[economy]=useFxEconomy(),[speed]=useFxSpeed(style),[live]=useLiveWallpaper(style),motion=useEffectsMotionAllowed();
 return <p className="qa-state" aria-label="Состояние локальной QA-выборки">Тема: {style} · фон: {wall} · быстрые: {fast?'вкл':'выкл'} · экономия: {economy?'вкл':'авто'} · live: {live?'вкл':'выкл'} · движение: {motion?'вкл':'выкл'} · {speed.toFixed(1)}×</p>;
}
export function NativeChat({mobile=false}:{mobile?:boolean}){
 return <section className={mobile?'qa-chat-area':'chat card tg-chat-panel'} aria-label="Исключительно тестовый чат">
  {mobile?<NativeState/>:<header className="chat-head tg-chat-head"><div className="chat-title"><b>Локальный тестовый чат</b><NativeState/></div></header>}
  <ChatScroll className={mobile?'scroll mobile-chat':'chat-list'} chatKey="qa-conversation" mine={false}>
   <div className={mobile?'msg':'chat-row'}><div className={mobile?'msg-col':'bubble'}>{mobile?<div className="bubble">Локальная тестовая переписка · не аккаунт</div>:'Локальная тестовая переписка · не аккаунт'}</div></div>
   <div className={mobile?'msg mine':'chat-row'}><div className={mobile?'msg-col':'bubble mine'}>{mobile?<div className="bubble mine">Фон должен сохраниться при смене темы.</div>:'Фон должен сохраниться при смене темы.'}</div></div>
  </ChatScroll>
  {!mobile&&<div className="composer"><span className="muted">Синтетическое поле ввода · отправка недоступна</span></div>}
 </section>;
}
