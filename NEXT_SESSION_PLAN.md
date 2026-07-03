# Umai.AI — план следующей сессии: учебные фичи поверх готовой базы

> ✅ СТАТУС на 2026-07-03: ПЛАН ВЫПОЛНЕН ЦЕЛИКОМ (P1-P4: A караоке-чтение, B тренажёр,
> C квиз+хаб, D стрики/бейджи, G настройки доступности, E родительский кабинет, F PWA,
> H i18n-каркас ru/kk). Верифицировано e2e: curl (TTS-тайминги, parent-флоу, 403 seam)
> + preview (караоке-синк, циклы игр, стрик, настройки, /parent, ҚАЗ). tsc/import чистые.
> Детали — в memory (umai-ai-project.md, session 4). Следующая итерация: перевод игр/
> ReadingMode/parent на kk, деплой (нужен хостинг), ключи LLM, apk (нужен Android SDK).
>
> Статус на 2026-07-02 (вечер): веб-апп + auth ГОТОВЫ. FastAPI (OCR→LLM→TTS, SQLite,
> ник+PIN+JWT, rate-limit, история/статы per-user) + Next.js 14 (device-split,
> login-экраны, офлайн-фолбэк, гость). Проверено e2e: curl + preview, два «устройства».
> Прошлый план (фазы 1-7) выполнен.

## Идея итерации

База (скан → адаптация → озвучка → аккаунт) есть. Не хватает **учебного цикла**:
ребёнок должен не только получить текст, но и УЧИТЬСЯ по нему. Плюс фичи, дающие
ценность БЕЗ LLM-ключей (их на машине нет): TTS (edge-tts) бесплатный — на нём и строим.

---

## P1 — ядро итерации (делать первым)

### A. Режим чтения с караоке-подсветкой (killer для дислексии)

Ребёнок видит крупный текст, слово подсвечивается синхронно с озвучкой.

**Backend** (deep-reasoner → дизайн протокола, fast-worker → код):
1. `services/tts.py`: собирать `WordBoundary`-события edge-tts (SubMaker/stream) →
   тайминги слов `[{word, start_ms, end_ms}]`. Сохранять `static/audio/{id}.json`
   рядом с mp3. ПРОВЕРИТЬ В НАЧАЛЕ СЕССИИ: edge-tts>=6.1 в venv отдаёт WordBoundary
   (мини-скрипт), иначе `pip install -U edge-tts`.
2. Новый `POST /api/tts {text, language}` → `{audio_url, timings}` (auth required,
   лёгкий rate-limit ~30/час/юзера — защита от абуза бесплатного TTS). Переиспользовать
   в озвучке карточек (B). `/api/adapt` тоже возвращает `timings` (заработает с ключами).
3. Dockerfile: новых модулей нет (правки в services/) — COPY не менять.

**Frontend** (fast-worker):
4. `components/shared/ReadingMode.tsx` — полноэкранный оверлей из результата/истории:
   текст по словам, активное слово подсвечено (audio.currentTime vs timings,
   requestAnimationFrame), автоскролл к слову. Кнопка входа — из ResultTabs и истории.
5. Настройки чтения (localStorage `umai.reading`): размер текста (3 ступени),
   межбуквенный/межстрочный интервал, скорость (audio.playbackRate 0.75/1/1.25),
   фон (белый/тёплый/тёмный). Панель внутри ReadingMode.
6. Fallback без таймингов (старая история): подсветка ПРЕДЛОЖЕНИЙ по равным долям
   длительности аудио — деградация, не блокер.

**Проверка**: curl `/api/tts` (тайминги в ответе, mp3 играет) → preview: seed history
через preview_eval → ReadingMode → подсветка бежит, настройки применяются.

### B. Тренажёр карточек (повторение)

7. Экран «Повторение» (mobile + desktop, из /cards): shuffle всех flashcards истории,
   флип (FlipCard переиспользовать), кнопки «Знаю» / «Ещё раз» (не знаю → в конец
   очереди), прогресс-бар, финал: «X из Y» + конфетти. recordFlip() как сейчас.
8. Кнопка озвучки вопроса через `/api/tts` (для не читающих детей).
9. Результат сессии → локальный лог активности (см. D).

**Проверка**: preview с seed-историей, полный цикл повторения на обоих девайсах.

---

## P2 — обучение и вовлечение (клиентское, параллелится)

### C. Квиз «Подбери объяснение»
10. Из key_terms истории: термин + 3 варианта объяснений (1 верный + 2 случайных
    чужих). Нужно ≥4 терминов суммарно, иначе CTA «сначала адаптируй страницу».
    Звёзды 1-3 по результату, конфетти. Чистый клиент, без backend.
11. Хаб «Игры» на /cards: Повторение | Квиз (тайлы в KidZo-стиле).

### D. Стрики и новые награды
12. Лог активности `umai.activity` (localStorage): дата при adapt/повторении/квизе.
    Стрик = подряд дней. На главной (mobile+desktop): 🔥 N дней.
    Сервер НЕ трогаем (схему stats не менять!); на новом устройстве базу стрика
    даёт history.dates после syncFromServer — задокументированный компромисс.
13. BADGES расширить: стрик 3/7 дней, «Знаток» (квиз на 3 звезды), «Читатель»
    (5 сессий ReadingMode). Аккуратно: earned(s) сейчас берёт только Stats —
    расширить сигнатуру, проверить всех импортёров BADGES (Grep).

### G. Настройки доступности (в профиле)
14. Секция «Настройки»: скорость озвучки глобально (пишет umai.reading.rate),
    «меньше анимаций» (класс на <html>, + уважать prefers-reduced-motion в CSS),
    размер шрифта приложения (html font-size 3 ступени). localStorage `umai.settings`.

---

## P3 — родитель и установка

### E. Родительский кабинет (deep-reasoner → дизайн scope-токена, потом код)
15. `POST /api/auth/parent-login {nick, parent_code}` → JWT c claim `role=parent`
    (тот же секрет; rate-limit как recover). Детские мутации parent-токеном ЗАПРЕЩЕНЫ
    (отдельная зависимость `get_current_child` vs `get_parent`).
16. `GET /api/parent/overview` → статы, активность по датам истории, created_at.
17. `POST /api/parent/change-pin {new_pin}` (авторизованный аналог recover)
    и `POST /api/parent/change-code {new_code}`.
18. UI `/parent`: вход (ник + родительский код, БЕЗ PinPad — взрослый флоу),
    дашборд: активность CSS-барами по дням, статы, смена PIN/кода. Ссылка
    «Для родителей» мелко на /login.
19. Dockerfile: если новые модули (parent.py) — добавить в COPY.

### F. PWA (пока нет Android SDK — установка через браузер)
20. manifest.json (name, иконки из имеющихся ассетов, theme #7c3aed, standalone),
    метатеги в layout. Service worker: сначала попробовать без пакета (ручной sw:
    cache-first для /_next/static + офлайн-fallback страница); next-pwa только если
    ручной конфликтует с `output: "export"`.
21. Подсказка «Установи на телефон» (mobile, beforeinstallprompt / iOS-инструкция).

**Проверка P3**: curl parent-флоу (login → overview → смена PIN → детский вход новым
PIN); preview: manifest отдаётся, sw регистрируется, /parent дашборд.

---

## P4 — если остался лимит

### H. Казахский интерфейс (каркас)
22. `lib/i18n.ts`: словарь ru/kk, `useLang()` (localStorage `umai.lang`),
    переключатель в профиле и на /login. Перевести сначала: login, главная, профиль,
    BottomNav/Sidebar. Остальные экраны — следующая итерация. TTS kk уже есть.

---

## Оркестрация (по CLAUDE.md)

| Кто | Что |
|---|---|
| deep-reasoner | §A дизайн (WordBoundary→JSON протокол, синк-алгоритм подсветки, fallback), §E дизайн (parent-scope, безопасность) |
| fast-worker ×2 параллельно | A-backend + A-frontend; затем B и C/D/G параллельно; затем E и F |
| Оркестратор (Fable) | декомпозиция, ревью спек, live-верификация (curl + preview) после КАЖДОЙ фазы, интеграционные фиксы, чекпоинт tsc |

Уроки этой сессии (применять):
- Агентов дробить на задачи ≤~15 файлов — session limit убивает большие (сегодня оба
  упали на середине; добивали через SendMessage-resume, это работает).
- GateGuard: в каждом сообщении с Edit/Write — факты (импортёры Grep'ом, API, схемы,
  цитата инструкции юзера) — иначе блок.
- preview_screenshot виснет (анимации) → preview_snapshot/eval; клики — eval `.click()`;
  после preview_resize нужен reload (matchMedia change не стреляет).
- Порт 8000 может держать стейл-процесс — netstat + kill перед стартом.
- curl.exe в PS 5.1: JSON с кириллицей — через @file (Write в scratchpad), ASCII — inline `\"`.

## Проверка в конце сессии (обязательный e2e)

1. uvicorn + preview: логин testkid/4321 → seed history → ReadingMode с подсветкой →
   повторение карточек → квиз → стрик на главной вырос.
2. Родитель: parent-login → дашборд → смена PIN → детский вход новым PIN.
3. `npx tsc --noEmit` чистый; `python -c "from main import app"` чистый.
4. Docker НЕ собираем (нет демона?) — только консистентность COPY.

## Блокеры на юзере (спросить в начале сессии, НЕ блокируют P1-P4)

- Хостинг backend (Railway/Fly/VPS + аккаунт) — деплой отдельной сессией.
- ANTHROPIC_API_KEY / OPENAI_API_KEY — оживит /api/adapt (и timings в нём).
- Android Studio/JDK — apk (ANDROID_SETUP.md). iOS — нужен Mac.

## Что НЕ трогаем

- Пайплайн OCR→LLM (services/llm.py, ocr.py) — только tts.py расширяем.
- Схему БД users/stats/history — parent-фичи работают на существующих полях.
- Auth-флоу ребёнка (register/login/recover), rate-limiter, sync-слой profile.ts.
- KidZo-дизайн, Capacitor-конфиг, Dockerfile-структуру (только COPY при новых модулях).
