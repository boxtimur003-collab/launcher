/**
 * Запасные TURN-серверы для голосовых звонков. Обычно оставляйте список пустым: настоящие данные задаёт создатель
 * лаунчера в Настройках («Сеть звонков (TURN)»), они хранятся в Firestore (config/turn) и действуют у всех сразу.
 * Список ниже используется только пока в Firestore нет документа config/turn (или он неверный).
 * Пустой список = только STUN, как раньше.
 *
 * Как поднять свой сервер и подключить его: server/turn/README.md и firebase/README.md, раздел «TURN».
 *
 * Логин и пароль TURN видят все пользователи лаунчера (иначе звонки не работают), поэтому заведите для них
 * отдельный аккаунт TURN с лимитами на сервере. Не вписывайте сюда пароль от чего-либо ещё.
 */
export interface TurnServer {
  /** Адреса вида 'turn:host:3478', 'turn:host:443?transport=tcp', 'turns:host:5349?transport=tcp'. */
  urls: string[];
  username: string;
  credential: string;
}

export const TURN_SERVERS: TurnServer[] = [
  // {
  //   urls: ['turn:HOST:3478?transport=udp', 'turn:HOST:443?transport=tcp'],
  //   username: 'ЛОГИН',
  //   credential: 'ПАРОЛЬ',
  // },
];
