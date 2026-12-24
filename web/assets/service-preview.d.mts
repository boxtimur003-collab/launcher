export const SERVICE_PREVIEW_KEY:string;
export const SERVICE_PREVIEW_LABEL:string;
export const SERVICE_PREVIEW_HINT:string;
export const SERVICE_PREVIEW_ICONS:readonly Readonly<{id:string;name:string;mark?:string;path?:string}>[];
export function servicePreviewEnabled():boolean;
export function setServicePreviewEnabled(enabled:boolean):void;
export function subscribeServicePreview(listener:()=>void):()=>void;
export function unavailableServiceLabel(name:string):string;
export function bindServicePreviewWheel(node:HTMLElement|null):()=>void;
