/** Short spoken stories with comprehension questions for the speech drill
 * "Сказки с вопросами" (StoriesGame).
 *
 * Russian-only content this release (the drill trains Russian phonemic
 * comprehension — UI strings are localized, story text is not). Characters
 * and objects favor words present in the picture registry
 * (data/speech/pictures.ts) so each question can show a hint picture.
 *
 * Contract:
 *   - `text` is read aloud via postTTS with karaoke word highlighting, so it
 *     stays short (5-8 sentences), simple, with gentle refrains for children
 *     5-8 y.o. with special educational needs.
 *   - Each question expects a ONE-WORD answer. `answers[]` is a WIDE list of
 *     acceptable forms/synonyms fed into matchWords (fuzzy child matching):
 *     ANY match counts as correct. Do not add confusable near-words.
 *   - `hintWord` is an exact registry word (pictureFor) for the hint picture.
 */

export type StoryQuestion = {
  /** Question read aloud + shown. */
  q: string;
  /** Wide list of accepted one-word answers (any match = correct). */
  answers: string[];
  /** Registry word for the hint picture (pictureFor). Optional. */
  hintWord?: string;
};

export type Story = {
  id: string;
  title: string;
  text: string;
  questions: StoryQuestion[];
};

export const STORIES: Story[] = [
  {
    id: "kot-i-dom",
    title: "Кот и дом",
    text:
      "Жил кот. У кота был дом. Дом был у реки. " +
      "Кот любил свой дом. В доме было тепло. " +
      "Кот спал и грел нос на солнце. Хорошо коту в доме!",
    questions: [
      {
        q: "Кто жил в этой сказке?",
        answers: ["кот", "котик", "кошка", "кота"],
        hintWord: "кот",
      },
      {
        q: "Что было у кота?",
        answers: ["дом", "домик", "дома"],
        hintWord: "дом",
      },
      {
        q: "На чём кот грел нос?",
        answers: ["солнце", "солнышко", "на солнце", "солнышке"],
        hintWord: "солнце",
      },
      {
        q: "Где стоял дом?",
        answers: ["река", "речка", "у реки", "реки"],
        hintWord: "рыба",
      },
    ],
  },
  {
    id: "rybka-v-reke",
    title: "Рыбка в реке",
    text:
      "В реке жила рыба. Рыба была мала. " +
      "Рыба плыла и играла. Светило солнце. " +
      "Рыба видела гриб на берегу. Рыба любила реку. " +
      "Плыви, рыбка, плыви!",
    questions: [
      {
        q: "Кто жил в реке?",
        answers: ["рыба", "рыбка", "рыбы", "рыбку"],
        hintWord: "рыба",
      },
      {
        q: "Что светило рыбке?",
        answers: ["солнце", "солнышко", "солнышке"],
        hintWord: "солнце",
      },
      {
        q: "Что рыба видела на берегу?",
        answers: ["гриб", "грибок", "грибы", "грибочек"],
        hintWord: "гриб",
      },
    ],
  },
  {
    id: "mysh-i-syr",
    title: "Мышка и сыр",
    text:
      "Жила мышь. Мышь была мала. " +
      "Мышь нашла сыр. Сыр был на столе. " +
      "Мышь ела сыр и была рада. " +
      "Ам-ам — вкусный сыр! Спасибо, сыр!",
    questions: [
      {
        q: "Кто жил в сказке?",
        answers: ["мышь", "мышка", "мыши", "мышку"],
        hintWord: "мышь",
      },
      {
        q: "Что нашла мышка?",
        answers: ["сыр", "сырок", "сыра", "сыры"],
        hintWord: "сыр",
      },
      {
        q: "Где лежал сыр?",
        answers: ["стол", "столе", "на столе", "столик"],
        hintWord: "стол",
      },
    ],
  },
];
