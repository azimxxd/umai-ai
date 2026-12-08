"use client";

/** Minimal ru/kk i18n scaffold for the login/home/profile/nav screens.
 *
 * Mirrors the SSR-safe localStorage pattern of settings.ts/reading.ts, and
 * the event-listener re-render pattern of useProfileSync.ts (useProfileTick).
 * Scope (per NEXT_SESSION_PLAN.md §H, item 22): login, home, profile,
 * BottomNav/DesktopShell only. Other screens stay Russian this iteration.
 */

import { useCallback, useEffect, useState } from "react";
import { READING_STRINGS } from "./i18n-reading";

export type Lang = "ru" | "kk";

const KEY = "umai.lang";
const EVENT_NAME = "umai:lang-changed";
const DEFAULT_LANG: Lang = "ru";

function isLang(v: unknown): v is Lang {
  return v === "ru" || v === "kk";
}

/** SSR-safe read. Falls back to "ru" on the server, when unset, or on any
 * storage error (private mode / quota / corrupt value). */
export function getLang(): Lang {
  if (typeof window === "undefined") return DEFAULT_LANG;
  try {
    const raw = window.localStorage.getItem(KEY);
    return isLang(raw) ? raw : DEFAULT_LANG;
  } catch {
    return DEFAULT_LANG;
  }
}

/** Persists the language and notifies same-tab listeners (useLang) via a
 * custom event — localStorage's own "storage" event only fires in OTHER
 * tabs, same as the profile-sync pattern this mirrors. */
export function setLang(lang: Lang): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(KEY, lang);
  } catch {
    // storage full/blocked — language switch is best-effort, never throw
  }
  window.dispatchEvent(new Event(EVENT_NAME));
}

/** Dictionary for the P4 §H scope: login, home, profile, nav. Keys are
 * semantic (screen.role) so screens read as intent, not literal RU text. */
const STRINGS: Record<Lang, Record<string, string>> = {
  ru: {
    ...READING_STRINGS.ru,
    "sync.pending": "Изменения сохранены на устройстве. Синхронизируем их после восстановления соединения и входа.",
    "sync.error": "Не удалось сохранить или отправить изменения. Проверьте соединение и свободное место, затем повторите действие.",
    "sync.signIn": "Войти",
    "quality.sourceOnly": "Упрощение не готово. Показываем исходный текст; упражнения пока недоступны. Можно повторить обработку страницы.",
    "quality.review": "Перед занятием взрослому стоит проверить текст и объяснения по странице учебника.",
    "parent.profile.estimates": "Приблизительная автооценка по распознаванию речи. Самоотчёты и старые попытки без источника оценки не учитываются. Сравниваем один язык и уровень текста.",
    "parent.profile.unmeasured": "Занятия сохранены, но точность и скорость пока не измерены.",
    // Language switcher
    "lang.ru": "РУС",
    "lang.kk": "ҚАЗ",
    "lang.switch": "Язык",

    // Nav (BottomNav / DesktopShell sidebar)
    "cards.open": "Открыть",
    "cards.hide": "Свернуть",
    "nav.home": "Главная",
    "nav.read": "Сканировать",
    "nav.play": "Занятия",
    "nav.me": "Я",
    "nav.aria": "Основная навигация",
    "nav.logoHome": "Umai.AI: на главную",
    "nav.level": "Твой уровень",
    "nav.pagesLeft": "Ещё {n} стр. до {level} уровня",
    "nav.hello": "Привет, {name}!",
    "nav.profileLink": "Профиль",

    // Cards / games hub
    "cards.title": "Занятия",
    "cards.aria": "Центр занятий",
    "cards.backHome": "На главную",
    "cards.group.scan": "Сканировать",
    "cards.group.scan.description": "Сфотографировать страницу",
    "cards.group.speech": "Речь",
    "cards.group.speech.description": "Скороговорки, дыхание и звуки",
    "cards.group.cards": "Карточки",
    "cards.group.cards.description": "Повторение и квиз",
    "cards.group.reward": "Награды",
    "cards.group.reward.description": "Прогресс и награды",
    "cards.tile.practice": "Повторение",
    "cards.tile.quiz": "Квиз",
    "cards.tile.twisters": "Скороговорки",
    "cards.tile.breath": "Задуй свечу",
    "cards.tile.warmup": "Разминка",
    "cards.tile.letters": "Буквы → слово",
    "cards.tile.soundStart": "Звук в начале",
    "cards.tile.pairs": "Близкие звуки",
    "cards.tile.stories": "Сказки",

    // Letters game
    "letters.title": "Буквы → слово",
    "letters.subtitle": "Собери слово и скажи вслух",
    "letters.aria": "Буквы в слово",
    "letters.status": "Слово {current} из {total}",
    "letters.listen.loading": "Загружаем...",
    "letters.tray.aria": "Буквы для сборки слова",
    "letters.hint.retry": "Почти! Проверь порядок букв",
    "letters.hint.tryAgain": "Собрать заново",
    "letters.say.prompt": "Молодец! Теперь скажи слово «{word}» вслух",
    "letters.result.3": "Ты собрал все слова просто отлично!",
    "letters.result.2": "Хорошая работа со словами!",
    "letters.result.1": "Молодец, что потренировался!",
    "letters.empty.aria": "Нет слов для тренировки",
    "letters.empty.title": "Слова пока не готовы",
    "letters.empty.body": "Попробуй зайти чуть позже.",

    // Sound-start game
    "soundStart.title": "Звук в начале",
    "soundStart.subtitle": "Найди все предметы на нужный звук",
    "soundStart.aria": "Игра «Звук в начале»",
    "soundStart.status": "Раунд {current} из {total}",
    "soundStart.prompt": "Найди всё на звук [{sound}]",
    "soundStart.instructionPhrase": "Найди все предметы на звук {sound}",
    "soundStart.listen": "Послушать задание",
    "soundStart.listen.loading": "Загружаем...",
    "soundStart.grid.aria": "Предметы для выбора",
    "soundStart.check": "Готово",
    "soundStart.next": "Дальше",
    "soundStart.feedback.all": "Ты нашёл всё! Молодец!",
    "soundStart.feedback.missed": "Ещё есть: {words}",
    "soundStart.result.3": "Ты настоящий знаток звуков!",
    "soundStart.result.2": "Отличная работа!",
    "soundStart.result.1": "Молодец, что старался!",

    // Pairs game
    "pairs.title": "Близкие звуки",
    "pairs.subtitle": "Слушай внимательно и выбирай",
    "pairs.aria": "Игра «Близкие звуки»",
    "pairs.status": "Раунд {current} из {total}",
    "pairs.options.aria": "Варианты ответа",
    "pairs.listen.loading": "Загружаем...",
    "pairs.listen.playing": "Слушаем...",
    "pairs.feedback.correct": "Верно!",
    "pairs.feedback.incorrect": "Правильно было: «{word}»",
    "pairs.empty.aria": "Нет пар для тренировки",
    "pairs.empty.title": "Пар пока нет",
    "pairs.empty.body": "Загляни позже. Скоро добавим больше слов.",
    "pairs.result.3": "Отличный слух!",
    "pairs.result.2": "Хорошая тренировка!",
    "pairs.result.1": "Молодец, что старался!",

    // Stories game
    "stories.title": "Сказки с вопросами",
    "stories.subtitle": "Послушай сказку и ответь голосом",
    "stories.pick.aria": "Выбор сказки",
    "stories.pick.title": "Выбери сказку",
    "stories.read.aria": "Слушаем сказку",
    "stories.ask.aria": "Вопросы по сказке",
    "stories.loading": "Готовим озвучку…",
    "stories.play": "Слушать",
    "stories.pause": "Пауза",
    "stories.restart": "Сначала",
    "stories.audioUnavailable": "Озвучка недоступна. Можно прочитать самому.",
    "stories.listenHint": "Слушай и следи за словами",
    "stories.toQuestions": "Готово! К вопросам",
    "stories.qStatus": "Вопрос {current} из {total}",
    "stories.tryAgain": "Попробуй сказать ещё раз",
    "stories.answerIs": "Правильный ответ: {answer}",
    "stories.next": "Дальше",

    // Speech sound picker
    "speech.settings.title": "Тренируем звуки",
    "speech.settings.empty": "Звуки не выбраны",
    "speech.settings.change": "Изменить звуки",
    "soundPicker.aria": "Выбор звуков для тренировки",
    "soundPicker.title": "Какие звуки тренируем?",
    "soundPicker.description": "Выбери один или несколько. Поменять можно позже",
    "soundPicker.done": "Готово",
    "soundPicker.oneToday": "1 звук сегодня",
    "soundPicker.listenSound": "Послушать звук {sound}",
    "soundPicker.twisters.aria": "Выбор звуков для скороговорок",
    "soundPicker.twisters.title": "Выбери звуки",
    "soundPicker.twisters.description": "Для скороговорок",
    "soundPicker.start": "Поехали",
    "soundPicker.playing": "Слушаем...",
    "soundPicker.audioError": "Не удалось озвучить звук. Попробуй позже.",

    // Speech games
    "speech.common.back": "Назад",
    "speech.common.again": "Ещё раз",
    "speech.common.restart": "Начать заново",
    "speech.defaultSound": "Р",
    "twister.empty.aria": "Нет скороговорок",
    "twister.empty.title": "Скороговорок пока нет",
    "twister.empty.body": "Выбери звуки для тренировки.",
    "twister.empty.select": "Выбрать звуки",
    "twister.result.aria": "Результат тренировки",
    "twister.stars.aria": "{stars} из 3 звёзд",
    "twister.result.3": "Ты настоящий скороговорщик!",
    "twister.result.2": "Отличная тренировка!",
    "twister.result.1": "Молодец, что тренировался!",
    "twister.more": "Ещё",
    "twister.more.loading": "Придумываем...",
    "twister.aria": "Скороговорка",
    "twister.status": "Сначала послушай, потом попробуй. Фраза {current} из {total}",
    "twister.gentleAttempt": "Можно спокойно повторить. Попытка {attempt} из {max}",
    "twister.feedback.great": "Отлично!",
    "twister.feedback.good": "Почти получилось!",
    "twister.feedback.retry": "Давай ещё разок",
    "twister.micUnavailable": "Микрофон недоступен.",
    "twister.aiBusy": "ИИ отдыхает, попробуй позже.",
    "twister.aiFailed": "Не получилось придумать новые. Попробуй ещё раз.",
    "twister.serverUnavailable": "Сервер недоступен. Попробуй позже.",
    "twister.guest": "Войдите, чтобы услышать эталон.",
    "twister.voiceError": "Не удалось озвучить. Попробуй ещё раз.",
    "twister.listen.loading": "Загружаем...",
    "twister.listen": "Послушать",
    "twister.stop": "Стоп",
    "twister.try": "Попробуй",
    "twister.self.good": "Получилось",
    "twister.self.retry": "Ещё раз",
    "twister.noMic": "Микрофонная проверка недоступна в этом браузере",
    "breath.mic.permission": "Микрофон не включился. Нажми «Попробовать снова», когда будешь готов.",
    "breath.mic.notFound": "Микрофон не найден. Попробуй на устройстве с микрофоном.",
    "breath.mic.generic": "Не получилось включить микрофон. Попробуй ещё раз, когда будешь готов.",
    "breath.mic.unsupported": "Этот браузер не умеет включать микрофон. Попробуй другое устройство.",
    "breath.candle.extinguished": "Свеча потушена",
    "breath.candle.burning": "Горящая свеча",
    "breath.result.aria": "Результат дыхательной тренировки",
    "breath.result.title": "Ты задул 5 свечей!",
    "breath.result.body": "Дыхание получилось ровным и сильным. Можно сыграть ещё один раз.",
    "breath.aria": "Задуй свечу",
    "breath.counter": "Свеча {current} из {total}",
    "breath.status.active": "Отлично, держи ветерок!",
    "breath.status.idle": "Дуй мягко и ровно",
    "breath.hold": "Держи выдох 3 секунды",
    "breath.mic.loading": "Включаем микрофон...",
    "breath.mic.ready": "Микрофон готов",
    "breath.mic.idle": "Готовим свечу",
    "breath.mic.retry": "Попробовать снова",
    "warmup.result.aria": "Результат разминки",
    "warmup.result.title": "Разминка готова!",
    "warmup.result.body": "Язычок и губки отлично разогрелись.",
    "warmup.aria": "Артикуляционная разминка",
    "warmup.progress": "Упражнение {current} из {total}",
    "warmup.secondsCount": "{seconds} секунд",
    "warmup.guest": "Войдите, чтобы услышать подсказку.",
    "warmup.voiceError": "Озвучка задумалась. Попробуй ещё раз.",
    "warmup.voiceLoading": "Озвучиваем...",
    "warmup.playSound": "Озвучить",
    "warmup.start": "Начали",
    "warmup.skip": "Пропустить",
    "warmup.timer": "Таймер",
    "warmup.seconds": "секунд",

    // Shared speech mechanics (voice answer + game result)
    "voice.listen": "Послушать",
    "voice.tryIt": "Скажи",
    "voice.listening": "Слушаю...",
    "voice.stop": "Стоп",
    "voice.self.ok": "Получилось",
    "voice.self.retry": "Ещё раз",
    "voice.noMic": "Микрофонная проверка недоступна в этом браузере",
    "result.title": "Молодец!",
    "result.again": "Ещё раз",
    "result.toGames": "К занятиям",
    "result.stars.aria": "{stars} из 3 звёзд",

    // Login — headings
    "login.title.login": "С возвращением!",
    "login.title.register": "Новый профиль",
    "login.title.recover": "Восстановить PIN",

    // Login — fields
    "login.nick.label": "Твой ник",
    "login.name.label": "Как тебя зовут? (необязательно)",
    "login.name.placeholder": "Имя",
    "login.avatar.aria": "Выбор аватара",
    "login.avatar.aria.one": "Аватар {a}",
    "login.parentCode.register.label": "Родительский код (для восстановления PIN)",
    "login.parentCode.placeholder": "Необязательно",
    "login.parentCode.hint": "Необязательно, но поможет восстановить PIN",
    "login.parentCode.recover.label": "Родительский код",
    "login.pin.label": "PIN-код",
    "login.pin.newLabel": "Новый PIN",
    "login.pin.needNick": "Сначала напиши ник",
    "pin.status": "Введено {n} из {total} цифр PIN",
    "pin.digit": "Цифра {d}",
    "pin.back": "Стереть последнюю цифру",
    "login.busy": "Секундочку…",
    "login.error.generic": "Что-то пошло не так. Попробуй ещё раз.",

    // Login — links / actions
    "login.link.forgotPin": "Забыл PIN?",
    "login.link.register": "Новый ученик? Создать профиль",
    "login.link.backToLogin": "Уже есть профиль? Войти",
    "login.guest": "Играть без входа",
    "login.parentLink": "Для родителей",

    // Home — greeting
    "home.greeting": "Привет, {name}!",
    "home.subgreeting": "Готов немного поучиться?",
    "home.level": "{level} ур.",
    "home.streak": "{n} {unit}",
    "home.streak.aria": "Стрик: {n} {unit} подряд",
    "home.streak.day": "день",
    "home.streak.days": "дней",
    "home.streak.daysInARow": "подряд",

    // Home — progress path (single growth-metaphor meter, mascot + steps)
    "progress.aria": "Твой путь: уровень {level}, осталось {n} шаг.",
    "progress.stepsLeft": "Ещё {n} шаг. до нового уровня",

    // Home — task of the day
    "home.task.aria": "Задание дня",
    "home.task.label": "Задание дня",
    "home.task.prompt": "Переверни карточку и проверь себя",
    "home.task.first.aria": "Первое задание",
    "home.task.first.title": "Начнём приключение!",
    "home.task.first.body": "Сфотографируй первую страницу, и здесь появится задание дня.",
    "home.task.first.cta": "Сделай первую адаптацию",
    "home.task.empty.title": "Карточек ещё нет",
    "home.task.empty.body": "Сфотографируй страницу, и здесь появятся карточки для повторения.",
    "home.task.empty.cta": "Новая страница",

    // Home — action grid
    "home.actions.aria": "Быстрые действия",
    "home.action.newPage": "Новая страница",
    "home.action.capturePage": "Сфотографировать страницу",
    "home.action.play": "Занятия",

    // Home — week progress
    "home.week.aria": "Прогресс недели",
    "home.week.title": "На этой неделе",
    "home.week.unit": "стр.",
    "home.week.empty": "Пока пусто. Сфотографируй страницу, чтобы начать неделю.",
    "home.week.done": "Ты выполнил цель недели! Молодец!",
    "home.week.remaining": "Ещё {n} стр. до цели недели",

    // Home — next activity suggestion ("Сегодня: ...")
    "home.next.aria": "Задание на сегодня",
    "home.next.label": "Сегодня",
    "home.next.start.title": "Отсканируй первую страницу",
    "home.next.read.title": "Прочитай 1 страницу",
    "home.next.practice.title": "Повтори карточки",
    "home.next.quiz.title": "Пройди квиз",
    "home.next.done.title": "Всё готово!",
    "home.next.done.body": "Ты молодец сегодня. Приходи завтра!",

    // Home (desktop) — hero
    "home.hero.badge": "Umai.AI",
    "home.hero.title1": "Читаем сегодняшнюю",
    "home.hero.title2": "страницу вместе",
    "home.hero.subtitle": "Сфотографируй страницу учебника. Умай перескажет её проще, объяснит трудные слова и прочитает вслух.",
    "home.hero.cta": "Сфотографировать страницу",

    // Home — AI pipeline & capabilities
    "home.ai.badge": "Работает на ИИ",
    "home.ai.flow.title": "Магия ИИ в 3 шага",
    "home.ai.flow.step1": "Фото страницы",
    "home.ai.flow.step2": "ИИ упрощает и объясняет",
    "home.ai.flow.step3": "Читаем вслух и играем",
    "home.ai.caps.title": "Что умеет Умай",
    "home.ai.caps.aria": "Возможности ИИ",
    "home.ai.cap.simplify": "Упрощает текст",
    "home.ai.cap.explain": "Объясняет трудные слова",
    "home.ai.cap.read": "Читает вслух",
    "home.ai.cap.listen": "Слышит твой голос",
    "home.ai.hero.caption": "Умай перескажет проще и прочитает вслух",

    // Home (desktop) — recent
    "home.recent.aria": "Недавние адаптации",
    "home.recent.title": "Мои страницы",
    "home.recent.empty.title": "Пока пусто",
    "home.recent.empty.body": "Здесь появятся страницы, которые ты сфотографируешь.",
    "home.recent.start": "Новая страница",
    "home.recent.fallback": "Адаптированная страница",

    // Home (desktop) — stats
    "home.stats.aria": "Статистика",
    "home.stats.title": "Твоя статистика",
    "home.stats.adapted": "Страницы адаптированы",
    "home.stats.flipped": "Карточки перевёрнуты",
    "home.stats.listened": "Озвучек прослушано",

    // Workspace
    "workspace.backHome": "На главную",
    "workspace.title": "Новая страница",
    "workspace.subtitle": "Фото страницы станет уроком",
    "upload.aria": "Загрузка фото страницы: перетащи файл или нажми, чтобы выбрать",
    "upload.drop.title": "Перетащи фото страницы сюда",
    "upload.drop.hint": "или нажми, чтобы выбрать файл",
    "upload.formats": "PNG или JPEG до 10 МБ",
    "upload.gallery": "Выбрать из галереи",
    "upload.camera": "Сфотографировать",
    "upload.native.title": "Загрузи фото страницы учебника",
    "upload.preview.alt": "Фото загруженной страницы учебника",
    "workspace.language.kk": "Қазақша",
    "workspace.language.ru": "Русский",
    "workspace.step.aria": "Шаги работы со страницей",
    "workspace.step.photo": "Фото",
    "workspace.step.adapt": "Урок",
    "workspace.step.read": "Читаем",
    "workspace.captureCta": "Сфотографировать страницу",
    "workspace.upload.aria": "Загрузка страницы учебника",
    "workspace.action.adapt": "Сделать урок",
    "workspace.action.adapting": "Готовим урок…",
    "workspace.action.reset": "Сбросить",
    "workspace.result.aria": "Урок по странице",
    "workspace.result.title": "Урок",
    "workspace.error.retry": "Попробовать снова",
    "workspace.history.title": "Недавние",
    "workspace.history.lang.kk": "ҚАЗ",
    "workspace.history.lang.ru": "РУС",
    "workspace.empty.title": "Здесь появится урок",
    "workspace.empty.body": "Добавь фото страницы слева и нажми «Сделать урок». Это займёт около 20 секунд.",
    "workspace.mode.understand": "Понять урок",
    "workspace.mode.learn": "Научиться читать",
    "workspace.mode.understandHint": "Максимально простой текст",
    "workspace.mode.learnHint": "Настоящий текст учебника с поддержкой",

    // Result
    "result.textListen": "Читать и слушать",
    "result.listen": "Слушать",
    "result.dictionary": "Словарь",
    "result.cards": "Карточки",
    "result.training": "Тренировка",
    "result.backToText": "К тексту",
    "result.sections.aria": "Разделы результата",
    "result.drill.progress": "Слово {current} из {total}",
    "result.drill.loading": "Готовим тренировку...",
    "result.drill.empty": "В этом тексте мало длинных слов для тренировки.",
    "result.drill.error": "Не удалось открыть тренировку. Попробуй ещё раз.",
    "result.drill.guest": "Войди, чтобы открыть тренировку.",
    "result.drill.quota": "Слишком много запросов. Попробуй чуть позже.",
    "result.drill.retry": "Повторить",
    "result.drill.listen": "Послушать",
    "result.drill.read": "Прочитал!",
    "result.drill.finished": "{n} слов натренировано",
    "result.drill.readPage": "Теперь прочитай страницу сам",
    "result.drill.restart": "Заново",
    "result.drill.audioUnavailable": "Озвучка недоступна. Можно читать самому.",
    "result.drill.stepListen": "Послушай слово целиком",
    "result.drill.stepSyllables": "Посмотри на слоги",
    "result.drill.stepBuild": "Собери слово",
    "result.drill.stepPhrase": "Прочитай слово в предложении",
    "result.drill.stepMeaning": "Что означает это слово?",
    "result.drill.celebration": "Отлично! Слово собрано!",
    "result.drill.wordProgress": "{current} из {total}",
    "result.drill.continue": "Дальше",

    // Result v2 — source text toggle, comprehension questions, term extras
    "result.source.title": "Исходный текст (после распознавания)",
    "result.source.hint": "Так страница выглядит до упрощения",
    "result.q.title": "Вопросы",
    "result.q.type.fact": "Факт",
    "result.q.type.sequence": "Порядок",
    "result.q.type.cause": "Причина",
    "result.q.type.vocab": "Слово",
    "result.q.type.inference": "Вывод",
    "result.q.type.find_evidence": "Найди в тексте",
    "result.q.showHint": "Подсказка",
    "result.q.showAnswer": "Показать ответ",
    "result.q.evidence": "Где это в тексте",
    "result.q.correct": "Верно!",
    "result.q.tryAgain": "Попробуй ещё",
    "result.term.example": "Например",
    "result.term.base": "Словарная форма",

    // Profile
    "profile.title": "Профиль",
    "profile.avatar.aria": "Аватар и имя",
    "profile.avatar.display": "Аватар: {a}",
    "profile.name.editAria": "Имя ученика",
    "profile.name.editHint": "Имя: {name}. Нажмите, чтобы изменить",
    "profile.name.default": "Ученик",
    "profile.level.aria": "Уровень",
    "profile.level.title": "Твой уровень",
    "profile.level.pagesLeft": "Ещё {n} стр. до нового уровня",
    "profile.badges.aria": "Награды",
    "profile.badges.title": "Награды",
    "profile.badges.earned": "получена",
    "profile.badges.notEarned": "ещё не получена",
    "profile.badges.count": "{n} из {total}",
    "profile.progress.aria": "Прогресс обучения",
    "profile.progress.title": "Твой прогресс",
    "profile.progress.pages": "Страниц разобрано",
    "profile.progress.pages.unit": "адаптировано",
    "profile.progress.cards": "Карточек открыто",
    "profile.progress.cards.unit": "перевёрнуто",
    "profile.progress.audio": "Текстов прослушано",
    "profile.progress.audio.unit": "прослушано",

    // Profile — settings
    "settings.aria": "Настройки",
    "settings.title": "Настройки",
    "settings.rate.title": "Скорость озвучки",
    "settings.rate.slow": "Медленно",
    "settings.rate.normal": "Обычно",
    "settings.rate.fast": "Быстро",
    "settings.reduceMotion": "Меньше анимаций",
    "settings.darkTheme": "Тёмная тема",
    "settings.fontSize.title": "Размер шрифта",
    "settings.fontSize.a": "A",
    "settings.fontSize.aa": "AA",
    "settings.fontSize.aaa": "AAA",

    // Accessibility onboarding (first-run card)
    "a11yOnboarding.aria": "Настройки удобства",
    "a11yOnboarding.title": "Настроим под тебя?",
    "a11yOnboarding.body": "Эти настройки можно поменять в любой момент в профиле.",
    "a11yOnboarding.reduceMotion": "Меньше анимаций?",
    "a11yOnboarding.largerText": "Крупнее текст?",
    "a11yOnboarding.done": "Готово",
    "a11yOnboarding.skip": "Пропустить",

    // First-run story tutorial (4 slides)
    "tutorial.aria": "Обучение",
    "tutorial.step": "Шаг {n} из {total}",
    "tutorial.skip": "Пропустить",
    "tutorial.next": "Дальше",
    "tutorial.back": "Назад",
    "tutorial.start": "Начать!",
    "tutorial.replay": "Как играть?",
    "tutorial.s0.title": "Привет! Я Умай.",
    "tutorial.s0.body": "Покажу за минуту, как здесь читать и играть.",
    "tutorial.s1.title": "Сфоткай страницу книги",
    "tutorial.s1.body": "ИИ превратит её в простую сказку, словарик и карточки.",
    "tutorial.s2.title": "Слушай и читай вслух",
    "tutorial.s2.body": "Слова подсвечиваются. Читай вместе с голосом.",
    "tutorial.s3.title": "Играй и собирай звёзды",
    "tutorial.s3.body": "Карточки, викторина и весёлые игры со звуками.",

    // Parent cabinet — reading profile card
    "parent.profile.title": "Профиль чтения",
    "parent.profile.level.beginner": "Начинает",
    "parent.profile.level.growing": "Растёт",
    "parent.profile.level.confident": "Уверенно",
    "parent.profile.wcpm": "слов/мин",
    "parent.profile.accuracy": "Точность",
    "parent.profile.missedWords": "Трудные слова",
    "parent.profile.letters": "Трудные буквы",
    "parent.profile.empty": "Пока мало данных. Попросите ребёнка почитать вслух",
  },
  kk: {
    ...READING_STRINGS.kk,
    "sync.pending": "Өзгерістер құрылғыда сақталды. Байланыс пен кіру қалпына келгенде оларды синхрондаймыз.",
    "sync.error": "Өзгерістерді сақтау немесе жіберу мүмкін болмады. Байланыс пен бос орынды тексеріп, әрекетті қайталаңыз.",
    "sync.signIn": "Кіру",
    "quality.sourceOnly": "Жеңілдетілген мәтін дайын емес. Бастапқы мәтін көрсетіледі; жаттығулар әзірге қолжетімсіз. Бетті қайта өңдеуге болады.",
    "quality.review": "Сабақ алдында ересек адам мәтін мен түсіндірмелерді оқулық бетімен салыстырып тексергені жөн.",
    "parent.profile.estimates": "Сөйлеуді тануға негізделген шамамен автоматты бағалау. Өзіндік есеп пен бағалау көзі белгісіз ескі әрекеттер есепке алынбайды. Бір тіл мен мәтін деңгейі салыстырылады.",
    "parent.profile.unmeasured": "Сабақтар сақталды, бірақ дәлдік пен жылдамдық әлі өлшенген жоқ.",
    // Language switcher
    "lang.ru": "РУС",
    "lang.kk": "ҚАЗ",
    "lang.switch": "Тіл",

    // Nav
    "cards.open": "Ашу",
    "cards.hide": "Жабу",
    "nav.home": "Басты бет",
    "nav.read": "Жаңа бет",
    "nav.play": "Жаттығулар",
    "nav.me": "Мен",
    "nav.aria": "Негізгі навигация",
    "nav.logoHome": "Umai.AI: басты бетке",
    "nav.level": "Сенің деңгейің",
    "nav.pagesLeft": "{level}-деңгейге дейін {n} бет қалды",
    "nav.hello": "Сәлем, {name}!",
    "nav.profileLink": "Профиль",

    // Cards / games hub
    "cards.title": "Жаттығулар",
    "cards.aria": "Жаттығулар орталығы",
    "cards.backHome": "Басты бетке",
    "cards.group.scan": "Сканерлеу",
    "cards.group.scan.description": "Бетті суретке түсіру",
    "cards.group.speech": "Сөйлеу",
    "cards.group.speech.description": "Жаңылтпаштар, тыныс және дыбыстар",
    "cards.group.cards": "Карточкалар",
    "cards.group.cards.description": "Қайталау және квиз",
    "cards.group.reward": "Марапаттар",
    "cards.group.reward.description": "Прогресс және марапаттар",
    "cards.tile.practice": "Қайталау",
    "cards.tile.quiz": "Квиз",
    "cards.tile.twisters": "Жаңылтпаштар",
    "cards.tile.breath": "Шамды үрле",
    "cards.tile.warmup": "Жаттығу",
    "cards.tile.letters": "Әріптен сөзге",
    "cards.tile.soundStart": "Дыбыс басында",
    "cards.tile.pairs": "Жақын дыбыстар",
    "cards.tile.stories": "Ертегілер",

    // Letters game
    "letters.title": "Әріптен сөзге",
    "letters.subtitle": "Сөзді құрастырып, дауыстап айт",
    "letters.aria": "Әріптен сөзге құрастыру",
    "letters.status": "{total} сөздің {current}-і",
    "letters.listen.loading": "Жүктеп жатырмыз...",
    "letters.tray.aria": "Сөзді құрастыруға арналған әріптер",
    "letters.hint.retry": "Жақсы болды! Әріптердің ретін тексер",
    "letters.hint.tryAgain": "Қайта құрастыру",
    "letters.say.prompt": "Жарайсың! Енді «{word}» сөзін дауыстап айт",
    "letters.result.3": "Барлық сөзді керемет құрастырдың!",
    "letters.result.2": "Сөздермен жақсы жұмыс істедің!",
    "letters.result.1": "Жаттығуға тырысқаның жарайды!",
    "letters.empty.aria": "Жаттығуға сөз жоқ",
    "letters.empty.title": "Сөздер әлі дайын емес",
    "letters.empty.body": "Сәл кейінірек қайта кіріп көр.",

    // Sound-start game
    "soundStart.title": "Дыбыс басында",
    "soundStart.subtitle": "Керекті дыбысқа сай барлық затты тап",
    "soundStart.aria": "«Дыбыс басында» ойыны",
    "soundStart.status": "{current}/{total} раунд",
    "soundStart.prompt": "[{sound}] дыбысына сай затты тап",
    "soundStart.instructionPhrase": "{sound} дыбысына сай барлық затты тап",
    "soundStart.listen": "Тапсырманы тыңдау",
    "soundStart.listen.loading": "Жүктеп жатырмыз...",
    "soundStart.grid.aria": "Таңдауға арналған заттар",
    "soundStart.check": "Дайын",
    "soundStart.next": "Келесі",
    "soundStart.feedback.all": "Барлығын таптың! Жарайсың!",
    "soundStart.feedback.missed": "Тағы бар: {words}",
    "soundStart.result.3": "Сен нағыз дыбыс шебері екенсің!",
    "soundStart.result.2": "Өте жақсы жұмыс!",
    "soundStart.result.1": "Тырысқаның үшін жарайсың!",

    // Pairs game
    "pairs.title": "Жақын дыбыстар",
    "pairs.subtitle": "Мұқият тыңда да таңда",
    "pairs.aria": "«Жақын дыбыстар» ойыны",
    "pairs.status": "{current}/{total} раунд",
    "pairs.options.aria": "Жауап нұсқалары",
    "pairs.listen.loading": "Жүктеп жатырмыз...",
    "pairs.listen.playing": "Тыңдап жатырмыз...",
    "pairs.feedback.correct": "Дұрыс!",
    "pairs.feedback.incorrect": "Дұрысы: «{word}»",
    "pairs.empty.aria": "Жаттығуға арналған жұп жоқ",
    "pairs.empty.title": "Әзірге жұп жоқ",
    "pairs.empty.body": "Кейінірек қайта кел. Жақында көбірек сөз қосамыз.",
    "pairs.result.3": "Керемет есту қабілеті!",
    "pairs.result.2": "Жақсы жаттығу!",
    "pairs.result.1": "Тырысқаның үшін жарайсың!",

    // Stories game
    "stories.title": "Сұрақты ертегілер",
    "stories.subtitle": "Ертегіні тыңдап, дауыспен жауап бер",
    "stories.pick.aria": "Ертегіні таңдау",
    "stories.pick.title": "Ертегіні таңда",
    "stories.read.aria": "Ертегіні тыңдаймыз",
    "stories.ask.aria": "Ертегі бойынша сұрақтар",
    "stories.loading": "Дыбысты дайындап жатырмыз…",
    "stories.play": "Тыңдау",
    "stories.pause": "Кідірту",
    "stories.restart": "Басынан",
    "stories.audioUnavailable": "Дыбыс қолжетімсіз. Өзің оқып көр.",
    "stories.listenHint": "Тыңда да, сөздерді қадағала",
    "stories.toQuestions": "Дайын! Сұрақтарға",
    "stories.qStatus": "{total} сұрақтың {current}-сі",
    "stories.tryAgain": "Тағы да айтып көр",
    "stories.answerIs": "Дұрыс жауабы: {answer}",
    "stories.next": "Әрі қарай",

    // Speech sound picker
    "speech.settings.title": "Дыбыстарды жаттықтырамыз",
    "speech.settings.empty": "Дыбыстар таңдалмаған",
    "speech.settings.change": "Дыбыстарды өзгерту",
    "soundPicker.aria": "Жаттығу дыбыстарын таңдау",
    "soundPicker.title": "Қандай дыбыстарды жаттықтырамыз?",
    "soundPicker.description": "Бір немесе бірнеше дыбысты таңда. Кейін өзгертуге болады",
    "soundPicker.done": "Дайын",
    "soundPicker.oneToday": "Бүгін 1 дыбыс",
    "soundPicker.listenSound": "{sound} дыбысын тыңдау",
    "soundPicker.twisters.aria": "Жаңылтпаш дыбыстарын таңдау",
    "soundPicker.twisters.title": "Дыбыстарды таңда",
    "soundPicker.twisters.description": "Жаңылтпаштарға арналған",
    "soundPicker.start": "Бастайық",
    "soundPicker.playing": "Тыңдап жатырмыз...",
    "soundPicker.audioError": "Дыбысты ойнату мүмкін болмады. Кейін қайталап көр.",

    // Speech games
    "speech.common.back": "Артқа",
    "speech.common.again": "Тағы бір рет",
    "speech.common.restart": "Қайта бастау",
    "speech.defaultSound": "Р",
    "twister.empty.aria": "Жаңылтпаш жоқ",
    "twister.empty.title": "Әзірге жаңылтпаш жоқ",
    "twister.empty.body": "Жаттығу үшін дыбыстарды таңда.",
    "twister.empty.select": "Дыбыстарды таңдау",
    "twister.result.aria": "Жаттығу нәтижесі",
    "twister.stars.aria": "3 жұлдыздың {stars}-і",
    "twister.result.3": "Сен нағыз жаңылтпаш шеберісің!",
    "twister.result.2": "Өте жақсы жаттығу!",
    "twister.result.1": "Жаттығуға тырысқаның жарайды!",
    "twister.more": "Тағы",
    "twister.more.loading": "Ойлап жатырмыз...",
    "twister.aria": "Жаңылтпаш",
    "twister.status": "Алдымен тыңда, содан кейін байқап көр. {current}/{total} сөйлем",
    "twister.gentleAttempt": "Асықпай қайталап көруге болады. {attempt}/{max} талпыныс",
    "twister.feedback.great": "Керемет!",
    "twister.feedback.good": "Жақсы болып қалды!",
    "twister.feedback.retry": "Тағы бір рет байқап көр",
    "twister.micUnavailable": "Микрофон қолжетімсіз.",
    "twister.aiBusy": "ИИ демалып жатыр, кейін қайталап көр.",
    "twister.aiFailed": "Жаңа жаңылтпаш ойлап таба алмадық. Қайта көр.",
    "twister.serverUnavailable": "Сервер қолжетімсіз. Кейін қайталап көр.",
    "twister.guest": "Үлгіні тыңдау үшін кіріңіз.",
    "twister.voiceError": "Ойнату мүмкін болмады. Қайта көр.",
    "twister.listen.loading": "Жүктеп жатырмыз...",
    "twister.listen": "Тыңдау",
    "twister.stop": "Тоқтату",
    "twister.try": "Байқап көр",
    "twister.self.good": "Болды",
    "twister.self.retry": "Тағы бір рет",
    "twister.noMic": "Бұл браузерде микрофонмен тексеру қолжетімсіз",
    "breath.mic.permission": "Микрофон қосылмады. Дайын болғанда «Қайта көру» батырмасын бас.",
    "breath.mic.notFound": "Микрофон табылмады. Микрофоны бар құрылғыда қайталап көр.",
    "breath.mic.generic": "Микрофонды қосу мүмкін болмады. Дайын болғанда қайта көр.",
    "breath.mic.unsupported": "Бұл браузер микрофонды қоса алмайды. Басқа құрылғыны байқап көр.",
    "breath.candle.extinguished": "Шам сөнді",
    "breath.candle.burning": "Жанып тұрған шам",
    "breath.result.aria": "Тыныс жаттығуының нәтижесі",
    "breath.result.title": "Сен 5 шамды сөндірдің!",
    "breath.result.body": "Тынысың бірқалыпты әрі күшті болды. Тағы бір рет ойнауға болады.",
    "breath.aria": "Шамды үрле",
    "breath.counter": "{current}/{total} шам",
    "breath.status.active": "Керемет, желді ұстап тұр!",
    "breath.status.idle": "Жұмсақ әрі бірқалыпты үрле",
    "breath.hold": "Дем шығаруды 3 секунд ұстап тұр",
    "breath.mic.loading": "Микрофонды қосып жатырмыз...",
    "breath.mic.ready": "Микрофон дайын",
    "breath.mic.idle": "Шамды дайындап жатырмыз",
    "breath.mic.retry": "Қайта көру",
    "warmup.result.aria": "Жаттығу нәтижесі",
    "warmup.result.title": "Жаттығу дайын!",
    "warmup.result.body": "Тіл мен ерін жақсы қызды.",
    "warmup.aria": "Артикуляциялық жаттығу",
    "warmup.progress": "{current}/{total} жаттығу",
    "warmup.secondsCount": "{seconds} секунд",
    "warmup.guest": "Көмекті тыңдау үшін кіріңіз.",
    "warmup.voiceError": "Ойнату кідірді. Қайта көр.",
    "warmup.voiceLoading": "Ойнатып жатырмыз...",
    "warmup.playSound": "Ойнату",
    "warmup.start": "Бастайық",
    "warmup.skip": "Өткізу",
    "warmup.timer": "Таймер",
    "warmup.seconds": "секунд",

    // Shared speech mechanics (voice answer + game result)
    "voice.listen": "Тыңдау",
    "voice.tryIt": "Айт",
    "voice.listening": "Тыңдап тұрмын...",
    "voice.stop": "Тоқтату",
    "voice.self.ok": "Болды",
    "voice.self.retry": "Тағы бір рет",
    "voice.noMic": "Бұл браузерде микрофонмен тексеру қолжетімсіз",
    "result.title": "Жарайсың!",
    "result.again": "Тағы бір рет",
    "result.toGames": "Жаттығуларға",
    "result.stars.aria": "3 жұлдыздың {stars}-і",

    // Login — headings
    "login.title.login": "Қайта келуіңе қуаныштымыз!",
    "login.title.register": "Жаңа профиль",
    "login.title.recover": "PIN-кодты қалпына келтіру",

    // Login — fields
    "login.nick.label": "Ник атың",
    "login.name.label": "Атың кім? (міндетті емес)",
    "login.name.placeholder": "Атың",
    "login.avatar.aria": "Аватарды таңдау",
    "login.avatar.aria.one": "Аватар {a}",
    "login.parentCode.register.label": "Ата-ана коды (PIN-кодты қалпына келтіру үшін)",
    "login.parentCode.placeholder": "Міндетті емес",
    "login.parentCode.hint": "Міндетті емес, бірақ PIN-кодты қалпына келтіруге көмектеседі",
    "login.parentCode.recover.label": "Ата-ана коды",
    "login.pin.label": "PIN-код",
    "login.pin.newLabel": "Жаңа PIN",
    "login.pin.needNick": "Алдымен никті жаз",
    "pin.status": "PIN-кодтың {total} цифрының {n} енгізілді",
    "pin.digit": "{d} цифры",
    "pin.back": "Соңғы цифрды өшіру",
    "login.busy": "Бір сәт…",
    "login.error.generic": "Бірдеңе дұрыс болмады. Қайталап көр.",

    // Login — links / actions
    "login.link.forgotPin": "PIN-ды ұмыттың ба?",
    "login.link.register": "Жаңа оқушысың ба? Профиль жаса",
    "login.link.backToLogin": "Профилің бар ма? Кіру",
    "login.guest": "Кірмей ойнау",
    "login.parentLink": "Ата-аналарға",

    // Home — greeting
    "home.greeting": "Сәлем, {name}!",
    "home.subgreeting": "Аздап оқуға дайынсың ба?",
    "home.level": "{level}-деңгей",
    "home.streak": "{n} {unit}",
    "home.streak.aria": "Серия: қатарынан {n} {unit}",
    "home.streak.day": "күн",
    "home.streak.days": "күн",
    "home.streak.daysInARow": "қатарынан",

    // Home — progress path (single growth-metaphor meter, mascot + steps)
    "progress.aria": "Жолың: {level}-деңгей, {n} қадам қалды.",
    "progress.stepsLeft": "Жаңа деңгейге дейін {n} қадам",

    // Home — task of the day
    "home.task.aria": "Күндізгі тапсырма",
    "home.task.label": "Күндізгі тапсырма",
    "home.task.prompt": "Карточканы аудар да, өзіңді тексер",
    "home.task.first.aria": "Бірінші тапсырма",
    "home.task.first.title": "Шытырман оқиғаны бастайық!",
    "home.task.first.body": "Алғашқы бетті суретке түсір, сонда мұнда күн тапсырмасы пайда болады.",
    "home.task.first.cta": "Алғашқы бейімдеуді жаса",
    "home.task.empty.title": "Карточкалар әлі жоқ",
    "home.task.empty.body": "Қайталауға арналған карточкалар алу үшін бетті бейімде.",
    "home.task.empty.cta": "Жаңа бет",

    // Home — action grid
    "home.actions.aria": "Жылдам әрекеттер",
    "home.action.newPage": "Жаңа бет",
    "home.action.capturePage": "Бетті суретке түсір",
    "home.action.play": "Жаттығулар",

    // Home — week progress
    "home.week.aria": "Апта прогресі",
    "home.week.title": "Осы аптада",
    "home.week.unit": "бет",
    "home.week.empty": "Әзірге бос. Аптаны бастау үшін бетті суретке түсір.",
    "home.week.done": "Апта мақсатын орындадың! Жарайсың!",
    "home.week.remaining": "Апта мақсатына дейін тағы {n} бет",

    // Home — next activity suggestion ("Бүгін: ...")
    "home.next.aria": "Бүгінгі тапсырма",
    "home.next.label": "Бүгін",
    "home.next.start.title": "Алғашқы бетті түсір",
    "home.next.read.title": "1 бет оқы",
    "home.next.practice.title": "Карточкаларды қайтала",
    "home.next.quiz.title": "Квиз тапсыр",
    "home.next.done.title": "Бәрі дайын!",
    "home.next.done.body": "Бүгін жарайсың! Ертең тағы келерсің.",

    // Home (desktop) — hero
    "home.hero.badge": "Umai.AI",
    "home.hero.title1": "Бүгінгі бетті",
    "home.hero.title2": "бірге оқимыз",
    "home.hero.subtitle": "Оқулық бетін суретке түсір. Умай оны оңай тілмен айтып, қиын сөздерді түсіндіріп, дауыстап оқиды.",
    "home.hero.cta": "Бетті суретке түсіру",

    // Home — AI pipeline & capabilities
    "home.ai.badge": "ИИ негізінде жұмыс істейді",
    "home.ai.flow.title": "Үш қадам",
    "home.ai.flow.step1": "Беттің фотосы",
    "home.ai.flow.step2": "ИИ жеңілдетіп, түсіндіреді",
    "home.ai.flow.step3": "Дауыстап оқып, ойнаймыз",
    "home.ai.caps.title": "Умай не істей алады",
    "home.ai.caps.aria": "ИИ мүмкіндіктері",
    "home.ai.cap.simplify": "Мәтінді жеңілдетеді",
    "home.ai.cap.explain": "Қиын сөздерді түсіндіреді",
    "home.ai.cap.read": "Дауыстап оқиды",
    "home.ai.cap.listen": "Сенің дауысыңды естиді",
    "home.ai.hero.caption": "Оңайлатып, дауыстап оқимын",

    // Home (desktop) — recent
    "home.recent.aria": "Соңғы бейімдеулер",
    "home.recent.title": "Соңғы бейімдеулер",
    "home.recent.empty.title": "Әзірге бос",
    "home.recent.empty.body": "Суретке түсірген беттерің осында пайда болады.",
    "home.recent.start": "Жаңа бет",
    "home.recent.fallback": "Бейімделген бет",

    // Home (desktop) — stats
    "home.stats.aria": "Статистика",
    "home.stats.title": "Сенің статистикаң",
    "home.stats.adapted": "Бейімделген беттер",
    "home.stats.flipped": "Аударылған карточкалар",
    "home.stats.listened": "Тыңдалған дауыстаулар",

    // Workspace
    "workspace.backHome": "Басты бетке",
    "workspace.title": "Жаңа бет",
    "workspace.subtitle": "Бет суреті сабаққа айналады",
    "upload.aria": "Бет суретін жүктеу: файлды сүйреп әкел немесе таңдау үшін бас",
    "upload.drop.title": "Бет суретін осында сүйреп әкел",
    "upload.drop.hint": "немесе файлды таңдау үшін бас",
    "upload.formats": "PNG не JPEG, 10 МБ дейін",
    "upload.gallery": "Галереядан таңдау",
    "upload.camera": "Суретке түсіру",
    "upload.native.title": "Оқулық бетінің суретін жүкте",
    "upload.preview.alt": "Жүктелген оқулық бетінің суреті",
    "workspace.language.kk": "Қазақша",
    "workspace.language.ru": "Русский",
    "workspace.step.aria": "Бетпен жұмыс қадамдары",
    "workspace.step.photo": "Фото",
    "workspace.step.adapt": "Сабақ",
    "workspace.step.read": "Оқимыз",
    "workspace.captureCta": "Бетті суретке түсіру",
    "workspace.upload.aria": "Оқулық бетін жүктеу",
    "workspace.action.adapt": "Сабақ жасау",
    "workspace.action.adapting": "Сабақты дайындап жатырмыз…",
    "workspace.action.reset": "Тазарту",
    "workspace.result.aria": "Бет бойынша сабақ",
    "workspace.result.title": "Сабақ",
    "workspace.error.retry": "Қайта көру",
    "workspace.history.title": "Соңғылар",
    "workspace.history.lang.kk": "ҚАЗ",
    "workspace.history.lang.ru": "РУС",
    "workspace.empty.title": "Сабақ осы жерде пайда болады",
    "workspace.empty.body": "Сол жаққа беттің суретін қосып, «Сабақ жасау» батырмасын бас. Шамамен 20 секунд кетеді.",
    "workspace.mode.understand": "Сабақты түсіну",
    "workspace.mode.learn": "Оқуды үйрену",
    "workspace.mode.understandHint": "Ең қарапайым мәтін",
    "workspace.mode.learnHint": "Қолдауы бар нағыз оқулық мәтіні",

    // Result
    "result.textListen": "Оқу және тыңдау",
    "result.listen": "Тыңдау",
    "result.dictionary": "Сөздік",
    "result.cards": "Карточкалар",
    "result.training": "Жаттығу",
    "result.backToText": "Мәтінге",
    "result.sections.aria": "Нәтиже бөлімдері",
    "result.drill.progress": "{current}/{total} сөз",
    "result.drill.loading": "Жаттығуды дайындап жатырмыз...",
    "result.drill.empty": "Бұл мәтінде жаттығуға ұзын сөздер аз.",
    "result.drill.error": "Жаттығуды ашу мүмкін болмады. Қайта көр.",
    "result.drill.guest": "Жаттығуды ашу үшін кір.",
    "result.drill.quota": "Сұраныс тым көп. Сәл кейінірек көр.",
    "result.drill.retry": "Қайталау",
    "result.drill.listen": "Тыңдау",
    "result.drill.read": "Оқыдым!",
    "result.drill.finished": "{n} сөз жаттықтырылды",
    "result.drill.readPage": "Енді бетті өзің оқы",
    "result.drill.restart": "Қайта бастау",
    "result.drill.audioUnavailable": "Дауыстау қолжетімсіз. Өзің оқи аласың.",
    "result.drill.stepListen": "Сөзді толық тыңда",
    "result.drill.stepSyllables": "Буындарға қара",
    "result.drill.stepBuild": "Сөзді құрастыр",
    "result.drill.stepPhrase": "Сөзді сөйлем ішінде оқы",
    "result.drill.stepMeaning": "Бұл сөз нені білдіреді?",
    "result.drill.celebration": "Жарайсың! Сөз құрастырылды!",
    "result.drill.wordProgress": "{current}/{total}",
    "result.drill.continue": "Әрі қарай",

    // Result v2 — source text toggle, comprehension questions, term extras
    "result.source.title": "Бастапқы мәтін (танудан кейін)",
    "result.source.hint": "Жеңілдетуден бұрын бет осылай көрінеді",
    "result.q.title": "Сұрақтар",
    "result.q.type.fact": "Факт",
    "result.q.type.sequence": "Реттілік",
    "result.q.type.cause": "Себеп",
    "result.q.type.vocab": "Сөз",
    "result.q.type.inference": "Қорытынды",
    "result.q.type.find_evidence": "Мәтіннен тап",
    "result.q.showHint": "Кеңес",
    "result.q.showAnswer": "Жауабын көрсету",
    "result.q.evidence": "Мәтіннің қай жерінде",
    "result.q.correct": "Дұрыс!",
    "result.q.tryAgain": "Тағы байқап көр",
    "result.term.example": "Мысалы",
    "result.term.base": "Сөздік түрі",

    // Profile
    "profile.title": "Профиль",
    "profile.avatar.aria": "Аватар және аты",
    "profile.avatar.display": "Аватар: {a}",
    "profile.name.editAria": "Оқушының аты",
    "profile.name.editHint": "Аты: {name}. Өзгерту үшін басыңыз",
    "profile.name.default": "Оқушы",
    "profile.level.aria": "Деңгей",
    "profile.level.title": "Сенің деңгейің",
    "profile.level.pagesLeft": "Жаңа деңгейге дейін {n} бет",
    "profile.badges.aria": "Марапаттар",
    "profile.badges.title": "Марапаттар",
    "profile.badges.earned": "алынды",
    "profile.badges.notEarned": "әлі алынған жоқ",
    "profile.badges.count": "{total} ішінен {n}",
    "profile.progress.aria": "Оқу прогресі",
    "profile.progress.title": "Сенің прогресің",
    "profile.progress.pages": "Талданған беттер",
    "profile.progress.pages.unit": "бейімделді",
    "profile.progress.cards": "Ашылған карточкалар",
    "profile.progress.cards.unit": "аударылды",
    "profile.progress.audio": "Тыңдалған мәтіндер",
    "profile.progress.audio.unit": "тыңдалды",

    // Profile — settings
    "settings.aria": "Баптаулар",
    "settings.title": "Баптаулар",
    "settings.rate.title": "Дауыстау жылдамдығы",
    "settings.rate.slow": "Баяу",
    "settings.rate.normal": "Қалыпты",
    "settings.rate.fast": "Жылдам",
    "settings.reduceMotion": "Аз анимация",
    "settings.darkTheme": "Күңгірт тақырып",
    "settings.fontSize.title": "Қаріп өлшемі",
    "settings.fontSize.a": "A",
    "settings.fontSize.aa": "AA",
    "settings.fontSize.aaa": "AAA",

    // Accessibility onboarding (first-run card)
    "a11yOnboarding.aria": "Ыңғайлылық баптаулары",
    "a11yOnboarding.title": "Саған ыңғайлап баптайық па?",
    "a11yOnboarding.body": "Бұл баптауларды кез келген уақытта профильде өзгертуге болады.",
    "a11yOnboarding.reduceMotion": "Аз анимация?",
    "a11yOnboarding.largerText": "Мәтінді ірілету?",
    "a11yOnboarding.done": "Дайын",
    "a11yOnboarding.skip": "Өткізу",

    // First-run story tutorial (4 slides)
    "tutorial.aria": "Оқыту",
    "tutorial.step": "{total} қадамның {n}-і",
    "tutorial.skip": "Өткізу",
    "tutorial.next": "Келесі",
    "tutorial.back": "Артқа",
    "tutorial.start": "Бастау!",
    "tutorial.replay": "Қалай ойнау керек?",
    "tutorial.s0.title": "Сәлем! Мен Умаймын.",
    "tutorial.s0.body": "Бір минутта оқып, ойнауды көрсетемін.",
    "tutorial.s1.title": "Кітап бетін суретке түсір",
    "tutorial.s1.body": "Жасанды интеллект оны жеңіл ертегіге, сөздікке және карточкаларға айналдырады.",
    "tutorial.s2.title": "Тыңдап, дауыстап оқы",
    "tutorial.s2.body": "Сөздер жанып тұрады. Дауыспен бірге оқы.",
    "tutorial.s3.title": "Ойна да, жұлдыз жина",
    "tutorial.s3.body": "Карточкалар, викторина және дыбысты қызық ойындар.",

    // Parent cabinet — reading profile card
    "parent.profile.title": "Оқу профилі",
    "parent.profile.level.beginner": "Бастауыш",
    "parent.profile.level.growing": "Дамып келеді",
    "parent.profile.level.confident": "Сенімді",
    "parent.profile.wcpm": "сөз/мин",
    "parent.profile.accuracy": "Дәлдік",
    "parent.profile.missedWords": "Қиын сөздер",
    "parent.profile.letters": "Қиын әріптер",
    "parent.profile.empty": "Әзірге деректер аз. Балаңыз дауыстап оқысын",
  },
};

/** Replaces {token} placeholders in a translated string with vars[token]. */
function interpolate(str: string, vars?: Record<string, string | number>): string {
  if (!vars) return str;
  return str.replace(/\{(\w+)\}/g, (match, token: string) =>
    token in vars ? String(vars[token]) : match,
  );
}

/** Subscribes to language changes (same-tab custom event + cross-tab
 * "storage" event, matching useProfileSync's listener pattern) and exposes
 * a t() translator. t() falls back ru -> key itself, so a missing kk string
 * never renders blank. */
export function useLang(): {
  lang: Lang;
  setLang: (l: Lang) => void;
  t: (key: string, vars?: Record<string, string | number>) => string;
} {
  const [lang, setLangState] = useState<Lang>(getLang);

  useEffect(() => {
    const handler = () => setLangState(getLang());
    window.addEventListener(EVENT_NAME, handler);
    window.addEventListener("storage", handler);
    return () => {
      window.removeEventListener(EVENT_NAME, handler);
      window.removeEventListener("storage", handler);
    };
  }, []);

  const change = useCallback((l: Lang) => {
    setLang(l);
    setLangState(l);
  }, []);

  const t = useCallback(
    (key: string, vars?: Record<string, string | number>) => {
      const str = STRINGS[lang]?.[key] ?? STRINGS.ru[key] ?? key;
      return interpolate(str, vars);
    },
    [lang],
  );

  return { lang, setLang: change, t };
}
