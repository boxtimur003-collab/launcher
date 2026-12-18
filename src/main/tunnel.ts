/**
 * TCP-конец туннеля в чужой мир. У гостя — локальный порт, к которому подключается Minecraft;
 * у хозяина — соединения с миром на 127.0.0.1. Байты между компьютерами носит WebRTC в окне лаунчера.
 */
import net from 'node:net';
import { randomUUID } from 'node:crypto';
import { isPort } from '../shared/activity';
import type { TunnelEvent } from '../shared/types';

const sockets = new Map<string, net.Socket>();
let server: net.Server | null = null;
let emit: (e: TunnelEvent) => void = () => undefined;

export function setTunnelEmitter(fn: (e: TunnelEvent) => void): void {
  emit = fn;
}

function track(id: string, s: net.Socket): void {
  sockets.set(id, s);
  s.setNoDelay(true);
  s.on('data', (data) => emit({ type: 'data', id, data }));
  s.on('error', () => undefined);
  s.on('close', () => {
    if (sockets.delete(id)) emit({ type: 'close', id });
  });
}

/** Гость: открывает локальный порт. Чтение начинается, когда окно открыло канал (resume). */
export function tunnelListen(): Promise<number> {
  tunnelUnlisten();
  return new Promise((resolve, reject) => {
    const srv = net.createServer((s) => {
      const id = randomUUID();
      s.pause();
      track(id, s);
      s.pause();
      emit({ type: 'open', id });
    });
    srv.once('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      server = srv;
      resolve((srv.address() as net.AddressInfo).port);
    });
  });
}

export function tunnelUnlisten(): void {
  server?.close();
  server = null;
}

/** Хозяин: соединение с собственным миром. Только 127.0.0.1. */
const MAX_SOCKETS = 64;

export function tunnelConnect(id: string, port: number): void {
  if (!isPort(port)) throw new Error('Неверный порт мира.');
  // id приходит от гостя (имя канала): не даём подменить чужое соединение и забить хозяина соединениями
  if (sockets.has(id)) throw new Error('Соединение уже открыто.');
  if (sockets.size >= MAX_SOCKETS) throw new Error('Слишком много соединений.');
  track(id, net.createConnection({ host: '127.0.0.1', port }));
}

export function tunnelWrite(id: string, data: Uint8Array): void {
  sockets.get(id)?.write(data);
}

export function tunnelFlow(id: string, flowing: boolean): void {
  const s = sockets.get(id);
  if (flowing) s?.resume();
  else s?.pause();
}

export function tunnelClose(id: string): void {
  const s = sockets.get(id);
  sockets.delete(id);
  s?.destroy();
}
