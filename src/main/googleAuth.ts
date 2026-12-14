/**
 * Вход через Google для приложения на компьютере: системный браузер + локальный адрес возврата
 * (loopback) + PKCE. Всплывающие окна Firebase из file:// не работают, а встроенное окно Google блокирует.
 */
import http from 'node:http';
import crypto from 'node:crypto';
import { shell } from 'electron';
import { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET } from '../shared/google';
import { log } from './logger';

export interface GoogleTokens {
  idToken: string;
  accessToken: string | null;
}

let cancelActive: (() => void) | null = null;

export function cancelGoogleSignIn(): void {
  cancelActive?.();
}

const b64url = (b: Buffer): string => b.toString('base64url');

const PAGE = (text: string): string =>
  `<!doctype html><meta charset="utf-8"><title>TimorLauncher</title>` +
  `<body style="font-family:system-ui,sans-serif;background:#121216;color:#eee;display:grid;place-items:center;height:100vh;margin:0">` +
  `<div style="text-align:center"><h2>TimorLauncher</h2><p>${text}</p></div></body>`;

export async function googleSignIn(): Promise<GoogleTokens> {
  if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET) {
    throw new Error('Вход через Google не настроен: впишите ключи в src/shared/google.ts.');
  }
  cancelActive?.();

  const verifier = b64url(crypto.randomBytes(48));
  const challenge = b64url(crypto.createHash('sha256').update(verifier).digest());
  const state = b64url(crypto.randomBytes(16));

  const server = http.createServer();
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const port = (server.address() as { port: number }).port;
  const redirect = `http://127.0.0.1:${port}`;

  const code = await new Promise<string>((resolve, reject) => {
    const done = (fn: () => void): void => {
      clearTimeout(timer);
      cancelActive = null;
      server.close();
      fn();
    };
    const timer = setTimeout(
      () => done(() => reject(new Error('Время входа вышло. Попробуйте ещё раз.'))),
      3 * 60_000,
    );
    cancelActive = () => done(() => reject(new Error('Вход отменён.')));

    server.on('request', (req, res) => {
      const url = new URL(req.url ?? '/', redirect);
      if (url.pathname !== '/') {
        res.writeHead(404).end();
        return;
      }
      const err = url.searchParams.get('error');
      const got = url.searchParams.get('code');
      if (!err && !got) {
        res.writeHead(400).end();
        return;
      }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      if (err || url.searchParams.get('state') !== state || !got) {
        res.end(PAGE('Не удалось войти. Закройте вкладку и попробуйте ещё раз в лаунчере.'));
        done(() => reject(new Error(err ? `Google: ${err}` : 'Ответ Google не прошёл проверку.')));
        return;
      }
      res.end(PAGE('Готово, можно закрыть вкладку и вернуться в лаунчер.'));
      done(() => resolve(got));
    });

    const auth = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    auth.search = new URLSearchParams({
      client_id: GOOGLE_CLIENT_ID,
      redirect_uri: redirect,
      response_type: 'code',
      scope: 'openid email profile',
      code_challenge: challenge,
      code_challenge_method: 'S256',
      state,
      prompt: 'select_account',
    }).toString();
    void shell.openExternal(auth.toString()).catch((e) => done(() => reject(e as Error)));
  });

  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: GOOGLE_CLIENT_ID,
      client_secret: GOOGLE_CLIENT_SECRET,
      code,
      code_verifier: verifier,
      grant_type: 'authorization_code',
      redirect_uri: redirect,
    }),
  });
  const body = (await r.json().catch(() => ({}))) as {
    id_token?: string;
    access_token?: string;
    error_description?: string;
    error?: string;
  };
  if (!r.ok || !body.id_token) {
    log.error('google token', body.error ?? r.status);
    throw new Error(`Google не выдал вход: ${body.error_description ?? body.error ?? r.status}`);
  }
  return { idToken: body.id_token, accessToken: body.access_token ?? null };
}
