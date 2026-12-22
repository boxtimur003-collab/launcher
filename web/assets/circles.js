// Видеокружки в чате зала: тот же формат, что и в личных чатах ([[file:id:circle:имя]], файл в files/{id}).
const MARK=/^\[\[file:([\w-]+):circle:[^\]]*\]\]$/;
let current=null;
export const stopCircle=cancel=>current?.stop(cancel);
export const cancelCircle=()=>stopCircle(true);
export function renderCircle(text,box,D,db){
  const id=MARK.exec(text||'')?.[1];if(!id)return false;
  const b=document.createElement('button'),v=document.createElement('video');
  b.type='button';b.className='circle';b.textContent='▶';b.setAttribute('aria-label','Видеокружок');
  v.playsInline=true;v.onended=()=>b.classList.remove('playing');v.onpause=v.onended;v.onplay=()=>b.classList.add('playing');
  let loading=false;
  b.onclick=async()=>{
    if(v.src){if(v.paused)void v.play();else v.pause();return}
    if(loading)return;loading=true;b.textContent='…';
    try{
      const data=(await D.get(D.ref(db,'files/'+id+'/data'))).val();
      if(!/^data:video\//.test(data))throw Error();
      v.src=data.replace(/^data:([^;,]*)[^]*?;base64,/,'data:$1;base64,');
      b.replaceChildren(v);await v.play().catch(()=>{});
    }catch{b.textContent='✕'}finally{loading=false}
  };
  box.append(b);return true;
}
export async function recordCircle({D,db,panel,preview,send,fail}){
  if(current)return;
  const job={cancel:false,stop(c){this.cancel=c}};current=job;
  let stream;
  const done=()=>{stream?.getTracks().forEach(t=>t.stop());preview.srcObject=null;panel.hidden=true;if(current===job)current=null};
  try{
    stream=await navigator.mediaDevices.getUserMedia({audio:true,video:{facingMode:'user',width:{ideal:360},height:{ideal:360}}});
    if(job.cancel)return done();
    const mime=['video/webm;codecs=vp8,opus','video/webm','video/mp4'].find(m=>MediaRecorder.isTypeSupported(m));
    const rec=new MediaRecorder(stream,{...(mime?{mimeType:mime}:{}),videoBitsPerSecond:350000,audioBitsPerSecond:24000}),chunks=[],start=Date.now();
    rec.ondataavailable=e=>e.data.size&&chunks.push(e.data);
    const timer=setTimeout(()=>job.stop(false),45000);
    job.stop=c=>{job.cancel=c;if(rec.state!=='inactive')rec.stop()};
    rec.onstop=async()=>{
      clearTimeout(timer);done();
      if(job.cancel||Date.now()-start<700)return;
      try{
        const blob=new Blob(chunks,{type:rec.mimeType||mime});
        if(!blob.size||blob.size>3*1024*1024)throw Error();
        const data=await new Promise((ok,no)=>{const r=new FileReader();r.onload=()=>ok(r.result);r.onerror=no;r.readAsDataURL(blob)});
        const node=D.push(D.ref(db,'files'));await D.set(node,{data});
        await send('[[file:'+node.key+':circle:circle]]');
      }catch{fail('Не удалось отправить кружок.')}
    };
    preview.srcObject=stream;panel.hidden=false;rec.start(500);
  }catch{done();fail('Нет доступа к камере или микрофону.')}
}
