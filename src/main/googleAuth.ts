/**
 * Вход через Google для приложения на компьютере без ключей Google Cloud: системный браузер открывает
 * страницу с Firebase Hosting (hosting/desktop-login.html), та делает signInWithPopup и отправляет токены
 * на локальный сервер лаунчера (loopbackLogin.ts). Дальше renderer делает signInWithCredential.
 */
import { shell } from 'electron';
import { GOOGLE_LOGIN_URL } from '../shared/google';
import { startLoopbackLogin, type GoogleTokens, type LoopbackHandle } from './loopbackLogin';

export type { GoogleTokens };

let active: LoopbackHandle | null = null;

export function cancelGoogleSignIn(): void {
  active?.cancel();
}

export async function googleSignIn(): Promise<GoogleTokens> {
  active?.cancel();
  const handle = startLoopbackLogin({
    pageUrl: (port, state) => {
      const u = new URL(GOOGLE_LOGIN_URL);
      u.searchParams.set('port', String(port));
      u.searchParams.set('state', state);
      return u.toString();
    },
    open: (url) => shell.openExternal(url),
  });
  active = handle;
  try {
    return await handle.promise;
  } finally {
    if (active === handle) active = null;
  }
}
