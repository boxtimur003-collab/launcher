export function swapTiles(order:string[],from:string,to:string):string[];
export type CallRect={x:number;y:number;w:number;h:number};
export function layoutTiles(ids:string[],width:number,height:number,featured?:string|null,share?:number):{rects:Record<string,CallRect>;wide:boolean};
export function attachCallLayout(root:HTMLElement):()=>void;
