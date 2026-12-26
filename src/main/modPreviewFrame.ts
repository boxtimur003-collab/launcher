import fs from 'node:fs/promises';
import path from 'node:path';

const HEADER = 36;
const GEN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
/** One active operation and one coalesced latest operation, with deletion taking priority. */
export function modPreviewFrame(dir: string): (input: Uint8Array) => Promise<boolean> {
  const file = path.join(dir, 'frame-v2.bin'), tmp = path.join(dir, 'frame-v2.tmp');
  // Lazy cleanup starts with the first owned renderer publish, not on module import.
  // Reject symlink/reparse redirects; do not recursively remove anything.
  const canonical=(p:string)=>process.platform==='win32'?path.resolve(p).toLowerCase():path.resolve(p);
  async function ordinaryRoot():Promise<void>{
    const parent=path.dirname(dir);
    if(canonical(await fs.realpath(parent))!==canonical(parent))throw Error('preview parent redirected');
    const existing=await fs.lstat(dir).catch((e:NodeJS.ErrnoException)=>{if(e.code==='ENOENT')return null;throw e;});
    if(!existing)await fs.mkdir(dir);
    const stat=await fs.lstat(dir);
    if(!stat.isDirectory()||stat.isSymbolicLink()||canonical(await fs.realpath(dir))!==canonical(dir))throw Error('preview root redirected');
  }
  let clean:Promise<void>|null=null;
  async function ownedCleanup():Promise<void>{
    await ordinaryRoot();
    // A temporary startup deletion error must not poison future preview writes. Wait for every
    // exact deletion to settle before allowing the serial queue to retry, so no old cleanup can
    // race a successfully written new frame. Revalidate the ordinary root on each owned publish.
    if(!clean)clean=Promise.allSettled([file,tmp,path.join(dir,'frame.bin')].map((p)=>fs.rm(p,{force:true}))).then(results=>{
      const failure=results.find((r):r is PromiseRejectedResult=>r.status==='rejected');
      if(failure)throw failure.reason;
    });
    const attempt=clean;
    try{await attempt;}catch(error){if(clean===attempt)clean=null;throw error;}
  }
  type Job={bytes:Uint8Array;resolve:(ok:boolean)=>void};
  let active=false, waiting:Job|null=null;
  async function run(job:Job):Promise<void>{
    active=true;
    try {
      await ownedCleanup();
      if (!job.bytes.length) { await fs.rm(file,{force:true}); job.resolve(true); }
      else {
        await ordinaryRoot();
        await fs.rm(tmp,{force:true});
        try { await fs.writeFile(tmp,job.bytes,{mode:0o600,flag:'wx'}); await fs.rename(tmp,file); job.resolve(true); }
        finally { await fs.rm(tmp,{force:true}); }
      }
    } catch { job.resolve(false); }
    finally { active=false;const next=waiting;waiting=null;if(next)void run(next); }
  }
  return (input)=>{
    const w=input[HEADER]??0,h=input[HEADER+1]??0;
    if(input.length&&(!w||!h||w>160||h>90||input.length!==HEADER+2+w*h*3||!GEN.test(Buffer.from(input.subarray(0,HEADER)).toString('ascii'))))return Promise.resolve(false);
    if(input.length&&waiting&&!waiting.bytes.length)return Promise.resolve(false);
    return new Promise<boolean>((resolve)=>{const job={bytes:Uint8Array.from(input),resolve};if(!active){void run(job);return}waiting?.resolve(false);waiting=job;});
  };
}
