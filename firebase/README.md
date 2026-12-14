# Настройка Firebase

1. Authentication → Sign-in method → включить Email/Password и Google.
2. Firestore Database → Rules → заменить всё содержимым `firestore.rules` → Publish.
3. Realtime Database → Rules → заменить всё содержимым `database.rules.json` → Publish.

Без шагов 2 и 3 друзья, чат, группы и звонки не работают. Правила нужно публиковать заново после каждого
обновления этих файлов.

## Вход через Google (без ключей Google Cloud)

Лаунчер открывает в браузере страницу `hosting/desktop-login.html` с Firebase Hosting. Она делает вход через
Google и возвращает токены лаунчеру на локальный адрес `127.0.0.1`. Страницу нужно один раз опубликовать
(и заново, если менялась папка `hosting/`). Из корня проекта:

```
npm install -g firebase-tools
firebase login
firebase deploy --only hosting
```

Проект `launcher-timor` уже прописан в `.firebaserc`. После деплоя страница доступна по адресу
`https://launcher-timor.firebaseapp.com/desktop-login.html` (он же в `src/shared/google.ts`).

Проверьте в консоли Firebase:

1. Authentication → Sign-in method → Google включён.
2. Authentication → Settings → Authorized domains: есть `launcher-timor.firebaseapp.com` и
   `launcher-timor.web.app` (обычно добавлены сами).
3. Hosting включён (в разделе есть выпущенный релиз после деплоя).

Если вход не работает, страница в браузере покажет причину (например, `unauthorized-domain`).
