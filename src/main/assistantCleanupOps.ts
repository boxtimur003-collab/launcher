import type {CleanupHandleOps} from './updateCleanup';
/** The ordinary build's updater cleanup uses a different Windows component.
 * Never call it with assistant file paths. A separately reviewed, build-pinned
 * native handle adapter must replace this inert adapter before activation. */
export const assistantCleanupOps:CleanupHandleOps={
 async inspect(paths){return paths.map(()=>null);},
 async remove(files){return files.map(()=>false);},
};
