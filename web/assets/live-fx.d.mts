export type ParticleKind = 'leaves' | 'petals' | 'snow' | 'bubbles';
export interface Particle {
  x: number; y: number; vx: number; vy: number; size: number; angle: number; turn: number;
  phase: number; flutter: number; alpha: number; variant: number;
  reactionX?: number; reactionY?: number; evadeCooldown?: number; evadeUntil?: number; squash?: number;
}
export interface Pop {
  x: number; y: number; size: number; elapsed: number;
  drops: { angle: number; speed: number; radius: number }[];
}
export interface BubblePalette { shades: readonly string[]; edge: string; highlight: string; popRing: string; popFill: string }
export function resolveBubblePalette(theme?: string, light?: boolean, accent?: string): BubblePalette;
export function makeThemeSprites(kind: ParticleKind, light?: boolean, bubblePalette?: BubblePalette): HTMLCanvasElement[];
export function normalizeFxSpeed(value: unknown): number;
export function themeFxSpeed(speeds: unknown, theme: string): number;
export function particleCount(kind: ParticleKind, w: number, h: number): number;
export function particleDpr(w: number, h: number, dpr?: number): number;
export function spawnParticle(kind: ParticleKind, w: number, h: number, anywhere?: boolean, rnd?: () => number): Particle;
export function scaleParticle(p: Particle, factor: number, height: number, anywhere: boolean): void;
export function moveParticle(p: Particle, dt: number): void;
export function resetBubbleMotion(particles: Particle[]): void;
export function reactBubblesToPointer(particles: Particle[], x: number, y: number, previousX?: number, previousY?: number, fast?: boolean, now?: number): void;
export function moveBubbles(particles: Particle[], motionDt: number, realDt?: number, pointerX?: number, pointerY?: number, fast?: boolean, now?: number): void;
export function particleOutside(p: Particle, w: number, h: number): boolean;
export function paintParticle(ctx: CanvasRenderingContext2D, p: Particle, sprites: HTMLCanvasElement[], kind: ParticleKind): void;
export function hitBubble(particles: Particle[], x: number, y: number): number;
export function bubblePop(p: Particle, rnd?: () => number): Pop;
export function paintPop(ctx: CanvasRenderingContext2D, pop: Pop, dt: number, light?: boolean, bubblePalette?: BubblePalette): boolean;
export function isFreePointerTarget(target: EventTarget | null): boolean;

export function bindBubblePointer(win: Window, doc: Document, callbacks: {active():boolean; point(x:number,y:number,previousX:number,previousY:number):void; clear():void; hit(x:number,y:number):Particle|null|undefined; pop(particle:Particle):void}):()=>void;
