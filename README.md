# Umai.AI

Assistive EdTech для Казахстана: адаптация сканов школьных учебников для детей
с особыми образовательными потребностями (дислексия, СДВГ, задержки речи).

Пайплайн: скан страницы → OCR (Tesseract, kaz+rus) → LLM-упрощение
(structured output) → нейронная озвучка (edge-tts) → интерактивный dashboard.

## Требования

- Python 3.10+
- Node.js 18+
- Tesseract OCR с языками `kaz` и `rus`

### Установка Tesseract (Windows)

```powershell
winget install UB-Mannheim.TesseractOCR
```

При установке отметьте языки **Kazakh** и **Russian** (либо скачайте
`kaz.traineddata` и `rus.traineddata` из
https://github.com/tesseract-ocr/tessdata и положите в
`C:\Program Files\Tesseract-OCR\tessdata`).

Путь к `tesseract.exe` указывается в `backend/.env` → `TESSERACT_CMD`.

## Backend (FastAPI)

```powershell
cd backend
python -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

Заполните `backend/.env`:

- `LLM_PROVIDER` — `anthropic` или `openai`
- `ANTHROPIC_API_KEY` / `OPENAI_API_KEY` — ключ выбранного провайдера

Запуск:

```powershell
uvicorn main:app --reload --port 8000
```

API: `POST /api/adapt` (multipart, поле `file` — изображение),
`GET /api/health`. Сгенерированное аудио — `/static/audio/*.mp3`.

## Frontend (Next.js)

```powershell
cd frontend
npm install
npm run dev
```

Откройте http://localhost:3000 → «Открыть рабочее пространство».

Если backend не на `http://localhost:8000`, задайте
`NEXT_PUBLIC_API_URL` в `frontend/.env.local`.

## Структура

```
backend/
  main.py            # FastAPI, POST /api/adapt, CORS, /static
  config.py          # настройки из .env (pydantic-settings)
  schemas.py         # AdaptationResponse, KeyTerm, Flashcard, LLMAdaptation
  services/
    ocr.py           # Tesseract kaz+rus (в thread pool)
    llm.py           # Anthropic tool-use / OpenAI json_schema
    tts.py           # edge-tts: kk-KZ-AigulNeural / ru-RU-SvetlanaNeural
frontend/
  src/app/dashboard/ # split-screen workspace: upload, табы, flip-карточки, аудио
  src/lib/api.ts     # типизированный клиент API
```
