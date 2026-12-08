# Деплой backend

## Локально через Docker

```bash
docker build -t umai-backend .
docker run -p 8000:8000 --env-file .env \
  --mount type=volume,source=umai-data,target=/var/lib/umai \
  --mount type=volume,source=umai-audio,target=/app/static/audio umai-backend
```

## Railway

```bash
railway init
railway variables set ANTHROPIC_API_KEY=sk-ant-... CORS_ORIGINS=https://your-frontend.app
railway up
railway domain
```

## Fly.io

```bash
fly launch --no-deploy
fly secrets set ANTHROPIC_API_KEY=sk-ant-... CORS_ORIGINS=https://your-frontend.app
fly deploy
```

## Переменные окружения

- `ANTHROPIC_API_KEY` — если `LLM_PROVIDER=anthropic` (по умолчанию)
- `OPENAI_API_KEY` + `LLM_PROVIDER=openai` — альтернативный провайдер
- `CORS_ORIGINS` — comma-separated, добавить прод-домен фронта (дефолт уже включает `capacitor://localhost` и `http://localhost` для мобильных клиентов)
- `JWT_SECRET` — постоянный случайный секрет минимум 32 байта; контейнер откажется запускаться без него. При следующем деплое использовать тот же секрет.
- `UMAI_ENV=production` — включает проверку секрета. Docker задаёт это значение автоматически.
- `DATA_DIR` — путь к каталогу постоянной SQLite-базы; в Docker по умолчанию `/var/lib/umai`.

Фронт: задать `NEXT_PUBLIC_API_URL` на прод-URL этого API (например `https://umai-backend.up.railway.app`).

## Важно для продакшена

- Локальная база по умолчанию `backend/data/umai.db`; в Docker — `/var/lib/umai/umai.db`.
  На Railway/Fly подключить persistent volume и направить `DATA_DIR` в него.
  Перед обновлением существующего деплоя сохранить старую БД и перенести её на этот диск.
  При старте добавляются новые колонки; существующие пользователи и история сохраняются.
- TTS пишет mp3/json в `backend/static/audio/`. Для демо это ок, но в проде нужен
  lifecycle cleanup или внешнее object storage, иначе каталог будет расти бесконечно.
- In-memory rate limit работает только в одном процессе. При нескольких воркерах или
  нескольких инстансах лучше вынести лимиты в Redis/Upstash.

## Резервная копия и проверка восстановления

Из каталога backend:

```bash
python backup_db.py data/umai.db backups/umai-2026-10-12.db
```

В контейнере указывать `/var/lib/umai/umai.db` и отдельное подключённое хранилище
для копий. Скрипт использует SQLite backup API, учитывает WAL и проверяет целостность.
Существующий файл копии не перезаписывается. Автоматическое расписание и удалённое
хранение копий настраиваются на выбранном хостинге; данный код их не создаёт.

Проверять восстановление в отдельном каталоге/окружении: скопировать backup как
`umai.db`, задать `DATA_DIR` на этот каталог и проверить вход и историю. Рабочую БД
восстанавливать только при остановленном API. Секрет JWT должен оставаться прежним.
