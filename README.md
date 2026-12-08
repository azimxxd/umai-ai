# Umai.AI

<p align="center">
  <img src="frontend/public/hero-inclusive-reading-clay.webp" alt="Umai.AI — inclusive reading assistant for Kazakhstan" width="900" />
</p>

<p align="center">
  <a href="https://umai-kz.vercel.app">
    <img alt="Live Demo" src="https://img.shields.io/badge/Live%20Demo-umai--kz.vercel.app-6E56B8?style=flat&logo=vercel" />
  </a>
  <a href="https://github.com/azimxxd/umai-ai/actions/workflows/checks.yml">
    <img alt="CI Checks" src="https://github.com/azimxxd/umai-ai/actions/workflows/checks.yml/badge.svg" />
  </a>
  <img alt="Next.js 15" src="https://img.shields.io/badge/Next.js-15-black?logo=nextdotjs" />
  <img alt="FastAPI" src="https://img.shields.io/badge/FastAPI-Python%203.11+-009688?logo=fastapi" />
  <img alt="Languages" src="https://img.shields.io/badge/Languages-ҚАЗ%20%2B%20РУС-6E56B8" />
  <img alt="License: MIT" src="https://img.shields.io/badge/License-MIT-blue.svg" />
</p>

<p align="center">
  <strong>Assistive EdTech для Казахстана:</strong> Umai.AI превращает сложные страницы школьных учебников
  на казахском и русском языках в доступный, проверяемый на факты 3-шаговый урок для детей с особыми
  образовательными потребностями (дислексия, СДВГ, задержки речи и трудности чтения).
</p>

<p align="center">
  <strong>Веб-приложение (Live Demo):</strong> <a href="https://umai-kz.vercel.app">https://umai-kz.vercel.app</a>
</p>

> **Примечание о демо:** на `https://umai-kz.vercel.app` развёрнут статический фронтенд Next.js PWA (все 19 маршрутов, речевые тренажёры, офлайн-карточки, тёмная тема и интерфейс ҚАЗ/РУС). Для полного конвейера распознавания фото учебника, LLM-адаптации и нейронной озвучки подключите backend через `NEXT_PUBLIC_API_URL` или запустите весь стек локально одной командой (`docker compose up --build`).

---

## Проблема и решение

Школьные учебники в Казахстане часто написаны длинными академическими предложениями (12–20+ слов) с плотной вёрсткой, таблицами, заданиями и абстрактными терминами. Для ребёнка с дислексией, СДВГ или трудностями чтения такая страница становится барьером — а обычные чат-боты искажают даты, смешивают казахский с русским, захватывают номера заданий и выдумывают факты.

**Umai.AI** решает эту задачу как специализированный инженерный конвейер:

1. **Умное распознавание и предпросмотр (`OcrReview`)** — Vision OCR автоматически отфильтровывает колонтитулы, номера страниц и задания в разворотах, восстанавливает начало текста через корешок разворота и при необходимости падает на локальный Tesseract `kaz+rus`. Взрослый видит текст на экране проверки и выбирает режим: *«Понять урок»* или *«Научиться читать»*.
2. **Адаптация без потери фактов** — модель формирует два уровня чтения (`easy` и `very_easy`), главную мысль (`summary`), план пересказа (`key_points`), словарь терминов, 3 утверждения «Правда / Неправда» и 5–6 разнотипных вопросов (*факт, последовательность, причина, слово, вывод, поиск цитаты*).
3. **Глубокий 3-шаговый урок и печать A4 (PDF):**
   - **1. Чтение и озвучка** — «О чём этот текст» и план пересказа, переключатель *«Обычный / Очень простой»*, кликабельные термины прямо в тексте (слоги + нейронная озвучка), караоке-подсветка по таймингам `WordBoundary`, «Окно чтения» и режим чтения вслух.
   - **2. Слова** — словарь урока с озвучкой + слоговой тренажёр (`WordDrill`) с визуальным прогрессом, отвлекающим слогом для 2-сложных слов и кэшируемой нейронной озвучкой слов (в том числе в гостевом режиме).
   - **3. Вопросы и пересказ** — карточки «Правда или неправда?», тест (4 вопроса с выбором ответа + 1–2 открытых вопроса с подсказками и ссылкой на доказательство), интерактивный чеклист пересказа и звёздочки за прохождение.
   - **Печатный рабочий лист A4 (PDF)** — чистый лист для занятий без экрана: шапка *Имя / Дата*, главная мысль, текст для дислексиков, словарь по слогам в 2 колонки, задания, самопроверка и отрывной ключ для взрослого (корректно печатается белым листом даже при активной тёмной теме).
4. **Кабинет родителя** — отдельный вход по родительскому коду (отдельный `parent JWT`), динамика точности и скорости чтения (WCPM), недиагностический скрининг (`ru` / `kk`) и полное управление аккаунтом и данными ребёнка.

---

## Архитектура

```mermaid
flowchart LR
  Input["Фото разворота / Текст"] --> OCR["OCR Pipeline<br/>Vision LLM (Gemini fallback + layout filter + left-opening recovery)<br/>или Tesseract kaz+rus"]
  OCR --> Review["OcrReview<br/>Проверка текста + лимит символов"]
  Review --> LLM["Structured LLM Gateway<br/>HF / Groq / Gemini / OpenAI / Anthropic<br/>(reasoning_effort='low')"]
  LLM --> Guard["Validator + reconcile_evidence + Fact-Check<br/>числа, язык, нечеткое выравнивание цитат, термины"]
  Guard -->|"clean / surgical drop"| TTS["Neural TTS (edge-tts)<br/>WordBoundary + word cache (/api/tts/word)"]
  Guard -->|"unresolved crit"| Fallback["Безопасный source_only<br/>исходник без галлюцинаций"]
  TTS --> Lesson["3-шаговый урок (PWA / Capacitor)<br/>Смысл + Караоке + WordDrill + T/F + Вопросы + PDF A4"]
  Lesson <-->|"Чтение вслух"| STT["Web Speech API / Server Whisper STT"]
  Lesson --> Parent["SQLite + Кабинет родителя<br/>WCPM, точность, недиагностический скрининг"]
```

---

## AI Safety и защита от галлюцинаций

В образовательном продукте для детей **нельзя** показывать выдуманные даты, неверные определения или оборванные ответы. В Umai.AI встроены многоуровневые системные гарантии:

- **100% сохранение чисел и дат (`numbers_lost`):** детерминированный валидатор ([`backend/services/validation.py`](backend/services/validation.py)) сверяет все числовые токены (с нормализацией пробелов разрядов вроде `12000` <-> `12 000` и фильтрацией структурной нумерации заданий) между исходником, `easy` и `very_easy`.
- **Верификация терминов и цитат (`reconcile_evidence` + `drop_ungrounded_items`):** каждый термин проверяется в исходнике (с учётом казахского озвончения `б/п`, `ғ/қ`, `г/к` и русской морфологии). Если цитата `evidence` имеет мелкий OCR-шум или скопирована из `easy`, `reconcile_evidence` привязывает её к точному предложению исходника; выдуманные цитаты и термины отсекаются без поломки остальных вопросов.
- **Второй проход проверки фактов (`check_faithfulness`):** отдельный LLM-проход на `temperature=0` проверяет уровни текста, `summary`, `key_terms`, `questions` и `true_false`; при критической неустранимой ошибке API честно возвращает `quality_status: "source_only"`.
- **Защита Vision OCR:** фильтрация упражнений/таблиц/номеров страниц, универсальное восстановление начала левой страницы через корешок, авто-резка широких разворотов, `frequency_penalty` и детектор зацикливания (`_detect_and_trim_repetition_loop`).
- **Изоляция от Prompt Injection:** текст учебника всегда изолируется в `<textbook_page>`-тегах как недоверенные данные; входные поля жёстко валидируются.
- **Безопасность данных ребёнка:** раздельные `child JWT` и `parent JWT`, отзыв сессий через `session_version`, автоочистка непривязанных аудиофайлов через 48 ч и полное каскадное удаление аккаунта (`POST /api/me/delete`, `POST /api/parent/delete-account`).

---

## Воспроизводимый AI-бенчмарк (`backend/eval/`)

В репозиторий встроен скрипт [`backend/eval/benchmark.py`](backend/eval/benchmark.py) с 8 реальными отрывками школьной программы РК (4 на русском, 4 на казахском: естествознание, история Казахстана, география, 4–6 классы) и 6 adversarial-пробами на галлюцинации.

```bash
# Офлайн-проверка защитных барьеров (без API-ключей, запускается в CI)
cd backend && python eval/benchmark.py

# Полный живой прогон на настроенном в backend/.env LLM-провайдере
cd backend && python eval/benchmark.py --live --delay 4
```

### Зафиксированные результаты замера

**1. Офлайн-набор adversarial-проб (CI):** **6/6 (100%)**

| Проба | Категория | Статус | Что проверяет |
|---|---|:---:|---|
| `adv_number_dropped` | `validation` | PASS | Ловит потерю даты (`1465`) |
| `adv_number_mutated` | `validation` | PASS | Ловит искажение числа (`365` -> `360`) |
| `adv_invented_term` | `grounding` | PASS | Находит и удаляет выдуманный термин вне текста |
| `adv_fabricated_quote` | `grounding` | PASS | Находит и удаляет выдуманную цитату `evidence` |
| `adv_kazakh_russian_mix` | `validation` | PASS | Ловит примесь русского в казахской адаптации |
| `adv_ocr_repetition_loop` | `ocr_loop` | PASS | Отсекает петлю повторов Vision OCR (`517 -> 153` симв.) |

**2. Живой прогон на 8 отрывках учебников РК (`provider=hf`, `model=openai/gpt-oss-120b`):**

| Метрика | Результат |
|---|---|
| Отрывков проверено | 8 (4 РУС + 4 ҚАЗ) |
| Успешно выдано адаптированных уроков | **7/8 (88%)** (`6 ready`, `1 needs_review`, `1 safe source_only`) |
| Чистота языка (`language_mix` = 0) | **8/8 (100%)** |
| Среднее сокращение длины предложения (`source` -> `easy`) | **12.4 -> 6.2 слов/предложение** (цель `<= 10`) |
| Медианная задержка адаптации + fact-check (P50) | **22.05 с** (на бесплатном тарифе Groq с RPM-ограничениями) |

> После этого замера добавлены нормализация пробелов разрядов (`_THOUSANDS_SPACE_RE` для `kk_silk_road`), восстановление цитат `reconcile_evidence` и расширенная схема урока (`summary`, `key_points`, `true_false`, 5–6 вопросов).

---

## Быстрый запуск за 2 минуты

### Вариант 1: Docker Compose (рекомендуемый — Tesseract `kaz+rus` уже внутри)

```bash
cp backend/.env.example backend/.env
# Открой backend/.env и укажи API-ключ выбранного провайдера (Gemini / Groq / OpenAI / Anthropic)

docker compose up --build
```

- Приложение: http://localhost:3000
- API Healthcheck: http://localhost:8000/api/health

### Вариант 2: Локальный запуск (dev)

**Требования:** Python `3.11+`, Node.js `22+` (и опционально Tesseract OCR с пакетами `kaz+rus`, если не используется Vision OCR).

**Backend:**
```bash
cd backend
python -m venv .venv
# Windows: .\.venv\Scripts\Activate.ps1  |  macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
# Заполни ключи в backend/.env
uvicorn main:app --reload --port 8000
```

**Frontend:**
```bash
cd frontend
cp .env.example .env.local
npm ci
npm run dev
```

> **Рекомендованный гибридный стек (без коллизий RPM):**
> - **Google Gemini** (`GEMINI_API_KEY` + `VISION_OCR_MODEL=gemini-3.5-flash-lite`) — быстрый Vision OCR разворотов учебников РК.
> - **Groq** (`LLM_PROVIDER=hf`, `HF_BASE_URL=https://api.groq.com/openai/v1`, `HF_MODEL=openai/gpt-oss-120b`, `STT_MODEL=whisper-large-v3-turbo`) — сверхбыстрая генерация педагогики и серверное распознавание чтения вслух (`ru` / `kk`).
> - **Tesseract `kaz+rus`** — полностью локальный OCR-фоллбэк, преднастроенный в `backend/Dockerfile`.

---

## Технологический стек

| Слой | Технологии |
|---|---|
| Frontend | Next.js 15 (static export), React 18, TypeScript, Tailwind CSS, Phosphor Icons, Vitest, Capacitor |
| Backend | FastAPI, Pydantic v2, SQLAlchemy 2, SQLite (WAL + online backup API), bcrypt, PyJWT |
| OCR | Vision LLM (OpenAI-compatible / Gemini fallback + cross-spine & layout filter) + Tesseract `kaz+rus` |
| AI / LLM | Единый structured-шлюз: Hugging Face / Groq / Gemini / OpenAI / Anthropic |
| Speech | `edge-tts` (`kk-KZ-AigulNeural`, `ru-RU-SvetlanaNeural`) + кэш озвучки слов + Web Speech API + Whisper STT |

---

## API Reference

| Endpoint | Метод | Назначение |
|---|---:|---|
| `/api/health` | `GET` | Статус API, активный LLM-провайдер, доступность Vision OCR и STT |
| `/api/recognize` | `POST` | OCR фото страницы (Vision LLM или Tesseract + LLM-коррекция) |
| `/api/adapt` | `POST` | Полная адаптация фото/текста: `easy`/`very_easy`, `summary`, `key_points`, `key_terms`, `questions`, `true_false`, карточки и TTS |
| `/api/tts` | `POST` | Генерация нейронной озвучки длинного текста MP3 + `WordBoundary` тайминги (авторизовано) |
| `/api/tts/word` | `POST` | Кэшируемая нейронная озвучка отдельного слова/фразы до 80 симв. (доступна и в гостевом режиме, IP rate-limit) |
| `/api/stt` | `POST` | Серверное распознавание речи (Whisper) для оценки чтения вслух |
| `/api/word-drill` | `POST` | Слоговая тренировка сложных слов с учётом истории ошибок ребёнка |
| `/api/speech/twisters` | `POST` | Генерация детских скороговорок на заданный звук (`ru`/`kk`) |
| `/api/reading-sessions` | `GET`/`POST` | Запись и чтение попыток чтения вслух (WCPM, точность, идемпотентность по `client_id`) |
| `/api/reading-profile` | `GET` | Сводный профиль чтения ученика |
| `/api/lesson-completions` | `POST` | Фиксация завершённых уроков для родительского отчёта |
| `/api/auth/register`, `/login`, `/recover` | `POST` | Регистрация с согласием родителя, вход по PIN, восстановление PIN |
| `/api/me`, `/api/me/delete`, `/api/stats`, `/api/history` | `GET`/`PUT`/`POST` | Профиль, статистика, история уроков и полное удаление данных |
| `/api/auth/parent-login` | `POST` | Вход в родительский кабинет (отдельный `parent JWT`) |
| `/api/parent/overview`, `/screening` | `GET` | Родительская сводка и недиагностический скрининг (`?lang=ru\|kk`) |
| `/api/parent/change-pin`, `/change-code`, `/delete-account` | `POST` | Смена PIN/кода с отзывом сессий и удаление аккаунта |

---

## Тестирование и CI

Все проверки автоматически прогоняются в GitHub Actions ([`.github/workflows/checks.yml`](.github/workflows/checks.yml)):

```bash
# Backend: 42 unit/API/security теста + офлайн AI-safety бенчмарк (6/6)
cd backend
pip install -r requirements-dev.txt
python -m unittest discover -s tests -v
python eval/benchmark.py

# Frontend: ESLint + TypeScript + 34 Vitest-теста + статическая сборка (19 страниц)
cd frontend
npm run lint
npx tsc --noEmit
npm test
npm run build
```

---

## Структура репозитория

```text
umai-ai/
  docker-compose.yml            1-командный запуск (backend + frontend + volumes)
  LICENSE                       MIT License
  backend/
    main.py                     FastAPI-приложение и маршруты
    config.py                   Настройки из backend/.env (см. .env.example)
    parent.py                   Родительский API (отдельный JWT-контур)
    auth.py, db.py, models.py   JWT-сессии, rate-limits, SQLite WAL
    backup_db.py                Онлайн-бэкап SQLite с проверкой целостности
    services/
      ocr.py                    Vision OCR (layout filter, spine recovery, loop guard) + Tesseract
      llm.py                    Единый structured LLM-шлюз и fact-checker
      validation.py             Детерминированный валидатор, reconcile_evidence и surgical drop
      tts.py, stt.py            edge-tts (тексты + кэш слов) и серверный Whisper STT
      word_drill.py             Слоговой тренажёр
      screening.py              Недиагностический скрининг (ru + kk)
      retention.py              Автоочистка аудио-сирот и удаление аккаунтов
    eval/
      dataset.json              8 отрывков учебников РК + 6 adversarial-проб
      benchmark.py              Воспроизводимый AI-бенчмарк (offline + --live)
    tests/                      42 регрессионных и API-теста
  frontend/
    Dockerfile, nginx.conf      Контейнерная сборка Next.js static export
    src/app/                    Маршруты (home, dashboard, cards, speech/*, parent, profile)
    src/components/             UI для телефона, десктопа, чтения, тренажёра, речи и родителя
    src/lib/                    API-клиент, i18n (ru/kk), офлайн-синхронизация, 34 Vitest-теста
    android/                    Capacitor Android-проект
  deploy/aws/                   Обезличенный runbook для AWS EC2 + systemd backups
  docs/                         Архитектурные и продуктовые спецификации
```

---

## Документация

- [Подготовка к запуску для семей (`docs/family-launch-foundation.md`)](docs/family-launch-foundation.md)
- [Дизайн-система и продуктовый аудит (`docs/redesign-plan.md`)](docs/redesign-plan.md)
- [Деплой backend и Vercel (`backend/DEPLOY.md`)](backend/DEPLOY.md) и [AWS EC2 runbook (`deploy/aws/README.md`)](deploy/aws/README.md)
- [Сборка Android / Capacitor (`docs/ANDROID_SETUP.md`)](docs/ANDROID_SETUP.md)
- [Спецификации адаптации и речевых игр (`docs/DYSLEXIA_AI_PLAN.md`, `docs/SPEECH_PLAN.md`, `docs/DESIGN_PLAN.md`)](docs/DYSLEXIA_AI_PLAN.md)

---

<p align="center">
  <strong>Umai.AI помогает учебнику подстроиться под ребёнка, а не наоборот.</strong>
</p>
