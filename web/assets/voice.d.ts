export interface VoiceHandle {
  mute(on: boolean): void;
  resume(): void;
  setVolume(value: number): void;
  leave(): void;
}
export interface VoiceMember { name: string; sid: string; muted?: boolean; speaking?: boolean }
export function normalizeVoiceVolume(value: unknown): number;
export function loadVoiceVolume(): number;
export function saveVoiceVolume(value: number): number;
export function normalizeVoiceRoster(value: unknown): Record<string, VoiceMember>;
export function joinVoice(opts: {
  D: object;
  db: object;
  room: string;
  me: string;
  name: string;
  ice: object[];
  onClose?: () => void;
}): Promise<VoiceHandle>;
