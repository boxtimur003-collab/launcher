/**
 * Проверка TURN-сервера из лаунчера: для каждого адреса отдельно создаётся RTCPeerConnection
 * с iceTransportPolicy 'relay', то есть браузеру разрешены только адреса-посредники. Если сервер отвечает
 * и принимает логин с паролем, он выдаёт relay-кандидата. Логин и пароль нигде не пишутся в журнал.
 */
import type { TurnServer } from '../../shared/turn';
import { classifyProbe, type ProbeError, type ProbeLine } from '../../shared/turnConfig';

const DEFAULT_TIMEOUT_MS = 10_000;

function probeOne(
  url: string,
  username: string,
  credential: string,
  timeoutMs: number,
): Promise<ProbeLine> {
  return new Promise((resolve) => {
    let relay = 0;
    const errors: ProbeError[] = [];
    let done = false;
    let timer = 0;
    let pc: RTCPeerConnection | null = null;

    const finish = (timedOut: boolean): void => {
      if (done) return;
      done = true;
      window.clearTimeout(timer);
      if (pc) {
        pc.onicecandidate = null;
        pc.onicecandidateerror = null;
        pc.onicegatheringstatechange = null;
        pc.close();
      }
      resolve({ url, ...classifyProbe({ url, relay, errors, timedOut }) });
    };

    try {
      pc = new RTCPeerConnection({
        iceServers: [{ urls: [url], username, credential }],
        iceTransportPolicy: 'relay',
      });
    } catch {
      // браузер отверг сами настройки (например, неверный адрес)
      errors.push({ code: 0, text: 'bad-config' });
      finish(false);
      return;
    }
    timer = window.setTimeout(() => finish(true), timeoutMs);
    pc.onicecandidate = (e) => {
      if (!e.candidate) return finish(false);
      if (e.candidate.type === 'relay') {
        relay++;
        finish(false);
      }
    };
    pc.onicecandidateerror = (e) => {
      const ev = e as RTCPeerConnectionIceErrorEvent;
      errors.push({ code: ev.errorCode, text: ev.errorText });
    };
    pc.onicegatheringstatechange = () => {
      if (pc?.iceGatheringState === 'complete') finish(false);
    };
    // канал данных нужен только затем, чтобы браузер начал собирать кандидатов
    pc.createDataChannel('probe');
    pc.createOffer()
      .then((offer) => pc?.setLocalDescription(offer))
      .catch(() => finish(false));
  });
}

/** Проверяет все адреса параллельно. Результат идёт в том же порядке, что и адреса. */
export function probeTurn(cfg: TurnServer, timeoutMs = DEFAULT_TIMEOUT_MS): Promise<ProbeLine[]> {
  return Promise.all(cfg.urls.map((u) => probeOne(u, cfg.username, cfg.credential, timeoutMs)));
}
