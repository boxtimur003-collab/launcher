export function parseInvite(text:string):{room:string;ticket:string;link:string}|null;
export function changeInvite(D:object,db:object,room:string,uid:string,title:string,revoke:boolean,send:(text:string)=>Promise<unknown>):Promise<void>;
