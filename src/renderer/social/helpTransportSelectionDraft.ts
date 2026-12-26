/** Pure dormant guidance dialect selection. No Firebase, auth, network or
 * route initialization. An explicit private request never downgrades. */
import type { GuidanceClient } from './helpGuidance';
import type { PrivateOwnGuidanceBoundary } from './helpPrivateGuidanceBoundaryDraft';
export type OwnGuidanceTransport = 'legacy' | 'private';
type Ports = {
  connectLegacy(uid: string): Promise<GuidanceClient | null>;
  stopLegacy(): void;
  createPrivate(): PrivateOwnGuidanceBoundary | null;
};
export function createOwnGuidanceTransportSelection(ports: Ports) {
  let privateSelected = false, faulted = false, generation = 0;
  let privateBoundary: PrivateOwnGuidanceBoundary | null = null;
  const closePrivate = () => {
    const b = privateBoundary; privateBoundary = null;
    try { b?.stopBeforeAuthChange(); } catch { faulted = true; }
  };
  const closeLegacy = () => {
    try { ports.stopLegacy(); } catch { faulted = true; }
  };
  const stop = () => {
    generation++; privateSelected = false;
    closePrivate(); closeLegacy();
  };
  return Object.freeze({
    legacyAllowed: () => !privateSelected && !faulted,
    stop,
    async connect(uid: string, transport: OwnGuidanceTransport = 'legacy'): Promise<GuidanceClient | null> {
      // Runtime check: unexpected JS values cannot default to legacy.
      if (faulted || (transport !== 'legacy' && transport !== 'private')) return null;
      if (transport === 'legacy') {
        if (privateSelected) return null;
        const epoch = generation;
        try {
          const c = await ports.connectLegacy(uid);
          if (privateSelected || epoch !== generation) { try { c?.close(); } catch { faulted = true; } return null; }
          return c;
        } catch { return null; }
      }
      // Latch before closing anything or awaiting: failure/disabled private
      // setup must not make an old/default legacy path available.
      privateSelected = true;
      const epoch = ++generation;
      closePrivate(); closeLegacy();
      if (faulted) return null;
      let b: PrivateOwnGuidanceBoundary | null = null;
      try {
        b = ports.createPrivate();
        if (!b) return null;
        privateBoundary = b;
        const c = await b.connect(uid);
        if (!privateSelected || epoch !== generation || privateBoundary !== b) {
          try { c?.close(); } catch { faulted = true; }
          try { b.stopBeforeAuthChange(); } catch { faulted = true; }
          return null;
        }
        if (!c || b.active() !== c) { try { c?.close(); } catch { faulted = true; } closePrivate(); return null; }
        return c;
      } catch {
        if (privateBoundary === b) closePrivate();
        else { try { b?.stopBeforeAuthChange(); } catch { faulted = true; } }
        return null;
      }
    },
  });
}
