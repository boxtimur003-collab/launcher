export type RecordingKind = 'voice' | 'circle';
export const RECORD_HOLD_MS = 280;

const EMOJI_CLUSTER = /(?:\p{Regional_Indicator}{2}|[0-9#*]\ufe0f?\u20e3|\p{Extended_Pictographic}\ufe0f?\p{Emoji_Modifier}?(?:\u200d\p{Extended_Pictographic}\ufe0f?\p{Emoji_Modifier}?)*)/gu;
export function isEmojiMessage(text: string): boolean {
  const clusters = text.trim().match(EMOJI_CLUSTER);
  return !!clusters && clusters.length <= 3 && !text.replace(EMOJI_CLUSTER, '').trim();
}

export const switchRecordingKind = (kind: RecordingKind): RecordingKind => kind === 'voice' ? 'circle' : 'voice';

/** Positive dx/dy are movement left/up. Horizontal cancellation wins at a diagonal threshold. */
export const recordDrag = (dx: number, dy: number): 'cancel' | 'lock' | 'hold' =>
  dx > 80 ? 'cancel' : dy > 64 ? 'lock' : 'hold';

/** No recorder before the hold threshold; a quick stationary tap switches modes. */
export const releaseRecording = (started: boolean, locked: boolean): 'toggle' | 'send' | 'keep' | 'cancel' =>
  started ? locked ? 'keep' : 'send' : locked ? 'cancel' : 'toggle';
