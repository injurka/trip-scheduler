# Деплой Trip Scheduler

Для [локальной разработки](../readme.md#запуск-в-режиме-разработки) используйте Bun.

## Образы

| Образ | Содержимое | Адрес |
| --- | --- | --- |
| [client](Dockerfile.client) | Веб-клиент и [панель администратора](../apps/admin/README.md) | [Клиент](https://trip-scheduler.limited-dissolve.ru/) и [панель](https://trip-scheduler.limited-dissolve.ru/admin/) |
| [server](Dockerfile.server) | API и миграции PostgreSQL | [Проверка API](https://trip-scheduler-api.limited-dissolve.ru/health) |

Веб-образ собирает `apps/client` и `apps/admin` отдельно.
[Nginx](../apps/client/nginx.conf) раздаёт обе сборки на порту 1420, панель размещена в `/admin/`.
`VITE_APP_SERVER_URL` подставляется в оба веб-приложения при запуске контейнера.
Версия клиента для отчёта «Релизы» задаётся при сборке. GitHub Actions передаёт тег
в аргумент `VITE_APP_VERSION`. При ручной сборке веб-образа укажите `--build-arg VITE_APP_VERSION=vX.Y.Z`.

## Portainer

[Стек Portainer / Swarm](docker-compose.yml) использует готовые образы из GHCR.
Для него нужны внешняя сеть `prod-net`, Traefik и переменные окружения стека.
Укажите согласованные `POSTGRES_*` и `DATABASE_URL` с хостом `db`, адреса сервисов и ключи интеграций.

Для уведомлений админки задайте в окружении стека `ADMIN_TELEGRAM_BOT_TOKEN`,
числовой `ADMIN_TELEGRAM_CHAT_ID` и `ADMIN_TELEGRAM_ENABLED=true`. Включите Telegram
для нужных правил в админке. По умолчанию уведомления выключены.
Compose передаёт эти переменные только серверу.

При публикации тега `vX.Y.Z` [GitHub Actions](../.github/workflows/deploy.yml)
собирает образы клиента и сервера, публикует их с тегами `X.Y.Z` и `latest`,
затем вызывает webhook Portainer. Изменения конфигурации стека проверьте отдельно в Portainer.

Для Android Push передайте серверу `FCM_SERVICE_ACCOUNT_JSON_BASE64`
(результат `base64 -w0 firebase-service-account.json`). Закрытый ключ храните только на сервере.
В APK используется клиентский [google-services.json](../apps/native/firebase/google-services.json).
