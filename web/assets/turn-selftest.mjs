// A local, explicit owner diagnostic. No signaling service, no media or real chats.
// Restrict this diagnostic to the separately authorized launcher VPS; do not probe arbitrary editable URLs.
const VPS_URL = /^turn:31\.56\.196\.196:3478(?:\?transport=(?:udp|tcp))?$/;
/** Verify the current auth session still matches the provider's verified owner token. */
export function canRunTurnSelfTest(account, user) {
  const owner = a => !!a && a.emailVerified === true && typeof a.email === 'string' && a.email.trim().toLowerCase() === 'boxtimur003@gmail.com';
  return owner(account) && owner(user) && user.isAnonymous !== true && typeof account.uid === 'string' && !!account.uid && account.uid === user.uid;
}
const transportChoice = value => value === 'all' || value === 'udp' || value === 'tcp';
export function selfTestServers(cloud, transport = 'all') {
  if (!transportChoice(transport)) return [];
  if (!cloud || !Array.isArray(cloud.urls) || typeof cloud.username !== 'string' || !cloud.username || typeof cloud.credential !== 'string' || !cloud.credential) return [];
  // An unqualified TURN URL uses UDP by default. Do not invent an explicit
  // URL or add a server that was not in the published, pinned configuration.
  const urls = [...new Set(cloud.urls.filter(url => typeof url === 'string' && VPS_URL.test(url)
    && (transport === 'all' || (url.endsWith('?transport=tcp') ? 'tcp' : 'udp') === transport)))].slice(0, 3);
  return urls.length ? [{ urls, username: cloud.username, credential: cloud.credential }] : [];
}
let running = false;
export async function testTurnRelay(cloud, { signal, timeoutMs = 12000, transport = 'all', authorize = () => false, makePeer = cfg => new RTCPeerConnection(cfg) } = {}) {
  const servers = selfTestServers(cloud, transport);
  const authorized = () => { try { return authorize() === true; } catch { return false; } };
  // Only a bounded numeric code set. Never read or retain event.url,
  // address, port, errorText, SDP, account details or credentials.
  const codes = new Set(), errorPeers = [false, false];
  const result = (status, relay = 0, delivered = 0, latencyMs = null) => ({ status, transport: transportChoice(transport) ? transport : null, relay, delivered, latencyMs, iceErrorCodes: [...codes].sort((a,b)=>a-b), iceErrorPeers: errorPeers.filter(Boolean).length });
  if (signal?.aborted || !authorized()) return result('cancelled');
  if (!servers.length) return result('unconfigured');
  if (running) return result('busy');
  running = true;
  try {
    return await new Promise(resolve => {
      let done = false, timer, sentAt = 0, delivered = 0;
      const peers = [], channels = [], relay = [0, 0], queued = [[], []], ready = [false, false], gathered = [false, false];
      const finish = status => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        signal?.removeEventListener('abort', abort);
        globalThis.document?.removeEventListener('visibilitychange', hidden);
        globalThis.removeEventListener?.('pagehide', abort);
        for (const channel of channels) { channel.onopen = channel.onmessage = channel.onerror = channel.onclose = null; try { channel.close(); } catch { /* closed */ } }
        for (const peer of peers) { peer.onicecandidate = peer.onicecandidateerror = peer.onicegatheringstatechange = peer.onconnectionstatechange = peer.ondatachannel = null; try { peer.close(); } catch { /* closed */ } }
        resolve(result(status, relay[0] + relay[1], delivered, status === 'ok' ? Math.round(performance.now() - sentAt) : null));
      };
      const abort = () => finish('cancelled');
      const hidden = () => { if (globalThis.document?.hidden) abort(); };
      // No polling and no retry. A live UI owner check is repeated only at
      // the existing async ICE/channel boundaries and during cleanup.
      const guard = () => { if (done) return false; if (signal?.aborted || !authorized()) { abort(); return false; } return true; };
      const fail = () => { if (guard()) finish(relay.every(Boolean) ? 'transfer-failed' : 'no-relay'); };
      const gatheringDone = () => { if (guard() && gathered.every(Boolean) && !relay.every(Boolean)) finish('no-relay'); };
      timer = setTimeout(fail, Math.max(100, Math.min(12000, Number.isFinite(timeoutMs) ? timeoutMs : 12000)));
      signal?.addEventListener('abort', abort, { once: true });
      globalThis.document?.addEventListener('visibilitychange', hidden);
      globalThis.addEventListener?.('pagehide', abort, { once: true });
      if (globalThis.document?.hidden) { abort(); return; }
      if (!guard()) return;
      try {
        for (let i = 0; i < 2; i++) { if (!guard()) return; peers.push(makePeer({ iceServers: servers, iceTransportPolicy: 'relay' })); }
        if (!guard()) return;
        const payloads = [0, 1].map(() => Array.from(globalThis.crypto.getRandomValues(new Uint8Array(16)), x => x.toString(16).padStart(2, '0')).join(''));
        const sent = [false, false], received = [false, false];
        const open = () => {
          if (!guard() || sentAt || channels.length !== 2 || channels.some(c => c.readyState !== 'open')) return;
          sentAt = performance.now() || 0.001;
          try { for (let i = 0; i < 2; i++) { if (!guard()) return; sent[i] = true; channels[i].send(payloads[i]); } } catch { fail(); }
        };
        const watch = (channel, i) => {
          if (!guard()) { channel.close(); return; }
          channels[i] = channel;
          channel.onopen = open;
          channel.onerror = channel.onclose = fail;
          channel.onmessage = event => {
            if (!guard() || received[i] || !sent[1-i] || event.data !== payloads[1-i]) return;
            received[i] = true; delivered++;
            if (delivered === 2) finish(relay.every(Boolean) ? 'ok' : 'no-relay');
          };
          open();
        };
        const add = (i, candidate) => { if (guard()) void peers[i].addIceCandidate(candidate).catch(fail); };
        const flush = i => { if (!guard()) return; ready[i] = true; for (const candidate of queued[i].splice(0)) add(i, candidate); };
        peers.forEach((peer, i) => {
          peer.onicecandidateerror = event => {
            if (!guard()) return;
            const code = event?.errorCode;
            if (!Number.isInteger(code) || !((code >= 300 && code <= 699) || code === 701)) return;
            errorPeers[i] = true;
            // Fixed bound despite duplicate events or multiple ICE transports.
            if (codes.size < 12) codes.add(code);
          };
          peer.onicecandidate = event => {
            if (!guard()) return;
            if (!event.candidate) { gathered[i] = true; gatheringDone(); return; }
            // Some browsers omit the .type property, but include typ relay in candidate.
            if (event.candidate.type !== 'relay' && !/\btyp relay\b/.test(event.candidate.candidate || '')) return;
            relay[i]++;
            if (ready[1-i]) add(1-i, event.candidate); else queued[1-i].push(event.candidate);
          };
          peer.onicegatheringstatechange = () => { if (guard() && peer.iceGatheringState === 'complete') { gathered[i] = true; gatheringDone(); } };
          peer.onconnectionstatechange = () => { if (guard() && (peer.connectionState === 'failed' || peer.connectionState === 'closed')) fail(); };
        });
        peers[1].ondatachannel = event => watch(event.channel, 1);
        watch(peers[0].createDataChannel('turn-selftest'), 0);
        void (async () => {
          const offer = await peers[0].createOffer(); if (!guard()) return;
          await peers[0].setLocalDescription(offer); if (!guard()) return;
          await peers[1].setRemoteDescription(offer); if (!guard()) return; flush(1);
          const answer = await peers[1].createAnswer(); if (!guard()) return;
          await peers[1].setLocalDescription(answer); if (!guard()) return;
          await peers[0].setRemoteDescription(answer); if (guard()) flush(0);
        })().catch(fail);
      } catch { fail(); }
    });
  } finally { running = false; }
}
function iceErrorSummary(result) {
  // Treat these as observations, not a verdict about the entire server.
  const codes = Array.isArray(result.iceErrorCodes) ? [...new Set(result.iceErrorCodes.filter(code => Number.isInteger(code) && ((code >= 300 && code <= 699) || code === 701)))].slice(0,12) : [];
  if (!codes.length) return ' Браузер не сообщил код ошибки ICE.';
  const reasons = [];
  if (codes.includes(701)) reasons.push('701: браузер не смог достичь ICE-сервера по одному из сетевых путей');
  if (codes.some(code => code === 401 || code === 438 || code === 441)) reasons.push('401/438/441: ответ авторизации или nonce; сам по себе 401/438 не доказывает неверный пароль');
  if (codes.includes(403)) reasons.push('403: операция запрещена сервером');
  if (codes.some(code => code === 486 || code === 508)) reasons.push('486/508: квота или ресурсы TURN');
  if (codes.some(code => ![701,401,438,441,403,486,508].includes(code))) reasons.push('другой числовой код ICE/TURN');
  return ` ICE-коды: ${codes.join(', ')}. ${reasons.join('; ')}.`;
}
export function turnTestLabel(result) {
  const prefix = result.transport === 'udp' ? 'Клиент → TURN: UDP. ' : result.transport === 'tcp' ? 'Клиент → TURN: TCP. ' : '';
  if (result.status === 'ok') return prefix + `TURN передаёт данные в обе стороны: ${result.delivered}/2 сообщений, relay-кандидатов: ${result.relay}, ${result.latencyMs} мс.`;
  if (result.status === 'no-relay') return prefix + `Не получены relay-кандидаты у обеих сторон (${result.relay}). Проверьте сеть и настройки TURN.` + iceErrorSummary(result);
  if (result.status === 'transfer-failed') return prefix + `Relay-кандидаты получены (${result.relay}), но передача не завершилась (${result.delivered}/2).` + iceErrorSummary(result);
  if (result.status === 'cancelled') return prefix + 'Проверка отменена.';
  if (result.status === 'busy') return prefix + 'Проверка уже выполняется.';
  return prefix + 'Выбранный путь TURN этого сервера не настроен.';
}
