export function mediaServers(urls: string[]): string[];
export function cleanLink(text: string): string;
export function mountLibrary(options: {root: HTMLElement; auth: import('firebase/auth').Auth; turnUrls(): Promise<string[]>; play(url: string): void; removed(url: string): void; note(text: string): void}): () => void;
