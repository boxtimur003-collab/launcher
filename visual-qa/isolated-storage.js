// The fixture never reads/writes actual app keys. All persisted QA choices are
// namespaced under an isolated prefix; only synthetic state may be stored.
const prefix='timor.visual-qa.20261226.'+(location.pathname.split('/').pop()||'fixture')+':';
for(const property of ['localStorage','sessionStorage']){
  const native=window[property],own=()=>Array.from({length:native.length},(_,i)=>native.key(i)).filter(k=>k?.startsWith(prefix));
  const fixture={
    getItem:key=>native.getItem(prefix+key),
    setItem:(key,value)=>native.setItem(prefix+key,String(value)),
    removeItem:key=>native.removeItem(prefix+key),
    clear:()=>own().forEach(k=>native.removeItem(k)),
    key:i=>own()[i]?.slice(prefix.length)??null,
    get length(){return own().length;},
  };
  Object.defineProperty(window,property,{value:fixture,configurable:true});
}
