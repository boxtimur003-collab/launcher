export function mediaServers(urls: string[]): string[];
export function cleanLink(text: string): string;
export function mountLibrary(options: {root: HTMLElement; auth: import('firebase/auth').Auth; turnUrls(): Promise<string[]>; play(url: string): void; removed(url: string): void; canDelete?(url: string): Promise<boolean>; ownerSecret?(): Promise<string>; scope?:string; playlistRoot?: HTMLElement|null; loadPlaylistConfig?():Promise<unknown>; savePlaylistConfig?(config:unknown):Promise<void>; note(text: string): void}): () => void;
