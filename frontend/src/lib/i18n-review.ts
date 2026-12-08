/** Strings for the photo -> text check -> lesson flow (keys prefixed "review.").
 * Kept apart from i18n.ts so this flow can be edited without touching the main dictionary. */

export const REVIEW_STRINGS: Record<"ru" | "kk", Record<string, string>> = {
  ru: {
    "review.title": "Проверка текста",
    "review.recognizing": "Читаем страницу…",
    "review.instructions": "Проверьте текст. Если есть ошибки, исправьте их: урок будет по этому тексту.",
    "review.suspicious": "Проверьте эти слова:",
    "review.text": "Текст страницы",
    "review.language": "Язык текста",
    "review.enlarge": "Увеличить фото страницы",
    "review.closePhoto": "Закрыть фото",
    "review.count": "{count} из {limit} знаков",
    "review.tooLong": "Сократите текст до {limit} знаков.",
    "review.trimToLimit": "Обрезать до {limit} знаков",
    "review.confirm": "Всё верно, сделать урок",
    "review.retake": "Переснять",
    "review.error.image": "Можно загружать только изображения (PNG, JPEG).",
    "review.error.unknown": "Не удалось выполнить запрос. Попробуйте ещё раз.",
  },
  kk: {
    "review.title": "Мәтінді тексеру",
    "review.recognizing": "Бетті оқып жатырмыз…",
    "review.instructions": "Мәтінді тексеріңіз. Қате болса, түзетіңіз. Сабақ осы мәтін бойынша жасалады.",
    "review.suspicious": "Мына сөздерді тексеріңіз:",
    "review.text": "Бет мәтіні",
    "review.language": "Мәтін тілі",
    "review.enlarge": "Бет суретін үлкейту",
    "review.closePhoto": "Суретті жабу",
    "review.count": "{count} / {limit} таңба",
    "review.tooLong": "Мәтінді {limit} таңбаға дейін қысқартыңыз.",
    "review.trimToLimit": "{limit} таңбаға дейін қысқарту",
    "review.confirm": "Бәрі дұрыс, сабақ жасау",
    "review.retake": "Қайта түсіру",
    "review.error.image": "Тек PNG немесе JPEG суреттерін жүктеуге болады.",
    "review.error.unknown": "Бірдеңе дұрыс болмады. Қайта көріңіз.",
  },
};
