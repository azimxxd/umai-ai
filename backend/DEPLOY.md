# Деплой backend (Umai.AI)

## Локально через Docker Compose (весь стек)

Из корня репозитория (после создания `backend/.env` из `backend/.env.example`):

```bash
docker compose up --build
```

- Backend API: `http://localhost:8000/api/health` (в образ уже вшиты `tesseract-ocr`, `tesseract-ocr-kaz`, `tesseract-ocr-rus`)
- Frontend PWA: `http://localhost:3000`

## Отдельный контейнер backend

```bash
cd backend
docker build -t umai-backend .
docker run -p 8000:8000 --env-file .env \
  -e UMAI_ENV=production \
  -e JWT_SECRET="$(python3 -c 'import secrets; print(secrets.token_urlsafe(48))')" \
  --mount type=volume,source=umai-data,target=/var/lib/umai \
  umai-backend
```

## Railway

```bash
railway init
railway variables set \
  LLM_PROVIDER=gemini \
  GEMINI_API_KEY=... \
  JWT_SECRET=... \
  CORS_ORIGINS=https://your-frontend.app
railway up
railway domain
```

## Fly.io

```bash
fly launch --no-deploy
fly secrets set \
  LLM_PROVIDER=gemini \
  GEMINI_API_KEY=... \
  JWT_SECRET=... \
  CORS_ORIGINS=https://your-frontend.app
fly deploy
```

## Переменные окружения

Полный список с пояснениями — в [`backend/.env.example`](./.env.example).

Ключевые переменные:

- `LLM_PROVIDER` — `hf` (по умолчанию; любой OpenAI-совместимый роутер: Hugging Face, Groq, OpenRouter), `gemini`, `openai` или `anthropic`.
- Ключ выбранного провайдера: `HF_TOKEN` (+ `HF_BASE_URL`, `HF_MODEL`, `HF_FALLBACK_MODELS`), `GEMINI_API_KEY`, `OPENAI_API_KEY` или `ANTHROPIC_API_KEY`.
- `OCR_PROVIDER` — `auto` (по умолчанию: Vision LLM при наличии `VISION_OCR_API_KEY` / `GEMINI_API_KEY` / `OPENAI_API_KEY`, иначе Tesseract `kaz+rus`), `vision` или `tesseract`.
- `STT_API_KEY`, `STT_BASE_URL`, `STT_MODEL` — опциональный серверный Whisper STT для точной оценки чтения вслух на казахском и русском.
- `FACT_CHECK_ENABLED` / `FACT_CHECK_MODEL` — второй проход проверки фактов (по умолчанию включён).
- `CORS_ORIGINS` — comma-separated список доменов фронта (дефолт включает `http://localhost:3000`, `capacitor://localhost`, `http://localhost`; в проде добавьте домен фронта, например `https://umai-kz.vercel.app`).
- `JWT_SECRET` — постоянный случайный секрет минимум 32 байта; при `UMAI_ENV=production` сервер откажется стартовать без него.
- `DATA_DIR` / `STATIC_DIR` — в Docker по умолчанию `/var/lib/umai` и `/var/lib/umai/static` (общий persistent volume для SQLite и аудио).
- `AUDIO_ORPHAN_HOURS` — срок хранения непривязанных аудиофайлов (по умолчанию `48` часов; очистка запускается при старте и каждые 6 часов автоматически).

Фронт: задать `NEXT_PUBLIC_API_URL` на прод-URL этого API (например `https://api.example.com`).

## Frontend на Vercel

Рекомендуемые настройки проекта в Vercel (`umai-kz` — live: https://umai-kz.vercel.app):

- **Root Directory:** `frontend`
- **Framework Preset:** Next.js (`next build` со static export в `out/`)
- **Node.js Version:** `22.x`
- **Environment Variable:** `NEXT_PUBLIC_API_URL` -> URL развёрнутого FastAPI backend (на стороне backend добавить URL Vercel в `CORS_ORIGINS`)

Локальный деплой фронта вручную (если установлен Vercel CLI):

```bash
cd frontend
vercel deploy --prod --yes
```

## Важно для продакшена

- Локальная база по умолчанию `backend/data/umai.db`; в Docker — `/var/lib/umai/umai.db`.
  Подключите persistent volume к `/var/lib/umai`. При старте автоматически добавляются недостающие колонки (`migrate_launch_columns`), существующие пользователи и история сохраняются.
- Очистка «осиротевших» аудиофайлов вшита в FastAPI (`services/retention.py`, каждые 6 часов), а удаление аккаунта (`POST /api/me/delete`, `POST /api/parent/delete-account`) удаляет пользователя, историю, сессии чтения и их аудиофайлы.
- In-memory rate limiter (`auth.py`) рассчитан на один процесс uvicorn. При горизонтальном масштабировании на несколько воркеров/инстансов вынесите лимиты в Redis/Upstash.

## Резервная копия и проверка восстановления

Из каталога `backend`:

```bash
python backup_db.py data/umai.db backups/umai-2026-10-12.db
```

Скрипт использует SQLite online backup API, корректно работает в режиме WAL и запускает `PRAGMA integrity_check`. Существующий файл копии не перезаписывается. Пример ночного systemd-таймера для EC2 лежит в [`deploy/aws/`](../deploy/aws/README.md).
