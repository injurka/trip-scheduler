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

## GeoIP

Серверный образ содержит локальную базу [DB-IP City Lite](https://db-ip.com/db/download/ip-to-city-lite) по лицензии [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Адреса посетителей остаются на сервере. В событиях хранятся только код страны и город, когда они известны.

1. В Portainer проверьте адреса **самих задач Traefik** в сети `prod-net`, с которых API получает запросы. Задайте их через запятую в `GEOIP_TRUSTED_PROXIES` сервиса `server`. Можно указать выделенную только прокси подсеть в формате CIDR. Не доверяйте всей общей сети. При смене адресов задач обновите список.
2. Убедитесь, что Traefik добавляет адрес подключения в `X-Forwarded-For`. Если перед ним есть ещё один прокси, проверьте [доверенные адреса на входе Traefik](https://doc.traefik.io/traefik/reference/install-configuration/entrypoints/#forwarded-headers) и добавьте этот прокси в список API. Сервер проверяет цепочку справа налево до первого недоверенного узла. При пустом списке он использует только адрес прямого соединения. Для внутреннего адреса Traefik поле места останется пустым.
3. Обновите стек. В журнале запуска API проверьте дату базы в строке `GeoIP · DB-IP City Lite`. Откройте веб-клиент из внешней сети и проверьте новую запись в «Посетителях». Для отключения GeoIP задайте `GEOIP_ENABLED=false`. При `TELEMETRY_ENABLED=false` поиск также отключён.

GitHub Actions обновляет кэш базы при первой сборке каждого месяца. Если свежий выпуск ещё недоступен, сборка пробует предыдущий месяц. Для ручной сборки передайте `--build-arg GEOIP_MONTH=$(date -u +%Y-%m)`. Работающий сервер читает файл один раз при запуске. Для обновления базы установите новый образ.
