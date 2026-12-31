# 📥 TTSaver — Telegram Media Downloader Bot

Телеграм-бот для скачивания медиаконтента с популярных сервисов:

- 🎵 **TikTok**
- 🎬 **YouTube** (отдельные видео и Shorts)
- 📸 **Instagram**
- 📘 **VK**
- 🎧 **SoundCloud**
- 📌 **Pinterest**
- 🐦 **Twitter (X)**
- 🎮 **Twitch Clips**
- 🔁 **Coub**

Работает в личных сообщениях, чатах, inline-запросах, бизнес-чатах и guest mode.

## Что понадобится

- Docker с плагином Docker Compose.
- Токен бота от [@BotFather](https://t.me/BotFather).
- `api_id` и `api_hash` с [my.telegram.org](https://my.telegram.org) (для локального Bot API).
- Чат для логов: добавьте в него бота и разрешите отправлять сообщения и медиа.

В настройках бота в BotFather включите: **Inline Mode**, **Inline Feedback → 100%**, **Business Mode**.

## Установка

1. Создайте папку и скачайте в неё `docker-compose.yml` и пример конфига:

```bash
mkdir ttsaver && cd ttsaver
curl -fsSLO https://raw.githubusercontent.com/sooqa1nya/ttsaver/master/docker-compose.yml
curl -fsSLO https://raw.githubusercontent.com/sooqa1nya/ttsaver/master/.env.example
```

2. Скопируйте пример в `.env` и заполните его:

```bash
cp .env.example .env
nano .env
```

| Переменная | Что указать |
|---|---|
| `BOT_TOKEN` | токен бота |
| `CHAT_LOG` | ID чата для логов |
| `TELEGRAM_API_ID` | `api_id` с my.telegram.org |
| `TELEGRAM_API_HASH` | `api_hash` с my.telegram.org |
| `TELEGRAM_API_BASE_URL` | оставьте значение из примера |
| `REDIS_PASSWORD` | придумайте пароль |
| `SUPPORT_USERNAME` | необязательно: контакт поддержки, например `@username` |

3. Скачайте образы и запустите контейнеры:

```bash
docker compose pull
docker compose up -d
```

4. Проверьте логи:

```bash
docker compose logs -f ttsaver
```

## Обновление

```bash
curl -fsSLO https://raw.githubusercontent.com/sooqa1nya/ttsaver/master/docker-compose.yml
docker compose pull
docker compose up -d
```

Команда `curl` заменяет ваш `docker-compose.yml`: если вы его меняли, сохраните копию. Если в `.env.example` появились новые переменные, добавьте их в `.env`.

## Автообновление Cobalt (необязательно)

Watchtower может сам обновлять Cobalt. Он получает доступ к `docker.sock`, то есть фактически права root на сервере, поэтому по умолчанию выключен.

```bash
docker compose --profile autoupdate up -d
```

Выключить:

```bash
docker compose --profile autoupdate rm -sf watchtower
```

## Разработка

Чтобы собрать образ из своих исходников, клонируйте репозиторий, в `docker-compose.yml` замените строку `image` у `ttsaver` на закомментированный блок `build` и выполните `docker compose up -d --build`.

Тесты:

```bash
npm ci
npm test
```
