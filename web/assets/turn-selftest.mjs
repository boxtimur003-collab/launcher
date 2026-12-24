// A local, explicit owner diagnostic. No signaling service, no media or real chats.
// Restrict this diagnostic to the separately authorized launcher VPS; do not probe arbitrary editable URLs.
const VPS_URL = /^turn:31\.56\.196\.196:3478(?:\?transport=(?:udp|tcp))?$/;
/** Verify the current auth session still matches the provider's verified owner token. */
export function canRunTurnSelfTest(account, user) {
  const owner = a => !!a && a.emailVerified === true && typeof a.email === 'string' && a.email.trim().toLowerCase() === 'boxtimur003@gmail.com';
  return owner(account) && owner(user) && user.isAnonymous !== true && typeof account.uid === 'string' && !!account.uid && account.uid === user.uid;
}
export function selfTestServers(cloud) {
  if (!cloud || !Array.isArray(cloud.urls) || typeof cloud.username !== 'string' || !cloud.username || typeof cloud.credential !== 'string' || !cloud.credential) return [];
  const urls = [...new Set(cloud.urls.filter(url => typeof url === 'string' && VPS_URL.test(url)))].slice(0, 3);
  return urls.length ? [{ urls, username: cloud.username, credential: cloud.credential }] : [];
}
let running = false;
export async function testTurnRelay(cloud, { signal, timeoutMs = 12000, makePeer = cfg => new RTCPeerConnection(cfg) } = {}) {
  const servers = selfTestServers(cloud);
  const result = (status, relay = 0, delivered = 0, latencyMs = null) => ({ status, relay, delivered, latencyMs });
  if (!servers.length) return result('unconfigured');
  if (running) return result('busy');
  if (signal?.aborted) return result('cancelled');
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
        for (const peer of peers) { peer.onicecandidate = peer.onicegatheringstatechange = peer.onconnectionstatechange = peer.ondatachannel = null; try { peer.close(); } catch { /* closed */ } }
        resolve(result(status, relay[0] + relay[1], delivered, status === 'ok' ? Math.round(performance.now() - sentAt) : null));
      };
      const abort = () => finish('cancelled');
      const hidden = () => { if (globalThis.document?.hidden) abort(); };
      const fail = () => finish(relay.every(Boolean) ? 'transfer-failed' : 'no-relay');
      const gatheringDone = () => { if (gathered.every(Boolean) && !relay.every(Boolean)) finish('no-relay'); };
      timer = setTimeout(fail, Math.max(100, Math.min(12000, Number.isFinite(timeoutMs) ? timeoutMs : 12000)));
      signal?.addEventListener('abort', abort, { once: true });
      globalThis.document?.addEventListener('visibilitychange', hidden);
      globalThis.addEventListener?.('pagehide', abort, { once: true });
      if (signal?.aborted || globalThis.document?.hidden) { abort(); return; }
      try {
        for (let i = 0; i < 2; i++) peers.push(makePeer({ iceServers: servers, iceTransportPolicy: 'relay' }));
        const payloads = [0, 1].map(() => Array.from(globalThis.crypto.getRandomValues(new Uint8Array(16)), x => x.toString(16).padStart(2, '0')).join(''));
        const sent = [false, false], received = [false, false];
        const open = () => {
          if (done || sentAt || channels.length !== 2 || channels.some(c => c.readyState !== 'open')) return;
          sentAt = performance.now() || 0.001;
          try { for (let i = 0; i < 2; i++) { sent[i] = true; channels[i].send(payloads[i]); } } catch { fail(); }
        };
        const watch = (channel, i) => {
          if (done) { channel.close(); return; }
          channels[i] = channel;
          channel.onopen = open;
          channel.onerror = channel.onclose = fail;
          channel.onmessage = event => {
            if (done || received[i] || !sent[1-i] || event.data !== payloads[1-i]) return;
            received[i] = true; delivered++;
            if (delivered === 2) finish(relay.every(Boolean) ? 'ok' : 'no-relay');
          };
          open();
        };
        const add = (i, candidate) => { if (!done) void peers[i].addIceCandidate(candidate).catch(fail); };
        const flush = i => { ready[i] = true; for (const candidate of queued[i].splice(0)) add(i, candidate); };
        peers.forEach((peer, i) => {
          peer.onicecandidate = event => {
            if (done) return;
            if (!event.candidate) { gathered[i] = true; gatheringDone(); return; }
            // Some browsers omit the .type property, but include typ relay in candidate.
            if (event.candidate.type !== 'relay' && !/\btyp relay\b/.test(event.candidate.candidate || '')) return;
            relay[i]++;
            if (ready[1-i]) add(1-i, event.candidate); else queued[1-i].push(event.candidate);
          };
          peer.onicegatheringstatechange = () => { if (peer.iceGatheringState === 'complete') { gathered[i] = true; gatheringDone(); } };
          peer.onconnectionstatechange = () => { if (peer.connectionState === 'failed' || peer.connectionState === 'closed') fail(); };
        });
        peers[1].ondatachannel = event => watch(event.channel, 1);
        watch(peers[0].createDataChannel('turn-selftest'), 0);
        void (async () => {
          const offer = await peers[0].createOffer(); if (done) return;
          await peers[0].setLocalDescription(offer); if (done) return;
          await peers[1].setRemoteDescription(offer); if (done) return; flush(1);
          const answer = await peers[1].createAnswer(); if (done) return;
          await peers[1].setLocalDescription(answer); if (done) return;
          await peers[0].setRemoteDescription(answer); if (!done) flush(0);
        })().catch(fail);
      } catch { fail(); }
    });
  } finally { running = false; }
}
export function turnTestLabel(result) {
  if (result.status === 'ok') return `TURN передаёт данные в обе стороны: ${result.delivered}/2 сообщений, relay-кандидатов: ${result.relay}, ${result.latencyMs} мс.`;
  if (result.status === 'no-relay') return `Не получены relay-кандидаты у обеих сторон (${result.relay}). Проверьте сеть и настройки TURN.`;
  if (result.status === 'transfer-failed') return `Relay-кандидаты получены (${result.relay}), но передача не завершилась (${result.delivered}/2).`;
  if (result.status === 'cancelled') return 'Проверка отменена.';
  if (result.status === 'busy') return 'Проверка уже выполняется.';
  return 'Действующий TURN этого сервера не настроен.';
}
