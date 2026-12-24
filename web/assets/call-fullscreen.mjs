/** Own only a fullscreen session started by this call UI. Media/session state is untouched. */
const owners=new WeakMap();
export function createCallFullscreen(doc,onChange=()=>{},onError=()=>{}){
  const root=doc.documentElement,owner={};
  let pending=false,disposed=false;
  const isOwner=()=>owners.get(doc)===owner;
  const release=()=>{
    if(!isOwner())return;
    owners.delete(doc);
    delete root.dataset.callFullscreen;
  };
  const sync=()=>{
    if(isOwner()&&doc.fullscreenElement!==root&&!pending)release();
    const active=isOwner()&&doc.fullscreenElement===root&&!disposed;
    if(active)root.dataset.callFullscreen='on';
    if(!disposed)onChange(active);
  };
  doc.addEventListener('fullscreenchange',sync);
  const close=async()=>{
    if(isOwner()&&doc.fullscreenElement===root){
      try{await doc.exitFullscreen();}catch{
        if(!disposed&&doc.fullscreenElement===root){onError();sync();return;}
      }
    }
    release();sync();
  };
  return {
    async toggle(){
      if(disposed||pending)return;
      if(isOwner()&&doc.fullscreenElement===root){await close();return;}
      if(owners.has(doc)||doc.fullscreenElement||typeof root.requestFullscreen!=='function'){onError();return;}
      pending=true;owners.set(doc,owner);
      try{
        await root.requestFullscreen();
        pending=false;
        if(disposed)await close();else sync();
      }catch{pending=false;release();sync();if(!disposed)onError();}
    },
    dispose(){
      if(disposed)return;disposed=true;
      doc.removeEventListener('fullscreenchange',sync);
      if(isOwner())delete root.dataset.callFullscreen;
      if(!pending)void close();
    },
  };
}
