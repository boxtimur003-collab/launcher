/** Связь с Java-кодом из android-native/. */
import { useEffect } from 'react';
import { registerPlugin } from '@capacitor/core';
import { GoogleAuthProvider, onAuthStateChanged, signInWithCredential } from 'firebase/auth';
import { auth, rtdb } from '../renderer/social/firebase';
import { useVoice } from '../renderer/social/VoiceProvider';
import { GOOGLE_LOGIN_URL } from '../shared/google';

interface Timor {
  install(o: { url: string }): Promise<void>;
  cleanup(): Promise<{ freed: number }>;
  google(o: { url: string }): Promise<{ idToken: string; accessToken?: string }>;
  setSession(o: {
    uid: string;
    refreshToken: string;
    apiKey: string;
    dbUrl: string;
  }): Promise<void>;
  setInCall(o: { on: boolean }): Promise<void>;
  setSpeaker(o: { on: boolean }): Promise<void>;
}

const native = registerPlugin<Timor>('Timor');

export const installUpdate = (url: string): Promise<void> => native.install({ url });

/** Громкая связь или разговорный динамик. В старых версиях приложения метода нет, тогда ничего не меняется. */
export const setSpeaker = (on: boolean): Promise<void> => native.setSpeaker({ on }).catch(() => undefined);

export const cleanupUpdates = (): Promise<{ freed: number }> => native.cleanup();

export async function googleLogin(): Promise<void> {
  const t = await native.google({ url: GOOGLE_LOGIN_URL });
  await signInWithCredential(auth, GoogleAuthProvider.credential(t.idToken, t.accessToken ?? null));
}

/** Сообщает фоновой службе, кто вошёл и идёт ли разговор. */
export function useNative(): void {
  const inCall = Boolean(useVoice().room);

  useEffect(
    () =>
      onAuthStateChanged(auth, (user) => {
        void native
          .setSession({
            uid: user?.uid ?? '',
            refreshToken: user?.refreshToken ?? '',
            apiKey: auth.app.options.apiKey ?? '',
            dbUrl: rtdb.app.options.databaseURL ?? '',
          })
          .catch(() => undefined);
      }),
    [],
  );

  useEffect(() => {
    void native.setInCall({ on: inCall }).catch(() => undefined);
  }, [inCall]);
}
