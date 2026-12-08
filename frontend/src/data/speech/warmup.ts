export interface WarmupExercise {
  id: string;
  title: string;
  instruction: string;
  seconds: number;
}

export const WARMUP_EXERCISES: WarmupExercise[] = [
  {
    id: "chasiki",
    title: "Часики",
    instruction: "Улыбнись и двигай язычком влево-вправо между уголками рта. Делай спокойно, как тикают часы.",
    seconds: 25,
  },
  {
    id: "loshadka",
    title: "Лошадка",
    instruction: "Прижми язычок к нёбу и поцокай им, как весёлая лошадка. Слушай звонкий цок-цок.",
    seconds: 25,
  },
  {
    id: "kacheli",
    title: "Качели",
    instruction: "Открой рот и тяни язычок вверх к носу, потом вниз к подбородку. Пусть язычок качается плавно.",
    seconds: 25,
  },
  {
    id: "zaborchik",
    title: "Заборчик",
    instruction: "Сомкни зубки и широко улыбнись, чтобы получился ровный заборчик. Подержи улыбку красиво.",
    seconds: 20,
  },
  {
    id: "trubochka",
    title: "Трубочка",
    instruction: "Вытяни губки вперёд трубочкой, будто посылаешь воздушный поцелуй. Держи губки мягко.",
    seconds: 20,
  },
  {
    id: "blinchik",
    title: "Блинчик",
    instruction: "Положи широкий расслабленный язычок на нижнюю губу. Пусть он будет мягкий и ровный, как блинчик.",
    seconds: 25,
  },
  {
    id: "igolochka",
    title: "Иголочка",
    instruction: "Сделай язычок узким и острым, потяни его вперёд. Держи иголочку прямо.",
    seconds: 20,
  },
  {
    id: "chashechka",
    title: "Чашечка",
    instruction: "Подними края язычка вверх, чтобы получилась маленькая чашечка. Удерживай форму спокойно.",
    seconds: 25,
  },
  {
    id: "vkusnoe-varenie",
    title: "Вкусное варенье",
    instruction: "Оближи верхнюю губу язычком по кругу, будто там сладкое варенье. Делай движение медленно.",
    seconds: 25,
  },
  {
    id: "futbol",
    title: "Футбол",
    instruction: "Упирайся язычком то в одну щёку, то в другую изнутри. Будто язычок гоняет мячик.",
    seconds: 30,
  },
];
