// The ship, taken apart. Each entry is one part of it and one layer of an
// application, in the order a request travels: in through the cockpit, out of
// the data core. The ids are the names of the parts in the 3D model.
//
// The technologies are the ones in skills.js and nothing beyond them.
export const STACK_LAYERS = [
  {
    id: "nose",
    accent: "#00e5ff",
    part: { en: "Cockpit", bg: "Кабина" },
    title: { en: "Interface", bg: "Интерфейс" },
    text: {
      en: "What people see and click. It has to load fast and read well on any screen.",
      bg: "Това, което хората виждат и натискат. Трябва да зарежда бързо и да се чете добре на всеки екран.",
    },
    items: ["React", "JavaScript", "TypeScript", "HTML5", "CSS3", "SASS", "GSAP"],
  },
  {
    id: "bus",
    accent: "#8b5cf6",
    part: { en: "Signal bus", bg: "Комуникации" },
    title: { en: "API", bg: "API" },
    text: {
      en: "Takes every request, checks it, and passes it to the right place.",
      bg: "Приема всяка заявка, проверява я и я предава където трябва.",
    },
    items: ["ASP.NET Core", "Laravel", "Express.js"],
  },
  {
    id: "core",
    accent: "#ff3ec9",
    part: { en: "Reactor", bg: "Реактор" },
    title: { en: "Business logic", bg: "Бизнес логика" },
    text: {
      en: "The rules of the product live here, in one place, with tests over them.",
      bg: "Тук живеят правилата на продукта — на едно място и с тестове върху тях.",
    },
    items: ["C#", "PHP", "Node.js"],
  },
  {
    id: "data",
    accent: "#5eead4",
    part: { en: "Data core", bg: "Ядро с данни" },
    title: { en: "Database", bg: "База данни" },
    text: {
      en: "Everything worth keeping, stored so it can be found again in a millisecond.",
      bg: "Всичко, което си струва да се пази, подредено така, че да се намира веднага.",
    },
    items: ["MySQL", "MariaDB", "MongoDB", "MSSQL", "PostgreSQL"],
  },
];
