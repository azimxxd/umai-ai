# Android: что уже готово и что сделать руками

## Уже готово (в репо)

- `frontend/next.config.js` — `output: "export"` (статический бандл в `out/`).
- Capacitor 8 инициализирован: `frontend/capacitor.config.ts` (appId `kz.umai.app`, сплэш и статус-бар в фирменном фиолетовом `#7c3aed`, без `server.url` — приложение носит бандл с собой).
- Нативный проект: `frontend/android/` (плагины camera, filesystem, splash-screen, status-bar подключены, web-ассеты синкнуты).
- Разрешения в `AndroidManifest.xml` для камеры/галереи добавлены.
- Камера в UI: на устройстве зона загрузки показывает «Сфотографировать» (нативная камера) и «Выбрать из галереи»; плитка «Сфотографировать» на главной ведёт в workspace с автозапуском камеры.
- npm-скрипт: `npm run build:mobile` = `next build && cap sync android`.

## Чего на этой машине нет

Java/JDK, Android Studio, Android SDK — **сборка apk пока невозможна**.

## Шаги (один раз)

1. Установить [Android Studio](https://developer.android.com/studio) (JDK идёт в комплекте).
2. Открыть проект: Android Studio → Open → `umai-web-app/frontend/android`.
3. Дождаться Gradle sync (первый раз качает SDK — долго).

## Каждая сборка

```powershell
cd umai-web-app/frontend
# ВАЖНО: API-адрес вшивается в бандл на этапе build
$env:NEXT_PUBLIC_API_URL = "https://<прод-адрес-бэкенда>"   # см. backend/DEPLOY.md
npm run build:mobile
npx cap open android    # или run: npx cap run android (эмулятор/устройство)
```

В Android Studio: Run ▶ на эмуляторе или устройстве; релизный apk/aab — Build → Generate Signed Bundle/APK.

## Не забыть

- Без развёрнутого бэкенда (см. `backend/DEPLOY.md`) приложение на устройстве не сможет адаптировать страницы: `localhost:8000` с телефона недоступен.
- Иконка приложения: `npx @capacitor/assets generate` из png-логотипа (логотип пока не сгенерирован — нужен OPENAI_API_KEY для `scripts/generate_kidzo_assets.py` или готовый png в `frontend/assets/`).
- Аудио-озвучка в WebView: проверить на реальном устройстве (обычный `<audio>`, должен работать).
- iOS: нужен Mac + Xcode (`npx cap add ios`), на Windows недоступно.
