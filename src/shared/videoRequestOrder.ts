/** Ordinary single-video capture: new requests invalidate pending captures. Native
 * track/transport commits are serialized so a slow previous update cannot overwrite a newer one. */
export class VideoRequestOrder {
 private revision=0;
 private tail:Promise<void>=Promise.resolve();
 begin():()=>boolean{const id=++this.revision;return()=>this.revision===id;}
 invalidate():void{this.revision++;}
 serialize(job:()=>Promise<void>):Promise<void>{
  const next=this.tail.then(job);this.tail=next.catch(()=>undefined);return next;
 }
}
