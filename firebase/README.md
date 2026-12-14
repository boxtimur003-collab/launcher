# Настройка Firebase

1. Authentication → Sign-in method → включить Email/Password и Google.
2. Firestore Database → Rules → заменить всё содержимым `firestore.rules` → Publish.
3. Realtime Database → Rules → заменить всё содержимым `database.rules.json` → Publish.

Без шагов 2 и 3 друзья, чат, группы и звонки не работают. Правила нужно публиковать заново после каждого
обновления этих файлов. Hosting не используется.

## Вход через Google

Всплывающие окна Firebase в настольном приложении не работают, поэтому лаунчер открывает системный браузер.
Для этого нужен свой OAuth-клиент:

1. [console.cloud.google.com](https://console.cloud.google.com) → выберите проект `launcher-timor`.
2. APIs & Services → OAuth consent screen: тип External, заполните название и почту. Нажмите Publish app,
   иначе войти смогут только добавленные тестовые пользователи.
3. APIs & Services → Credentials → Create credentials → OAuth client ID → Application type: Desktop app.
4. Впишите Client ID и Client secret в `src/shared/google.ts`.
5. Firebase → Authentication → Sign-in method → Google → «Safelist client IDs from external projects» →
   добавьте этот Client ID.

Для приложений на компьютере Google не считает client secret секретом.
