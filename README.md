# TimorLauncher

Десктопный лаунчер Minecraft для Windows: Electron + React + TypeScript + Vite.

## Возможности

- **Vanilla**: манифест Mojang, `client.jar`, библиотеки и ассеты с проверкой SHA1, сборка команды запуска.
- **Загрузчики**: Fabric, Quilt (Meta API), Forge и NeoForge (официальный installer).
- **Java**: ручной путь или автоподбор (JAVA_HOME, PATH, Program Files, Prism, Mojang runtime). Если нужной версии нет — лаунчер сам скачивает JRE (Eclipse Temurin) в `%APPDATA%\TimorLauncher\runtime`.
- **Offline-авторизация**: ник + offline UUID (`OfflinePlayer:<ник>`).
- **Импорт из Prism**: автопоиск `%APPDATA%\PrismLauncher\instances`, баннер «Найдены инстансы Prism», ручной выбор папки, чтение `mmc-pack.json`, переносится вся игровая папка (серверы `servers.dat`, миры, карты миникарт, настройки, моды, скриншоты), а также иконки, время игры и Java-аргументы. Повторный перенос дополняет сборку; заменённые миры сохраняются в `timor-backups`. Битый `mmc-pack.json` пропускается с предупреждением.
- **Modrinth**: поиск (facets по версии и загрузчику) и установка модов с обязательными зависимостями, проверка SHA1.
- **Инстансы**: список, создание, удаление, запуск, открытие папки.
- **Настройки сборки**: версия и загрузчик, моды (вкл/выкл, обновление), миры (копия, удаление), серверы, скриншоты, консоль, иконка, копия сборки.
- **Modrinth**: моды, модпаки, ресурспаки и шейдеры.
- **Группы**: создание, переименование, удаление, порядок групп и перенос инстансов перетаскиванием (или кнопкой «Переместить в группу»), сворачивание групп. Группы Prism (`instances/instgroups.json`) переносятся при импорте с сохранением порядка.
- **Сортировка и поиск**: по названию, дате запуска, версии Minecraft, дате создания (в обе стороны); поиск по названию, версии, загрузчику и группе. Выбор сортировки запоминается.
- **Модпаки `.mrpack`**: кнопка «Импорт .mrpack» или перетаскивание файла в окно «Библиотека». Читается `modrinth.index.json`, ставятся Minecraft и загрузчик (Fabric/Quilt/Forge/NeoForge), файлы скачиваются с проверкой SHA1 только с доверенных хостов (Modrinth, GitHub, GitLab), распаковываются `overrides` и `client-overrides`. Серверные файлы пропускаются, небезопасные пути отклоняются, при ошибке недоделанный инстанс удаляется.
- **Настройки**: Java, RAM, папка инстансов, тема (dark/light), акцент (amber/blue).
- **Звонки через свой TURN-сервер**: coturn на вашем VPS (`server/turn/`, установка одним скриптом), а адреса, логин и пароль создатель вводит в Настройках лаунчера (раздел «Сеть звонков (TURN)», доступен только ему), и они сразу действуют у всех. Подробности: `firebase/README.md`.

## Структура

```
src/
  main/       процесс Electron: загрузки, запуск игры, импорт, IPC
  preload/    contextBridge (nodeIntegration: false, sandbox: true)
  renderer/   React-интерфейс, styles/tokens.css — дизайн-токены
  shared/     общие типы и ссылки (config.ts — Support/Discord/News)
firebase/     правила и настройка Firebase (README.md)
server/turn/  скрипты установки TURN-сервера (coturn) и инструкция
build/        иконки приложения
.github/workflows/build.yml
```

Данные лаунчера: `%APPDATA%\TimorLauncher` (инстансы, общие версии/библиотеки/ассеты, настройки).
Логи: `%APPDATA%\TimorLauncher\logs\timorlauncher.log`.

## Разработка

```bash
npm install
npm run dev        # Vite + Electron с горячей перезагрузкой интерфейса
npm run typecheck
npm run lint
npm test           # тесты разбора .mrpack, групп Prism, сортировки и поиска
```

## Сборка .exe

Локально (на Windows):

```bash
npm run dist       # release/TimorLauncher-Setup-x.y.z.exe и ...-portable.exe
```

В GitHub Actions:

1. Залейте проект в репозиторий (`git push` в `main`) — workflow `Build TimorLauncher` соберёт `.exe` и приложит их как artifact.
2. Для релиза создайте тег: `git tag v1.0.0 && git push --tags` — `.exe` автоматически попадут в GitHub Release.

## Настройка ссылок

Замените заглушки в `src/shared/config.ts` (`SUPPORT_URL`, `DISCORD_URL`, `NEWS_URL`, `REPO_URL`).

## Ограничения

- Только офлайн-режим (без Microsoft-аккаунта и без скинов).
- Только Windows x64.
- Forge старше 1.7 не поддерживается (нет `--installClient`).
- Иконки Quilt/NeoForge пока используют значки Fabric/Forge.
- Подпись кода не настроена: Windows SmartScreen может показать предупреждение.

## Обновления

Каждый push в `main` собирает новую версию и публикует релиз. Коммит можно называть как угодно — теги и номера версий не нужны.

```bash
git add .
git commit -m "любое название"
git push
```

Лаунчер проверяет обновления при каждом запуске и показывает сверху «Доступна новая версия». Список коммитов — в разделе «О лаунчере». Репозиторий должен быть публичным. Автообновление работает в версии из `TimorLauncher-Setup-*.exe`; portable предлагает скачать новую вручную. Чтобы push не выпускал версию, добавьте в название коммита `[skip ci]`.

## Друзья

Аккаунты, друзья и статус «в сети» работают через Firebase. Настройка: `firebase/README.md`.
