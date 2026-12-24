/** Shared attachment marker and preview geometry; no message contents or media are fetched here. */
export type AttachmentKind='voice'|'circle'|'media'|'file';
export interface AttachmentMarker {id:string;kind:AttachmentKind;name:string}
const MARK=/^\[\[file:([\w-]+):(voice|circle|media|file):([^\]]*)\]\]$/;
export function parseAttachmentMarker(text:string):AttachmentMarker|null{
 const m=MARK.exec(text);return m?{id:m[1]!,kind:m[2] as AttachmentKind,name:m[3]!}:null;
}
/** Preserve the existing sticker convention and its smaller preview. */
export function isAttachmentSticker(marker:AttachmentMarker|null):boolean{
 return marker?.kind==='media'&&(/\.webp$/i.test(marker.name)||/(?:sticker|стикер).*\.png$/iu.test(marker.name));
}
export interface PreviewSize {width:number;height:number}
/** Constrain BOTH intrinsic dimensions first, never upscale; CSS then scales to chat width.
 * An explicit width avoids shrink-to-fit's percentage/max-height feedback on tall images/video.
 */
export function attachmentPreviewSize(width:number,height:number,sticker=false):PreviewSize{
 const cap=sticker?176:320;
 if(!Number.isFinite(width)||!Number.isFinite(height)||width<=0||height<=0)return sticker?{width:176,height:132}:{width:240,height:160};
 const scale=Math.min(1,cap/width,cap/height);
 return {width:Math.max(1,Math.round(width*scale)),height:Math.max(1,Math.round(height*scale))};
}
export function attachmentBubbleClass(marker:AttachmentMarker|null):string{
 return marker?.kind==='media'?' attachment-bubble attachment-media':marker?.kind==='file'?' attachment-bubble attachment-file':'';
}
