export type OrdinaryMediaOwner={uid?:string;email?:string|null;emailVerified?:boolean}|null|undefined;
export type OrdinaryMediaTarget={uid:string;protected:boolean;disabled:boolean}|null|undefined;
export const MEDIA_ADMIN_LABELS:readonly string[];
export const MEDIA_ADMIN_WAITING:string;
export function ordinaryMediaAdminOwner(user:OrdinaryMediaOwner):boolean;
export function ordinaryMediaTargetEligible(user:OrdinaryMediaOwner,target:OrdinaryMediaTarget):boolean;
