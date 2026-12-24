export interface Video {
  kind: 'youtube' | 'rutube' | 'reddit' | 'file' | 'vk';
  src: string;
}
export function parseVideo(link: string): Video | null;
export function safeTime(value: number): number;
export function clampTime(time: number, length: number): number;
export function atVideoEnd(time:number,length:number):boolean;
export function targetTime(state: {playing: boolean;pos: number;at: number},now: number,offset?: number,length?: number): number;
export interface Player {
  time(): number; length(): number; ready(): boolean; paused(): boolean; ad?(): boolean; ongoing?(): boolean;
  play(): void; pause(): void; seek(time: number): void; destroy(): void; busy?(): boolean; volume?(x: number): void;
}
export function mountPlayer(container: HTMLElement, video: Video, onError?: (note: string)=>void): Player;
