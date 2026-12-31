import type {Loader} from './types';

export type InstanceLoaderResult = {
  loader: Loader;
  mc: string;
  status: 'loading' | 'ready' | 'error';
  versions: string[];
  selected: string;
  error: string;
};

type SavedLoader = {loader: Loader; mcVersion: string; loaderVersion?: string | null};

/** A changed loader/Minecraft pair may only save an actual result for that exact pair.
 * Existing saved pairs can still be renamed offline without altering the loader version. */
export function deriveInstanceLoaderSelection(saved:SavedLoader,loader:Loader,mc:string,result:InstanceLoaderResult|null){
  const originalLoaderVersion=loader!=='vanilla'&&loader===saved.loader&&mc===saved.mcVersion
    ? (saved.loaderVersion??'') : '';
  const currentLoader=loader!=='vanilla'&&result?.loader===loader&&result.mc===mc?result:null;
  const loadingLoader=loader!=='vanilla'&&(!currentLoader||currentLoader.status==='loading');
  const loaderVersions=currentLoader?.status==='ready'?currentLoader.versions:[];
  const loaderVersion=currentLoader?.status==='ready'?currentLoader.selected:originalLoaderVersion;
  const loaderValid=loader==='vanilla'||(!!loaderVersion&&
    (loaderVersion===originalLoaderVersion||(currentLoader?.status==='ready'&&loaderVersions.includes(loaderVersion))));
  return {originalLoaderVersion,currentLoader,loadingLoader,loaderVersions,loaderVersion,loaderValid};
}
