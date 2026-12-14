# Настройка Firebase

1. Authentication → Sign-in method → включить Email/Password.
2. Firestore Database → Rules → заменить всё содержимым `firestore.rules` → Publish.
3. Realtime Database → Rules → заменить всё содержимым `database.rules.json` → Publish.

Без шагов 2 и 3 друзья и чат не работают. Правила Firestore нужно опубликовать заново после каждого обновления этого файла: в версии 1.7 в них добавлен чат. Hosting не используется.
