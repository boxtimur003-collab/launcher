export interface VoiceHandle {
  mute(on: boolean): void;
  leave(): void;
}
export function joinVoice(opts: {
  D: object;
  db: object;
  room: string;
  me: string;
  name: string;
  ice: object[];
}): Promise<VoiceHandle>;
