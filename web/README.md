# TimurCalls Web (концепт сайта)

Сайт-версия лаунчера для **iOS, Android и Windows**: открывается в браузере и ставится как приложение (PWA).
Игра в браузере запуститься не может, поэтому запуск Minecraft остаётся в приложении для Windows. На сайте есть:

- вход и регистрация (почта и Google) с тем же аккаунтом и ником, что в лаунчере;
- друзья, заявки и чат;
- скин и плащ (загрузка PNG, просмотр) и цвет/анимация ника;
- поиск по Modrinth (моды, модпаки, ресурспаки, шейдеры) с избранным;
- установка на экран: «На экран Домой» (iPhone), «Установить приложение» (Android), значок установки (Windows).

Скин, как и в лаунчере, не скачивается при каждом открытии: он хранится на устройстве, «Обновить из базы» по кнопке.

## Запуск на Firebase Hosting

Из корня проекта:

```
npm install -g firebase-tools
firebase login
firebase deploy --config firebase.web.json --only hosting
```

Сайт откроется на `https://ИМЯ-ПРОЕКТА.web.app`. Страница входа через Google для лаунчера (`desktop-login.html`) уже лежит в `web/`: сайт и она работают на одном
хостинге проекта, поэтому после деплоя сайта вход через Google в лаунчере продолжает работать. Если менялась
папка `hosting/`, скопируйте `hosting/desktop-login.html` в `web/` заново.

Один раз проверьте в консоли: Authentication → Settings → Authorized domains содержит домен сайта
(`.web.app` и `.firebaseapp.com` добавлены сами).

## Новый аккаунт Firebase или другой хостинг

1. Создайте проект, включите Authentication (почта и Google), Firestore и Realtime Database.
2. Опубликуйте правила из `firebase/` (см. `firebase/README.md`).
3. Добавьте веб-приложение (значок `</>`) и вставьте его конфиг в `web/config.js`.
4. Для Firebase Hosting замените проект: `firebase use --add`, затем команда деплоя выше.
5. Другой хостинг (Netlify, Cloudflare Pages, GitHub Pages, свой сервер): загрузите содержимое папки `web/` как есть,
   сборки нет. Нужен HTTPS, и домен нужно добавить в Authorized domains Firebase.

Важно: если сайт и лаунчер должны видеть друг друга, у них должен быть **один** проект Firebase (один `config.js` и
`src/renderer/social/firebase.ts`).
