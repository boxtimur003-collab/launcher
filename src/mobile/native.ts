/** Связь с Java-кодом из android-native/. */
import { useEffect } from 'react';
import { registerPlugin } from '@capacitor/core';
import { GoogleAuthProvider, onAuthStateChanged, signInWithCredential } from 'firebase/auth';
import { auth, rtdb } from '../renderer/social/firebase';
import { useVoice } from '../renderer/social/VoiceProvider';
import { GOOGLE_LOGIN_URL } from '../shared/google';

export type FeaturePermission = 'mic' | 'camera' | 'notifications';
export interface PermissionOverview {
  mic: boolean;
  camera: boolean;
  notifications: boolean;
  fullscreen: boolean;
  fullscreenRequired: boolean;
}
interface Timor {
  getLauncherIcon(): Promise<{ id: string }>;
  setLauncherIcon(o: { id: string }): Promise<{ id: string }>;
  permissionOverview(): Promise<PermissionOverview>;
  requestFeaturePermission(o: { feature: FeaturePermission }): Promise<PermissionOverview>;
  install(o: { url: string }): Promise<void>;
  cleanup(): Promise<{ freed: number }>;
  openAccountsWebsite(): Promise<void>;
  google(o: { url: string }): Promise<{ idToken: string; accessToken?: string }>;
  setSession(o: {
    uid: string;
    refreshToken: string;
    apiKey: string;
    dbUrl: string;
  }): Promise<void>;
  setInCall(o: { on: boolean }): Promise<void>;
  setSpeaker(o: { on: boolean }): Promise<void>;
  setCallUiVisible(o: { incoming: boolean; shown: boolean }): Promise<void>;
  canUseIncomingCallFullscreen(): Promise<{ allowed: boolean }>;
  showIncomingCallPermissionSettings(): Promise<void>;
}

const native = registerPlugin<Timor>('Timor');
export const getLauncherIcon = (): Promise<{ id: string }> => native.getLauncherIcon();
export const setLauncherIcon = (id: string): Promise<{ id: string }> => native.setLauncherIcon({ id });

export const permissionOverview = (): Promise<PermissionOverview> => native.permissionOverview();
export const requestFeaturePermission = (feature: FeaturePermission): Promise<PermissionOverview> => native.requestFeaturePermission({ feature });
export const installUpdate = (url: string): Promise<void> => native.install({ url });

/** Громкая связь или разговорный динамик. В старых версиях приложения метода нет, тогда ничего не меняется. */
export const setSpeaker = (on: boolean): Promise<void> => native.setSpeaker({ on }).catch(() => undefined);

/** Нативная шторка скрывает личные чаты на заблокированном телефоне до отрисовки звонка. */
export function useCallUiVisible(incoming: boolean, shown: boolean): void {
  useEffect(() => {
    void native.setCallUiVisible({ incoming, shown }).catch(() => undefined);
    return () => {
      void native.setCallUiVisible({ incoming, shown: false }).catch(() => undefined);
    };
  }, [incoming, shown]);
}

/** Уведомления должны быть разрешены, а на Android 14+ — и полноэкранный входящий звонок. */
export const canUseIncomingCallFullscreen = async (): Promise<boolean> => {
  try {
    return (await native.canUseIncomingCallFullscreen()).allowed;
  } catch {
    return false;
  }
};

/** Системные настройки — выбор пользователя; не запрашиваем разрешение из фонового сервиса. */
export const showIncomingCallPermissionSettings = (): Promise<void> =>
  native.showIncomingCallPermissionSettings();

export const openAccountsWebsite = (): Promise<void> => native.openAccountsWebsite();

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
