/** QA-only type interface copied from ordinary updateCleanup.ts. No updater runtime. */
export interface NativeCleanupFile {path:string;fingerprint:string;size:number}
export interface CleanupHandleOps {
 inspect(paths:readonly string[]):Promise<(NativeCleanupFile|null)[]>;
 remove(files:readonly NativeCleanupFile[]):Promise<boolean[]>;
}
