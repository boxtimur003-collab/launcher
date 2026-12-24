export interface AdminAccount {uid:string;email:string;name:string;verified:boolean;disabled:boolean;registered:string;lastSignIn:string;protected:boolean;provider:string}
interface AdminUser {uid:string;email:string|null;emailVerified:boolean;getIdToken(forceRefresh?:boolean):Promise<string>}
export function accountCall(user:AdminUser,data:{action:'list';pageToken?:string|null},D:object,db:object,options?:{getOAuthToken?():Promise<string>;getProfileName?(uid:string):Promise<string|undefined>}):Promise<{accounts:AdminAccount[];nextPageToken:string|null}>;
export function accountCall(user:AdminUser,data:{action:'delete';uid:string;confirmUid:string},D:object,db:object):Promise<{deleted:boolean;uid:string}>;
export function isAccountOwner(user:unknown):user is AdminUser;
export function accountErrorMessage(error:unknown,operation?:'list'|'delete'):string;
