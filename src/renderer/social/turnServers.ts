/**
 * TURN-серверы для звонков. Если прямое соединение не получилось (строгий роутер, мобильный интернет,
 * провайдер), звук идёт через них. Пустой список = только STUN (как в версиях до 1.11).
 *
 * Сюда вставляют данные из личных кабинетов бесплатных сервисов, подробности в TURN.md.
 * Можно вписать несколько сервисов сразу: если один не отвечает, лаунчер возьмёт другой.
 *
 * Эти данные попадут внутрь .exe, поэтому используйте отдельные бесплатные аккаунты
 * (максимум, что может случиться, это исчерпание их бесплатного лимита).
 */
export const TURN_SERVERS: RTCIceServer[] = [
  {
    urls: [
      'turn:https://expressturn.com',
      'turn:https://expressturn.com',
    ],
    username: '000000002112724197',
    credential: 'J1VTAT1kFkc/uCGYSJGbrPoiQBI=',
  },
  {
    urls: [
      'turn:global.relay.metered.ca:80',
      'turn:global.relay.metered.ca:80?transport=tcp',
      'turn:global.relay.metered.ca:443',
      'turns:global.relay.metered.ca:443?transport=tcp',
    ],
    username: '8784a112453b3407f3643336',
    credential: 'f/9XwEESZ0+GB7vY',
  },
];

export const ICE: RTCConfiguration = {
  iceServers: [
    { urls: ['stun:stun.l.google.com:19302', 'stun:https://google.com'] },
    ...TURN_SERVERS,
  ],
};
