"use client";

/** Minimal ru/kk i18n scaffold for the login/home/profile/nav screens.
 *
 * Mirrors the SSR-safe localStorage pattern of settings.ts/reading.ts, and
 * the event-listener re-render pattern of useProfileSync.ts (useProfileTick).
 * Scope (per NEXT_SESSION_PLAN.md §H, item 22): login, home, profile,
 * BottomNav/DesktopShell only. Other screens stay Russian this iteration.
 */

import { useCallback, useEffect, useState } from "react";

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
    // Language switcher
    "lang.ru": "РУС",
    "lang.kk": "ҚАЗ",
    "lang.switch": "Язык",

    // Nav (BottomNav / DesktopShell sidebar)
    "nav.home": "Главная",
    "nav.read": "Сканировать",
    "nav.play": "Играть",
    "nav.me": "Я",
    "nav.aria": "Основная навигация",
    "nav.logoHome": "Umai.AI — на главную",
    "nav.level": "Твой уровень",
    "nav.pagesLeft": "Ещё {n} стр. до {level} уровня",
    "nav.hello": "Привет, {name}!",
    "nav.profileLink": "Профиль",

    // Cards / games hub
    "cards.title": "Играть",
    "cards.aria": "Играть",
    "cards.backHome": "На главную",
    "cards.group.speech": "Речь",
    "cards.group.cards": "Карточки",
    "cards.tile.practice": "Повторение",
    "cards.tile.quiz": "Квиз",
    "cards.tile.twisters": "Скороговорки",
    "cards.tile.breath": "Задуй свечу",
    "cards.tile.warmup": "Разминка",

    // Speech hub / sound picker
    "speech.hub.aria": "Речевые игры",
    "speech.settings.title": "Тренируем звуки",
    "speech.settings.empty": "Звуки не выбраны",
    "speech.settings.change": "Изменить звуки",
    "soundPicker.aria": "Выбор звуков для тренировки",
    "soundPicker.title": "Какие звуки тренируем?",
    "soundPicker.description": "Выбери один или несколько — можно поменять позже",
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

    // Home — task of the day
    "home.task.aria": "Задание дня",
    "home.task.label": "Задание дня",
    "home.task.prompt": "Повтори карточку — переверни и проверь себя!",
    "home.task.first.aria": "Первое задание",
    "home.task.first.title": "Начнём приключение!",
    "home.task.first.body": "Сделай первую адаптацию страницы — и здесь появится задание дня.",
    "home.task.first.cta": "Сделай первую адаптацию",
    "home.task.empty.title": "Карточек ещё нет",
    "home.task.empty.body": "Адаптируй страницу, чтобы получить карточки для повторения.",
    "home.task.empty.cta": "Новая страница",

    // Home — action grid
    "home.actions.aria": "Быстрые действия",
    "home.action.newPage": "Новая страница",
    "home.action.capturePage": "Сфотографировать страницу",
    "home.action.play": "Играть",

    // Home — week progress
    "home.week.aria": "Прогресс недели",
    "home.week.title": "На этой неделе",
    "home.week.unit": "стр.",
    "home.week.empty": "Пока пусто — адаптируй страничку и начни неделю!",
    "home.week.done": "Ты выполнил цель недели! Молодец!",
    "home.week.remaining": "Ещё {n} стр. до цели недели",

    // Home (desktop) — hero
    "home.hero.badge": "Umai.AI",
    "home.hero.title1": "Играем, читаем,",
    "home.hero.title2": "понимаем!",
    "home.hero.subtitle": "Загрузи скан страницы учебника — упростим текст, объясним термины и озвучим.",
    "home.hero.cta": "Новая страница",

    // Home (desktop) — recent
    "home.recent.aria": "Недавние адаптации",
    "home.recent.title": "Недавние адаптации",
    "home.recent.empty.title": "Пока пусто",
    "home.recent.empty.body": "Адаптируй первую страницу — и она появится здесь.",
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
    "workspace.title": "Привет! Давай учиться",
    "workspace.subtitle": "Umai.AI — рабочее пространство",
    "workspace.language.kk": "Қазақша",
    "workspace.language.ru": "Русский",
    "workspace.step.aria": "Шаги работы со страницей",
    "workspace.step.photo": "Фото",
    "workspace.step.adapt": "Адаптировать",
    "workspace.step.read": "Читай/слушай",
    "workspace.captureCta": "Сфотографировать страницу",
    "workspace.upload.aria": "Загрузка страницы учебника",
    "workspace.action.adapt": "Адаптировать",
    "workspace.action.adapting": "Адаптируем...",
    "workspace.action.reset": "Сбросить",
    "workspace.result.aria": "Результат адаптации",
    "workspace.error.retry": "Попробовать снова",
    "workspace.history.title": "Недавние",
    "workspace.history.lang.kk": "ҚАЗ",
    "workspace.history.lang.ru": "РУС",
    "workspace.empty.title": "Здесь появится адаптированный материал",
    "workspace.empty.body": "Загрузи скан страницы слева и нажми «Адаптировать».",

    // Result
    "result.textListen": "Текст + Слушать",
    "result.listen": "Слушать",
    "result.dictionary": "Словарь",
    "result.cards": "Карточки",
    "result.backToText": "К тексту",
    "result.sections.aria": "Разделы результата",

    // Profile
    "profile.title": "Профиль",
    "profile.avatar.aria": "Аватар и имя",
    "profile.avatar.display": "Аватар: {a}",
    "profile.name.editAria": "Имя ученика",
    "profile.name.editHint": "Имя: {name}. Нажмите, чтобы изменить",
    "profile.name.default": "Ученик",
    "profile.level.aria": "Уровень",
    "profile.level.title": "Твой уровень",
    "profile.level.pagesLeft": "Ещё {n} стр. до уровня {level}",
    "profile.badges.aria": "Награды",
    "profile.badges.title": "Награды",
    "profile.badges.earned": "получена",
    "profile.badges.notEarned": "ещё не получена",
    "profile.progress.aria": "Прогресс обучения",
    "profile.progress.title": "Твой прогресс",
    "profile.progress.pages": "Страницы",
    "profile.progress.pages.unit": "адаптировано",
    "profile.progress.cards": "Карточки",
    "profile.progress.cards.unit": "перевёрнуто",
    "profile.progress.audio": "Озвучка",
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
  },
  kk: {
    // Language switcher
    "lang.ru": "РУС",
    "lang.kk": "ҚАЗ",
    "lang.switch": "Тіл",

    // Nav
    "nav.home": "Басты бет",
    "nav.read": "Жаңа бет",
    "nav.play": "Ойнау",
    "nav.me": "Мен",
    "nav.aria": "Негізгі навигация",
    "nav.logoHome": "Umai.AI — басты бетке",
    "nav.level": "Сенің деңгейің",
    "nav.pagesLeft": "{level}-деңгейге дейін {n} бет қалды",
    "nav.hello": "Сәлем, {name}!",
    "nav.profileLink": "Профиль",

    // Cards / games hub
    "cards.title": "Ойнау",
    "cards.aria": "Ойнау",
    "cards.backHome": "Басты бетке",
    "cards.group.speech": "Сөйлеу",
    "cards.group.cards": "Карточкалар",
    "cards.tile.practice": "Қайталау",
    "cards.tile.quiz": "Квиз",
    "cards.tile.twisters": "Жаңылтпаштар",
    "cards.tile.breath": "Шамды үрле",
    "cards.tile.warmup": "Жаттығу",

    // Speech hub / sound picker
    "speech.hub.aria": "Сөйлеу ойындары",
    "speech.settings.title": "Дыбыстарды жаттықтырамыз",
    "speech.settings.empty": "Дыбыстар таңдалмаған",
    "speech.settings.change": "Дыбыстарды өзгерту",
    "soundPicker.aria": "Жаттығу дыбыстарын таңдау",
    "soundPicker.title": "Қандай дыбыстарды жаттықтырамыз?",
    "soundPicker.description": "Бір немесе бірнеше дыбысты таңда — кейін өзгертуге болады",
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

    // Home — task of the day
    "home.task.aria": "Күндізгі тапсырма",
    "home.task.label": "Күндізгі тапсырма",
    "home.task.prompt": "Карточканы қайтала — аудар да өзіңді тексер!",
    "home.task.first.aria": "Бірінші тапсырма",
    "home.task.first.title": "Шытырман оқиғаны бастайық!",
    "home.task.first.body": "Алғаш бетті бейімде — сонда мұнда күндізгі тапсырма пайда болады.",
    "home.task.first.cta": "Алғашқы бейімдеуді жаса",
    "home.task.empty.title": "Карточкалар әлі жоқ",
    "home.task.empty.body": "Қайталауға арналған карточкалар алу үшін бетті бейімде.",
    "home.task.empty.cta": "Жаңа бет",

    // Home — action grid
    "home.actions.aria": "Жылдам әрекеттер",
    "home.action.newPage": "Жаңа бет",
    "home.action.capturePage": "Бетті суретке түсіру",
    "home.action.play": "Ойнау",

    // Home — week progress
    "home.week.aria": "Апта прогресі",
    "home.week.title": "Осы аптада",
    "home.week.unit": "бет",
    "home.week.empty": "Әзірге бос — бетті бейімдеп, аптаны баста!",
    "home.week.done": "Апта мақсатын орындадың! Жарайсың!",
    "home.week.remaining": "Апта мақсатына дейін тағы {n} бет",

    // Home (desktop) — hero
    "home.hero.badge": "Umai.AI",
    "home.hero.title1": "Ойнаймыз, оқимыз,",
    "home.hero.title2": "түсінеміз!",
    "home.hero.subtitle": "Оқулық бетінің сканын жүкте — мәтінді жеңілдетеміз, терминдерді түсіндіреміз және дауыстап оқимыз.",
    "home.hero.cta": "Жаңа бет",

    // Home (desktop) — recent
    "home.recent.aria": "Соңғы бейімдеулер",
    "home.recent.title": "Соңғы бейімдеулер",
    "home.recent.empty.title": "Әзірге бос",
    "home.recent.empty.body": "Алғашқы бетті бейімде — ол осында пайда болады.",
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
    "workspace.title": "Сәлем! Оқуды бастайық",
    "workspace.subtitle": "Umai.AI — жұмыс кеңістігі",
    "workspace.language.kk": "Қазақша",
    "workspace.language.ru": "Русский",
    "workspace.step.aria": "Бетпен жұмыс қадамдары",
    "workspace.step.photo": "Фото",
    "workspace.step.adapt": "Бейімдеу",
    "workspace.step.read": "Оқы/тыңда",
    "workspace.captureCta": "Бетті суретке түсіру",
    "workspace.upload.aria": "Оқулық бетін жүктеу",
    "workspace.action.adapt": "Бейімдеу",
    "workspace.action.adapting": "Бейімдеп жатырмыз...",
    "workspace.action.reset": "Тазарту",
    "workspace.result.aria": "Бейімдеу нәтижесі",
    "workspace.error.retry": "Қайта көру",
    "workspace.history.title": "Соңғылар",
    "workspace.history.lang.kk": "ҚАЗ",
    "workspace.history.lang.ru": "РУС",
    "workspace.empty.title": "Бейімделген материал осы жерде пайда болады",
    "workspace.empty.body": "Сол жақтан бет сканын жүктеп, «Бейімдеу» батырмасын бас.",

    // Result
    "result.textListen": "Мәтін + тыңдау",
    "result.listen": "Тыңдау",
    "result.dictionary": "Сөздік",
    "result.cards": "Карточкалар",
    "result.backToText": "Мәтінге",
    "result.sections.aria": "Нәтиже бөлімдері",

    // Profile
    "profile.title": "Профиль",
    "profile.avatar.aria": "Аватар және аты",
    "profile.avatar.display": "Аватар: {a}",
    "profile.name.editAria": "Оқушының аты",
    "profile.name.editHint": "Аты: {name}. Өзгерту үшін басыңыз",
    "profile.name.default": "Оқушы",
    "profile.level.aria": "Деңгей",
    "profile.level.title": "Сенің деңгейің",
    "profile.level.pagesLeft": "{level}-деңгейге дейін {n} бет қалды",
    "profile.badges.aria": "Марапаттар",
    "profile.badges.title": "Марапаттар",
    "profile.badges.earned": "алынды",
    "profile.badges.notEarned": "әлі алынған жоқ",
    "profile.progress.aria": "Оқу прогресі",
    "profile.progress.title": "Сенің прогресің",
    "profile.progress.pages": "Беттер",
    "profile.progress.pages.unit": "бейімделді",
    "profile.progress.cards": "Карточкалар",
    "profile.progress.cards.unit": "аударылды",
    "profile.progress.audio": "Дауыстау",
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
