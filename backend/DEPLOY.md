# Деплой backend

## Локально через Docker

```bash
docker build -t umai-backend .
docker run -p 8000:8000 --env-file .env umai-backend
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

Фронт: задать `NEXT_PUBLIC_API_URL` на прод-URL этого API (например `https://umai-backend.up.railway.app`).
