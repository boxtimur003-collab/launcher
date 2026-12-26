import {
  TEMP_OWNER_DIAGNOSTIC_ENABLED, TEMP_PERMIT_ID, TEMP_PERMIT_EXPIRES_AT,
  DIAGNOSTIC_ORIGIN, DIAGNOSTIC_PATH, DIAGNOSTIC_SW_PROTOCOL, diagnosticRouteFocused,
} from './routePolicy';
const LIMIT = 512, MAX_WINDOW_MS = 15 * 60 * 1000;
const unavailable = () => Error('temporary diagnostic unavailable');
const exact = (v: unknown, keys: string[]): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v) && Reflect.ownKeys(v).length === keys.length &&
  keys.every(k => { const d = Object.getOwnPropertyDescriptor(v, k); return !!d && d.enumerable && Object.hasOwn(d, 'value'); });
function abortable<T>(operation: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) return Promise.reject(unavailable());
  return new Promise<T>((resolve, reject) => {
    const abort = () => reject(unavailable());
    signal.addEventListener('abort', abort, { once: true });
    operation.then(resolve, reject).finally(() => signal.removeEventListener('abort', abort));
  });
}
type PermitPorts = {
  id: string | null;
  expiresAt: number | null;
  now(): number;
  focused(): boolean;
  swCurrent(): object | null;
  swActivated(controller: object): boolean;
  acknowledge(controller: object, signal: AbortSignal): Promise<unknown>;
  nonce(): string;
  fetchImpl: typeof fetch;
};
async function readPermit(r: Response, endpoint: string, signal: AbortSignal): Promise<unknown> {
  const size = r.headers.get('content-length');
  if (r.status !== 200 || r.redirected || r.url !== endpoint || !/^application\/json(?:;|$)/i.test(r.headers.get('content-type') ?? '') ||
    !/\bno-store\b/i.test(r.headers.get('cache-control') ?? '') ||
    (size !== null && (!/^\d+$/.test(size) || Number(size) > LIMIT))) throw unavailable();
  const reader = r.body?.getReader();
  if (!reader) throw unavailable();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let count = 0, text = '';
  try {
    for (;;) {
      const {done,value}=await abortable(reader.read(),signal);
      if (done) break;
      count+=value.length;
      if (count>LIMIT) throw unavailable();
      text+=decoder.decode(value,{stream:true});
    }
    text+=decoder.decode();
    // Exact canonical marker serialization; no duplicate/extra JSON keys.
    // Marker is intentionally public, fixed and not an authentication grant.
    const parsed: unknown = JSON.parse(text);
    if (!exact(parsed, ['v','enabled','id','expiresAt']) || text.trim()!==JSON.stringify(parsed)) throw unavailable();
    return parsed;
  } finally { void reader.cancel().catch(()=>undefined); try { reader.releaseLock(); } catch { /* no retained body */ } }
}
async function check(p: PermitPorts, external: AbortSignal): Promise<boolean> {
  try {
    const at = p.now(), deadline = p.expiresAt, id = p.id;
    if (!p.focused() || external.aborted || typeof id!=='string' || !/^[a-f0-9]{32}$/.test(id) ||
      !Number.isSafeInteger(at) || typeof deadline!=='number' || !Number.isSafeInteger(deadline) ||
      deadline<=at || deadline-at>MAX_WINDOW_MS) return false;
    const signal=AbortSignal.any([external,AbortSignal.timeout(2000)]),controller=p.swCurrent();
    if (!controller || !p.swActivated(controller)) return false;
    const ack=await abortable(p.acknowledge(controller,signal),signal);
    if (!exact(ack,['protocol']) || ack.protocol!==DIAGNOSTIC_SW_PROTOCOL || p.swCurrent()!==controller || !p.swActivated(controller) || !p.focused() || signal.aborted) return false;
    const nonce=p.nonce();
    if (!/^[a-f0-9-]{36}$/.test(nonce)) return false;
    const endpoint=DIAGNOSTIC_ORIGIN+DIAGNOSTIC_PATH+'permit.json?fresh='+nonce;
    // The verified controller bypasses exactly this subtree. No old SW
    // cache fallback and no marker cached. Fresh marker required every click.
    const response=await abortable(p.fetchImpl(endpoint,{method:'GET',credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',signal}),signal);
    const v=await readPermit(response,endpoint,signal),now=p.now();
    return exact(v,['v','enabled','id','expiresAt']) && v.v===1 && v.enabled===true && v.id===id &&
      v.expiresAt===deadline && Number.isSafeInteger(now) && now>=at && now<deadline &&
      p.focused() && p.swCurrent()===controller && p.swActivated(controller) && !signal.aborted;
  } catch { return false; }
}
function acknowledge(controller: ServiceWorker, signal: AbortSignal): Promise<unknown> {
  if (signal.aborted) return Promise.reject(unavailable());
  const channel=new MessageChannel();
  return new Promise((resolve,reject)=>{
    const close=()=>{channel.port1.close();signal.removeEventListener('abort',abort);};
    const abort=()=>{close();reject(unavailable());};
    channel.port1.onmessage=e=>{close();resolve(e.data);};
    channel.port1.onmessageerror=abort;
    signal.addEventListener('abort',abort,{once:true});
    try{controller.postMessage({protocol:DIAGNOSTIC_SW_PROTOCOL},[channel.port2]);}catch{abort();}
  });
}
export function checkTemporaryPermit(signal: AbortSignal): Promise<boolean> {
  if (!TEMP_OWNER_DIAGNOSTIC_ENABLED || !TEMP_PERMIT_ID || !TEMP_PERMIT_EXPIRES_AT) return Promise.resolve(false);
  return check({id:TEMP_PERMIT_ID,expiresAt:TEMP_PERMIT_EXPIRES_AT,now:Date.now,focused:diagnosticRouteFocused,
    swCurrent:()=>navigator.serviceWorker?.controller??null,
    swActivated:c=>(c as ServiceWorker).state==='activated',
    acknowledge:(c,s)=>acknowledge(c as ServiceWorker,s),nonce:()=>crypto.randomUUID(),fetchImpl:window.fetch.bind(window)},signal);
}
export function checkTemporaryPermitFixture(ports: PermitPorts, signal: AbortSignal) {
  if (ports.fetchImpl===globalThis.fetch) return Promise.resolve(false);
  return check(ports,signal);
}
