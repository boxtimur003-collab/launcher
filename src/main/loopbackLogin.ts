/**
 * Приём токенов входа от страницы на Firebase Hosting: локальный сервер на 127.0.0.1,
 * страница отправляет на него POST с проверочным state. Без electron, чтобы это можно было тестировать.
 */
import http from 'node:http';
import crypto from 'node:crypto';

export interface GoogleTokens {
  idToken: string;
  accessToken: string | null;
}

export interface LoopbackOptions {
  /** Адрес страницы входа для данного порта и state. */
  pageUrl(port: number, state: string): string;
  /** Открывает адрес в системном браузере. */
  open(url: string): Promise<void>;
  timeoutMs?: number;
  /** Вызывается, когда сервер уже слушает: тесты берут отсюда порт и state. */
  onReady?(port: number, state: string): void;
}

const MAX_BODY = 64 * 1024;

const PAGE = (text: string): string =>
  `<!doctype html><meta charset="utf-8"><title>TimorLauncher</title>` +
  `<body style="font-family:system-ui,sans-serif;background:#121216;color:#eee;display:grid;place-items:center;height:100vh;margin:0">` +
  `<div style="text-align:center"><h2>TimorLauncher</h2><p>${text}</p></div></body>`;

export function sameState(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

/** Разбор тела формы. Возвращает null, если state не совпал или нет idToken. */
export function parseLoginBody(body: string, state: string): GoogleTokens | null {
  const p = new URLSearchParams(body);
  if (!sameState(p.get('state') ?? '', state)) return null;
  const idToken = p.get('idToken');
  if (!idToken) return null;
  return { idToken, accessToken: p.get('accessToken') || null };
}

export interface LoopbackHandle {
  promise: Promise<GoogleTokens>;
  cancel(): void;
}

export function startLoopbackLogin(opts: LoopbackOptions): LoopbackHandle {
  let cancelled = false;
  let cancel: () => void = () => {
    cancelled = true;
  };
  const promise = (async (): Promise<GoogleTokens> => {
    const state = crypto.randomBytes(24).toString('base64url');
    const server = http.createServer();
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', resolve);
    });
    const port = (server.address() as { port: number }).port;
    if (cancelled) {
      server.close();
      throw new Error('Вход отменён.');
    }

    return new Promise<GoogleTokens>((resolve, reject) => {
      const done = (fn: () => void): void => {
        clearTimeout(timer);
        server.close();
        server.closeAllConnections();
        fn();
      };
      const timer = setTimeout(
        () => done(() => reject(new Error('Время входа вышло. Попробуйте ещё раз.'))),
        opts.timeoutMs ?? 3 * 60_000,
      );
      cancel = () => done(() => reject(new Error('Вход отменён.')));

      server.on('request', (req, res) => {
        if (req.method !== 'POST' || (req.url ?? '/').split('?')[0] !== '/') {
          res.writeHead(req.method === 'POST' ? 404 : 405).end();
          return;
        }
        let body = '';
        let tooBig = false;
        req.setEncoding('utf8');
        req.on('data', (c: string) => {
          body += c;
          if (body.length > MAX_BODY && !tooBig) {
            tooBig = true;
            res.writeHead(413).end();
            req.destroy();
          }
        });
        req.on('end', () => {
          if (tooBig) return;
          const tokens = parseLoginBody(body, state);
          res.writeHead(tokens ? 200 : 400, { 'Content-Type': 'text/html; charset=utf-8' });
          if (!tokens) {
            // чужой запрос не должен обрывать вход: ждём настоящий ответ страницы
            res.end(PAGE('Не удалось войти. Закройте вкладку и попробуйте ещё раз в лаунчере.'));
            return;
          }
          res.end(PAGE('Готово, можно закрыть вкладку и вернуться в лаунчер.'));
          done(() => resolve(tokens));
        });
      });

      opts.onReady?.(port, state);
      opts.open(opts.pageUrl(port, state)).catch((e: unknown) => done(() => reject(e as Error)));
    });
  })();
  return { promise, cancel: () => cancel() };
}
