# Umai.AI

<p align="center">
  <img src="frontend/public/hero-inclusive-reading-clay.webp" alt="Umai.AI - inclusive reading assistant" width="900" />
</p>

<p align="center">
  <img alt="Next.js" src="https://img.shields.io/badge/Next.js-15-black?logo=nextdotjs" />
  <img alt="FastAPI" src="https://img.shields.io/badge/FastAPI-API-009688?logo=fastapi" />
  <img alt="Python" src="https://img.shields.io/badge/Python-3.10+-3776AB?logo=python&logoColor=white" />
  <img alt="Tesseract" src="https://img.shields.io/badge/OCR-Tesseract-7C3AED" />
  <img alt="Languages" src="https://img.shields.io/badge/kaz+rus-supported-FBBF24" />
</p>

<p align="center">
  <strong>Assistive EdTech для Казахстана:</strong> Umai.AI адаптирует сканы школьных учебников
  для детей с особыми образовательными потребностями: дислексия, СДВГ, задержки речи
  и трудности чтения.
</p>

<p align="center">
  <img src="frontend/public/tutorial/umai-mascot-deck-transparent.png" alt="Umai mascot" width="220" />
</p>

---

## Что делает Umai.AI

Umai.AI превращает сложную страницу учебника в понятный учебный материал:

```text
скан страницы -> OCR kaz+rus -> AI-упрощение -> озвучка -> карточки и упражнения
```

Основные возможности:

- распознавание текста со страницы учебника через Tesseract OCR;
- поддержка русского и казахского языков;
- AI-адаптация текста под ребёнка;
- нейронная озвучка через `edge-tts`;
- режим чтения с крупным текстом и аудио;
- карточки, повторение и игровые speech-упражнения;
- родительский кабинет, прогресс, история и бейджи.

---

## Стек

| Часть | Технологии |
|---|---|
| Frontend | Next.js 15, React 18, TypeScript, Tailwind CSS, Capacitor |
| Backend | FastAPI, Pydantic, SQLAlchemy, SQLite |
| OCR | Tesseract OCR с языками `kaz+rus` |
| AI | Anthropic / OpenAI / Hugging Face router |
| Audio | edge-tts, `kk-KZ-AigulNeural`, `ru-RU-SvetlanaNeural` |

---

## Быстрый запуск

Открой два терминала: один для backend, второй для frontend.

### 1. Установи системные зависимости

Нужно:

- Python `3.10+`;
- Node.js `22+`;
- Tesseract OCR;
- языковые пакеты Tesseract: Kazakh и Russian.

Windows:

```powershell
winget install UB-Mannheim.TesseractOCR
```

Если языки `kaz` и `rus` не установились автоматически, скачай `kaz.traineddata`
и `rus.traineddata` из [tessdata](https://github.com/tesseract-ocr/tessdata) и положи их в:

```text
C:\Program Files\Tesseract-OCR\tessdata
```

---

## Backend

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

Создай файл `backend/.env`:

```env
# AI provider: anthropic, openai или hf
LLM_PROVIDER=hf

# Нужен только для выбранного провайдера
ANTHROPIC_API_KEY=
OPENAI_API_KEY=
HF_TOKEN=

# Если tesseract.exe не находится через PATH, укажи полный путь
TESSERACT_CMD=C:\Program Files\Tesseract-OCR\tesseract.exe
OCR_LANGUAGES=kaz+rus

# Для dev можно оставить пустым; production требует постоянный секрет минимум 32 байта
JWT_SECRET=

CORS_ORIGINS=http://localhost:3000,capacitor://localhost,http://localhost
```

Запуск API:

```powershell
uvicorn main:app --reload --port 8000
```

Проверка:

```text
http://localhost:8000/api/health
```

---

## Frontend

```powershell
cd frontend
npm install
npm run dev
```

Если backend запущен не на `http://localhost:8000`, создай `frontend/.env.local`:

```env
NEXT_PUBLIC_API_URL=http://localhost:8000
```

Открой приложение:

```text
http://localhost:3000
```

---

## Основные команды

### Backend

```powershell
cd backend
.\.venv\Scripts\Activate.ps1
uvicorn main:app --reload --port 8000
```

### Frontend

```powershell
cd frontend
npm run dev
npm run lint
npm test
npm run build
```

Backend regression checks (из каталога `backend`, после активации venv):

```bash
pip install -r requirements-dev.txt
python -m unittest discover -s tests -v
```

### Android-сборка

```powershell
cd frontend
npm run build:mobile
```

Подробнее по Android смотри в `ANDROID_SETUP.md`.

---

## API

| Endpoint | Метод | Что делает |
|---|---:|---|
| `/api/health` | GET | Проверка состояния API |
| `/api/adapt` | POST | Загружает изображение страницы и возвращает адаптированный материал |
| `/api/tts` | POST | Генерирует озвучку текста |
| `/api/word-drill` | POST | Создаёт тренировку слов по адаптированному тексту |
| `/api/speech/twisters` | POST | Генерирует скороговорки для speech-тренажёра |
| `/static/audio/*.mp3` | GET | Отдаёт сгенерированное аудио |

---

## Структура проекта

```text
umai-web-app/
  backend/
    main.py              FastAPI-приложение и API endpoints
    config.py            настройки из backend/.env
    schemas.py           Pydantic-схемы ответов
    services/
      ocr.py             Tesseract OCR kaz+rus
      llm.py             AI-адаптация текста и генерация упражнений
      tts.py             neural TTS + word timings
      word_drill.py      словесные тренировки
    static/audio/        сгенерированные mp3
    data/umai.db         локальная SQLite-база

  frontend/
    src/app/             Next.js routes
    src/components/      mobile, desktop, speech, reading, parent UI
    src/lib/             API-клиент, i18n, settings, activity, speech
    public/              изображения, маскот, PWA assets
    android/             Capacitor Android-проект
```

---

## Что показывать в демо

1. Загрузить или сфотографировать страницу учебника.
2. Получить упрощённый текст.
3. Включить озвучку и режим чтения.
4. Открыть карточки или речевое упражнение.
5. Показать родительский кабинет и прогресс ребёнка.

---

## Частые проблемы

### Tesseract не найден

Укажи путь в `backend/.env`:

```env
TESSERACT_CMD=C:\Program Files\Tesseract-OCR\tesseract.exe
```

### OCR не читает казахский или русский

Проверь, что в папке `tessdata` есть:

```text
kaz.traineddata
rus.traineddata
```

### Frontend не видит backend

Проверь, что backend работает на `http://localhost:8000`, а во frontend задано:

```env
NEXT_PUBLIC_API_URL=http://localhost:8000
```

### После перезапуска пропала авторизация

В dev-режиме `JWT_SECRET` может генерироваться временно. Для стабильных токенов задай:

```env
JWT_SECRET=your-long-random-secret
```

---

## Документация рядом

- [Первый пакет подготовки к запуску для семей](docs/family-launch-foundation.md) — изменения, проверки и оставшаяся работа.
- `DESIGN_PLAN.md` - план улучшения UX и визуальной системы.
- `SPEECH_PLAN.md` - план и статус speech-тренажёров.
- `ANDROID_SETUP.md` - инструкция по Android/Capacitor.
- `NEXT_SESSION_PLAN.md` - заметки для следующей разработки.

---

<p align="center">
  <strong>Umai.AI помогает учебнику подстроиться под ребёнка, а не наоборот.</strong>
</p>
