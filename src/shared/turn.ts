/**
 * TURN-серверы для голосовых звонков. Нужны, когда прямое соединение между двумя компьютерами невозможно
 * (строгий роутер, мобильный интернет, провайдер режет UDP). Пустой список = только STUN, как раньше.
 * Как получить бесплатные данные и куда их вписать: firebase/README.md, раздел «TURN».
 *
 * Логин и пароль TURN в приложении неизбежно видны всем, у кого есть лаунчер, поэтому берите данные
 * тарифа с жёстким лимитом трафика (бесплатный тариф без привязки карты).
 */
export interface TurnServer {
  /** Адреса вида 'turn:host:80', 'turn:host:443?transport=tcp', 'turns:host:443?transport=tcp'. */
  urls: string[];
  username: string;
  credential: string;
}

export const TURN_SERVERS: TurnServer[] = [
  // {
  //   urls: ['turn:HOST:80', 'turn:HOST:443', 'turn:HOST:443?transport=tcp', 'turns:HOST:443?transport=tcp'],
  //   username: 'ЛОГИН',
  //   credential: 'ПАРОЛЬ',
  // },
];
