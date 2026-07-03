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
    "nav.study": "Учёба",
    "nav.profile": "Профиль",
    "nav.aria": "Основная навигация",
    "nav.logoHome": "Umai.AI — на главную",
    "nav.level": "Твой уровень",
    "nav.pagesLeft": "Ещё {n} стр. до {level} уровня",
    "nav.hello": "Привет, {name}!",
    "nav.profileLink": "Профиль",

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
    "home.task.empty.cta": "Создать карточки",

    // Home — action grid
    "home.actions.aria": "Быстрые действия",
    "home.action.capture": "Сфотографировать",
    "home.action.upload": "Загрузить скан",
    "home.action.history": "История",
    "home.action.cards": "Карточки",
    "home.action.profile": "Профиль",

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
    "home.hero.cta": "Начать адаптацию",

    // Home (desktop) — recent
    "home.recent.aria": "Недавние адаптации",
    "home.recent.title": "Недавние адаптации",
    "home.recent.empty.title": "Пока пусто",
    "home.recent.empty.body": "Адаптируй первую страницу — и она появится здесь.",
    "home.recent.start": "Начать",
    "home.recent.fallback": "Адаптированная страница",

    // Home (desktop) — stats
    "home.stats.aria": "Статистика",
    "home.stats.title": "Твоя статистика",
    "home.stats.adapted": "Страницы адаптированы",
    "home.stats.flipped": "Карточки перевёрнуты",
    "home.stats.listened": "Озвучек прослушано",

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
    "settings.fontSize.title": "Размер шрифта",
    "settings.fontSize.a": "A",
    "settings.fontSize.aa": "AA",
    "settings.fontSize.aaa": "AAA",
  },
  kk: {
    // Language switcher
    "lang.ru": "РУС",
    "lang.kk": "ҚАЗ",
    "lang.switch": "Тіл",

    // Nav
    "nav.home": "Басты бет",
    "nav.study": "Оқу",
    "nav.profile": "Профиль",
    "nav.aria": "Негізгі навигация",
    "nav.logoHome": "Umai.AI — басты бетке",
    "nav.level": "Сенің деңгейің",
    "nav.pagesLeft": "{level}-деңгейге дейін {n} бет қалды",
    "nav.hello": "Сәлем, {name}!",
    "nav.profileLink": "Профиль",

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
    "home.task.empty.cta": "Карточка жасау",

    // Home — action grid
    "home.actions.aria": "Жылдам әрекеттер",
    "home.action.capture": "Суретке түсіру",
    "home.action.upload": "Сканды жүктеу",
    "home.action.history": "Тарих",
    "home.action.cards": "Карточкалар",
    "home.action.profile": "Профиль",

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
    "home.hero.cta": "Бейімдеуді бастау",

    // Home (desktop) — recent
    "home.recent.aria": "Соңғы бейімдеулер",
    "home.recent.title": "Соңғы бейімдеулер",
    "home.recent.empty.title": "Әзірге бос",
    "home.recent.empty.body": "Алғашқы бетті бейімде — ол осында пайда болады.",
    "home.recent.start": "Бастау",
    "home.recent.fallback": "Бейімделген бет",

    // Home (desktop) — stats
    "home.stats.aria": "Статистика",
    "home.stats.title": "Сенің статистикаң",
    "home.stats.adapted": "Бейімделген беттер",
    "home.stats.flipped": "Аударылған карточкалар",
    "home.stats.listened": "Тыңдалған дауыстаулар",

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
    "settings.fontSize.title": "Қаріп өлшемі",
    "settings.fontSize.a": "A",
    "settings.fontSize.aa": "AA",
    "settings.fontSize.aaa": "AAA",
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
