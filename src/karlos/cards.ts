/* =====================================================================
   1000 ЖИЗНЕЙ КАРЛОСА — КАРТОЧКИ
   Это данные, их можно свободно править. Новая карточка = новый объект.

   type    — npc (персонаж) | enemy (враг) | anomaly (аномалия) | path (путь)
   places  — где попадается (id мест); не указано — везде
   left / right — что будет при свайпе:
     label   — подпись на карточке и кнопке
     fx      — { health, stamina, coins }: плюс или минус
     text    — что случилось; без него сразу откроется следующая карточка
     roll    — вместо fx/text: один случайный исход из списка (w — вес);
               fx рядом с roll — только цена: без стольких монет выбор закрыт
     set / unset — завести или снять метку (для поручений)
     item    — id вещички, которая попадёт в инвентарь
     weapon  — id оружия, которое достанется Карлосу (src/karlos/gear.ts)
     detector — id детектора, который достанется (src/karlos/detectors.ts)
     go      — "fight", "anomaly", "sell-all", "sell-best"
   if / ifNot — показывать, только если метка есть / нет
   needBag — только если есть находки
   noWeapon — только если такого оружия ещё нет
   noDetector — только если такого детектора ещё нет
   often   — во сколько раз чаще выпадает
   Оружие и детекторы продают, только когда на них хватает монет.
   once    — один раз за жизнь
   urgent  — ждёт игрока: выпадет первой, как только подойдёт место
   Развилка между местами («travel») собирается сама — см. engine.ts.
   ===================================================================== */

import type { Hit } from "./gear";

export type CardType = "npc" | "enemy" | "anomaly" | "path";
export type Stat = "health" | "stamina" | "coins";
export type Fx = Partial<Record<Stat, number>>;
export type Side = "left" | "right";

export interface Outcome {
  fx?: Fx;
  text?: string;
  item?: string;
  weapon?: string;
  detector?: string;
}
export interface Choice extends Outcome {
  label: string;
  roll?: (Outcome & { w: number })[];
  set?: string;
  unset?: string;
  go?: "fight" | "anomaly" | "sell-all" | "sell-best";
}

/** временные рисунки (src/components/karlos/Art.tsx) для тех, кого ещё не нарисовали */
export type Doodle = "nettle" | "burrow" | "thicket" | "mutant" | "leaves" | "sparks" | "camp" | "anomaly";

export interface Card {
  id: string;
  type: CardType;
  name: string;
  text: string;
  /** картинка; focus — какую её часть показать (object-position) */
  pic?: string;
  focus?: string;
  /** cover — на всю карточку, contain — целиком на цветном фоне */
  fit?: "cover" | "contain";
  doodle?: Doodle;
  places?: string[];
  left: Choice;
  right: Choice;
  if?: string;
  ifNot?: string;
  needBag?: boolean;
  noWeapon?: string;
  noDetector?: string;
  /** во сколько раз чаще других карточек своего вида; обычно 1 */
  often?: number;
  once?: boolean;
  urgent?: boolean;
  /** враг: здоровье, урон от и до, монеты за победу, чего боится и что его не берёт */
  hp?: number;
  dmg?: [number, number];
  loot?: number;
  weak?: Hit;
  tough?: Hit;
  /** оружие, которое может достаться за победу, и шанс 0…1 */
  drop?: { weapon: string; chance: number };
  /** что случилось после победы */
  won?: string;
  /** аномалия: 1 — тихая, 3 — самая опасная и щедрая */
  tier?: 1 | 2 | 3;
}

/* ---------- персонажи ---------- */
const PITRIC = { name: "Питриц", pic: "/encyclopedia/pitric-rknq.jpg", focus: "38% 40%" };
const LYUPI = { name: "Люпи", pic: "/encyclopedia/lyupi-1m60.webp", focus: "46% 50%" };
const PUPO = { name: "Пупо", pic: "/encyclopedia/novaya-kartochka-14xz.webp", focus: "68% 50%" };
const KORESHOK = { name: "Корешок", pic: "/encyclopedia/koreshok-q6ub.jpg", focus: "40% 40%" };
const SEMIK = { name: "Семик", pic: "/encyclopedia/semik-85ba.jpg", focus: "28% 40%" };
const SHUSHIN = { name: "Шушинь", pic: "/encyclopedia/shushin-tmpa.jpg", focus: "55% 60%" };
const RADUCH = { name: "Радуч", pic: "/encyclopedia/raduch-wkhr.jpg", focus: "50% 40%" };
const DUSOCH = { name: "Дусоч", pic: "/game/dusoch/idle-1.webp", fit: "contain" as const };

const NPCS: Omit<Card, "type">[] = [
  {
    id: "pitric-key", ...PITRIC, places: ["kruzhye"], once: true,
    text: "— Всё пропало! Ключ от лавки исчез, и я погибну прямо на этом крыльце. Путник, поищи его, умоляю!",
    left: { label: "Мне некогда", text: "Питриц прилёг на крыльцо и приготовился к худшему." },
    right: { label: "Поищу", fx: { stamina: -1, coins: 4 }, text: "Через час ключ нашёлся — у Питрица на шее. Старик заплатил за труды и попросил никому не рассказывать." },
  },
  {
    id: "pitric-brew", ...PITRIC, places: ["kruzhye", "rynok"],
    text: "— Новая настойка! Ещё никто не пробовал. То есть пробовали, но пока не вернулись рассказать. Две монеты.",
    left: { label: "В другой раз" },
    right: {
      label: "Попробую", fx: { coins: -2 },
      roll: [
        { w: 3, fx: { coins: -2, health: 3 }, text: "По телу разлилось тепло, и все ссадины затянулись." },
        { w: 3, fx: { coins: -2, stamina: 4 }, text: "Ноги сами запросились в дорогу." },
        { w: 2, fx: { coins: -2 }, text: "Из ладоней посыпалось конфетти. Толку никакого, зато красиво." },
      ],
    },
  },
  {
    id: "pitric-parcel", ...PITRIC, places: ["kruzhye", "rynok"], once: true, ifNot: "parcel",
    text: "— Отнеси этот пузырёк Люпи, он живёт на Питучих холмах. Только не тряси. И не нюхай. И лучше вообще на него не смотри.",
    left: { label: "Не возьмусь", text: "Питриц вздохнул так, что звякнули склянки на полках." },
    right: { label: "Отнесу", set: "parcel", text: "Пузырёк лёг в рюкзак. Он тёплый и, кажется, тихонько хихикает." },
  },
  {
    id: "lyupi-parcel", ...LYUPI, places: ["holmy"], if: "parcel", urgent: true,
    text: "— Питриц писал, что отправил мне настойку с путником. Не с тобой ли?",
    left: { label: "Впервые слышу", unset: "parcel", fx: { health: 3 }, text: "За холмом Карлос выпил настойку сам. Помогло. Хихикал до вечера." },
    right: { label: "Держи", unset: "parcel", fx: { coins: 8 }, text: "Люпи посмотрел пузырёк на свет, просиял и отсыпал монет за доставку." },
  },
  {
    id: "lyupi-oats", ...LYUPI, places: ["holmy", "yagodnyy"],
    text: "— Я снова изменил пропорции в овсяном концентрате. Мне нужен кто-то с непредвзятым мнением и крепким желудком.",
    left: { label: "Желудок слабый" },
    right: {
      label: "Пробую",
      roll: [
        { w: 3, fx: { stamina: 4 }, text: "Бодрит! Люпи записал: «Подпрыгивает на месте»." },
        { w: 1, fx: { stamina: -1 }, text: "Карлос уснул стоя. Люпи записал: «Перебрал с овсянкой»." },
      ],
    },
  },
  {
    id: "lyupi-telescope", ...LYUPI, places: ["holmy", "yagodnyy"], once: true,
    text: "— Сегодня идеальное небо, а телескоп один я не донесу. Поможешь поднять его повыше?",
    left: { label: "Спина болит" },
    right: { label: "Помогу", fx: { stamina: -2, coins: 6 }, text: "Наверху Люпи показал на яркую точку и сказал, что туда тоже можно дойти. Наверное, шутил." },
  },
  {
    id: "pupo-cocoa", ...PUPO, places: ["holmy"],
    text: "— Ложись рядом, росинки уже греют какао! Вот только плюшки с корицей кончились. Скинемся?",
    left: { label: "Пойду дальше" },
    right: { label: "Скинемся", fx: { coins: -2, stamina: 4, health: 2 }, text: "До вечера лежали на пледе и ничего не делали. Пупо сказал, что получилось отлично." },
  },
  {
    id: "koreshok-portrait", ...KORESHOK, places: ["pitychiy-les", "rynok"],
    text: "— Стой! Вот так и стой! У тебя очень подходящее лицо. Полчасика не шевелись, ладно?",
    left: { label: "Шевелиться", text: "— Ну вот, — вздохнула Корешок и стала рисовать улитку." },
    right: { label: "Замереть", fx: { stamina: -1, coins: 4 }, text: "Портрет купили раньше, чем он высох. Корешок честно поделилась." },
  },
  {
    id: "koreshok-bush", name: "Подозрительный куст", pic: "/encyclopedia/vkusnika-q8ow.webp", focus: "50% 50%", places: ["pitychiy-les", "holmy"], once: true,
    text: "Этот ягодный куст Карлос сегодня видит уже третий раз. Каждый раз в новом месте.",
    left: { label: "Не замечать", text: "Куст обиженно зашуршал и отстал." },
    right: { label: "Поздороваться", fx: { health: 2 }, text: "Куст рассмеялся и превратился в Корешок. За наблюдательность полагается горсть вкусники." },
  },
  {
    id: "semik-seeds", ...SEMIK, places: ["kruzhye", "pitychiy-les"],
    text: "— Смотри, новые семена! Что вырастет, понятия не имею. Посадим и попробуем?",
    left: { label: "Воздержусь" },
    right: {
      label: "Давай",
      roll: [
        { w: 2, fx: { health: 2 }, text: "Выросла вишня. Семик удивился больше всех." },
        { w: 2, fx: { stamina: 3 }, text: "Питайя! Сочная, сил сразу прибавилось." },
        { w: 1, fx: { health: -2 }, text: "Ядовитый плющ. Семик очень извинялся, не переставая улыбаться." },
      ],
    },
  },
  {
    id: "semik-flower", ...SEMIK, places: ["kruzhye", "pitychiy-les"], once: true, ifNot: "flower",
    text: "— Передай Корешок этот перелив. Только не говори, что от меня. И что покраснел, тоже не говори.",
    left: { label: "Передай сам", text: "Семик улыбнулся, кивнул и никуда не пошёл." },
    right: { label: "Передам", set: "flower", text: "Цветок в рюкзаке каждую минуту меняет цвет. Волнуется, видимо." },
  },
  {
    id: "koreshok-flower", ...KORESHOK, places: ["pitychiy-les", "rynok"], if: "flower", urgent: true,
    text: "— Ого, перелив! Это мне? А от кого?",
    left: { label: "Это секрет", unset: "flower", fx: { coins: 6 }, text: "— Обожаю секреты! — Корешок сунула Карлосу монеты «за таинственность» и тут же забыла, о чём шла речь." },
    right: { label: "От Семика", unset: "flower", fx: { health: 3 }, text: "— Какой он милый, всем цветы дарит! — сказала Корешок и угостила ягодами. Ничего-то она не поняла." },
  },
  {
    id: "shushin-wood", ...SHUSHIN, places: ["ovrazhnaya-loshchina"],
    text: "— Доброй ночи. Я собрал хворост, а до пенька не дотащу. Поможешь? Потом посидим.",
    left: { label: "Тороплюсь" },
    right: { label: "Донесу", fx: { stamina: -1, health: 4 }, text: "Посидели молча. Рядом с Шушинем почему-то перестало болеть всё, что болело. Он и сам не знает почему." },
  },
  {
    id: "raduch-test", ...RADUCH, places: ["mistikorp", "bezdna-hu", "mys", "hrebet", "amorantikum"],
    text: "— Доброволец? Отлично. Постой возле аномалии, пока я снимаю показания. Это почти безопасно. Слово «почти» запомни.",
    left: { label: "Я не доброволец", text: "— Все так говорят, — хмыкнул Радуч и что-то записал." },
    right: {
      label: "Постою",
      roll: [
        { w: 1, fx: { coins: 7 }, text: "Прибор пискнул, Радуч присвистнул. Заплатил сразу и подозрительно вежливо." },
        { w: 1, fx: { coins: 7, health: -2 }, text: "Аномалия чихнула. — Ценнейшие данные! — обрадовался Радуч и отсчитал монеты." },
      ],
    },
  },
  {
    id: "raduch-buy", ...RADUCH, places: ["mistikorp", "bezdna-hu", "mys", "hrebet", "amorantikum", "pitychiy-les"], needBag: true,
    text: "— У тебя в рюкзаке что-то фонит. Не спрашиваю, откуда. Заплачу вдвое, если отдашь самое странное.",
    left: { label: "Не отдам" },
    right: { label: "Продать лучшую", go: "sell-best" },
  },
  {
    id: "dusoch-buy", ...DUSOCH, places: ["kruzhye", "rynok"], needBag: true,
    text: "— Вещички? Показывай! Для хорошей вещички у меня всегда найдётся место в чемодане.",
    left: { label: "Оставлю себе" },
    right: { label: "Продать все", go: "sell-all" },
  },
  {
    id: "dusoch-case", ...DUSOCH, places: ["kruzhye", "rynok"],
    text: "— Помоги донести чемоданы до лавки. Они пустые. Почти. Главное, не открывай тот, что рычит.",
    left: { label: "Который рычит?!" },
    right: { label: "Взяться", fx: { stamina: -2, coins: 6 }, text: "Чемодан рычал всю дорогу, но донёсся. Дусоч расплатился." },
  },
  {
    id: "smith-spear", name: "Торговец железом", pic: "/map/rynok.webp", fit: "contain", places: ["rynok", "kruzhye"], noWeapon: "spear",
    text: "— Твоим мечом только масло мазать. Бери копьё! Восемь монет, и острый конец уже в подарок.",
    left: { label: "Меч мне дорог" },
    right: { label: "Купить копьё", fx: { coins: -8 }, weapon: "spear", text: "Торговец показал, каким концом вперёд. На всякий случай дважды." },
  },
  {
    id: "dusoch-axe", ...DUSOCH, places: ["kruzhye", "rynok"], noWeapon: "axe",
    text: "— Есть топор. Лежал в том самом чемодане, который рычит. Отдам за четырнадцать монет, лишь бы больше туда не лазить.",
    left: { label: "Не рискну" },
    right: { label: "Купить топор", fx: { coins: -14 }, weapon: "axe", text: "Дусоч зажмурился, сунул руку в чемодан и вытащил топор. Чемодан обиделся." },
  },
  {
    id: "dusoch-zvonar", ...DUSOCH, places: ["kruzhye", "rynok"], noDetector: "zvonar", often: 4,
    text: "— С Пищалкой ходишь? Смело. Возьми Звонаря, он чует редкие вещички. Восемь монет — и звон по утрам бесплатно.",
    left: { label: "Мне и так звонко" },
    right: { label: "Купить Звонаря", fx: { coins: -8 }, detector: "zvonar", text: "Звонарь тренькнул в знак знакомства. Дусоч облегчённо закрыл чемодан." },
  },
  {
    id: "raduch-chuyka", ...RADUCH, places: ["mistikorp", "mys", "hrebet", "amorantikum", "pitychiy-les", "bezdna-hu"], noDetector: "chuyka", often: 4,
    text: "— Это Чуйка. Спит, пока рядом нет ничего стоящего. Шестнадцать монет, и не вздумай её будить по пустякам.",
    left: { label: "Пусть спит" },
    right: { label: "Взять Чуйку", fx: { coins: -16 }, detector: "chuyka", text: "Чуйка приоткрыла один глаз, оценила Карлоса и уснула обратно. Кажется, одобрила." },
  },
  {
    id: "raduch-veshichkometr", ...RADUCH, places: ["mistikorp", "mys", "hrebet", "amorantikum", "bezdna-hu"], noDetector: "veshichkometr", often: 4,
    text: "— Вещичкометр. Моя лучшая работа, ловит даже легендарные вещички. Тридцать монет. И нет, я не торгуюсь.",
    left: { label: "Дороговато", text: "— Дёшево не бывает хорошо, — пожал плечами Радуч." },
    right: { label: "Купить", fx: { coins: -30 }, detector: "veshichkometr", text: "Сфера ожила и закрутилась. Радуч попрощался с ней чуть теплее, чем с Карлосом." },
  },
  {
    id: "listopun", name: "Листопун", doodle: "leaves", places: ["pitychiy-les", "holmy", "zagorye", "yagodnyy"], once: true,
    text: "Листопун сидит поперёк тропы и плачет: увидел, как одна улитка подождала другую.",
    left: { label: "Обойти", fx: { stamina: -1 }, text: "Пришлось лезть через кусты. Сзади растроганно всхлипнули." },
    right: { label: "Посидеть рядом", item: "sleza-listopuna", text: "Поплакали вместе. Одна слеза застыла янтарём, и листопун отдал её Карлосу." },
  },
  {
    id: "rosinki", name: "Росинки", doodle: "sparks", places: ["pitychiy-les", "ovrazhnaya-loshchina", "holmy"],
    text: "Росинки кружат над тропой и тянут за рукав: им что-то нужно, и это что-то в стороне.",
    left: { label: "Не сейчас" },
    right: {
      label: "Идти за ними",
      roll: [
        { w: 2, fx: { coins: 5 }, text: "Росинка увязла в смоле. Карлос её вытащил, а под корягой нашлись чьи-то монеты." },
        { w: 1, fx: { stamina: -1, health: 1 }, text: "Оказалось, им просто не хватало зрителя. Танцевали долго и очень старались." },
      ],
    },
  },
  {
    id: "pie", name: "Торговка пирожками", pic: "/map/rynok.webp", fit: "contain", places: ["rynok", "kruzhye"],
    text: "— Пирожки с вкусникой! Горячие! Один за две монеты, а смотреть бесплатно, но недолго.",
    left: { label: "Посмотреть" },
    right: { label: "Купить", fx: { coins: -2, health: 3 }, text: "Пирожок кончился быстрее, чем остыл." },
  },
  {
    id: "bed", name: "Хозяйка ночлега", pic: "/map/kruzhye.webp", fit: "contain", places: ["kruzhye", "rynok", "shepchushchee"],
    text: "— Есть свободная кровать. С подушкой! Три монеты за ночь, храп — за отдельную плату.",
    left: { label: "Обойдусь" },
    right: { label: "Остаться", fx: { coins: -3, stamina: 6, health: 1 }, text: "Карлос проспал до полудня и ни разу об этом не пожалел." },
  },
];

/* ---------- враги ----------
   Правила боя — fight.ts */
const RUN = (label: string) => ({ label, fx: { stamina: -2 } });
const FIGHT = (label = "В бой") => ({ label, go: "fight" as const });

const ENEMIES: Omit<Card, "type">[] = [
  {
    id: "krapivnik", name: "Крапивник", doodle: "nettle", hp: 4, dmg: [1, 1], loot: 3, weak: "cut", won: "Крапивник бросил монеты и нырнул обратно в заросли. Чесаться Карлос будет ещё неделю.", places: ["kruzhye", "rynok", "holmy", "zagorye", "yagodnyy"],
    text: "Крапивник вынырнул из зарослей и принюхался к рюкзаку. Пироги они воруют из поколения в поколение.",
    left: RUN("Убежать"), right: FIGHT(),
  },
  {
    id: "zukop", name: "Зукоп", doodle: "burrow", hp: 5, dmg: [1, 1], loot: 4, weak: "heavy", won: "Зукоп признал, что крыша и так была старая, доплатил за беспокойство и ушёл под землю.", places: ["pitychiy-les", "hrebet", "shepchushchee", "barhonda"],
    text: "Земля под ногами просела: Карлос наступил на крышу чужой норы. Зукоп вылез посмотреть, кто теперь будет её чинить.",
    left: RUN("Убежать"), right: FIGHT(),
  },
  {
    id: "putin", name: "Путинь", doodle: "thicket", hp: 5, dmg: [1, 2], loot: 4, weak: "pierce", won: "Путинь фыркнул и посторонился. На тропе остались чьи-то монеты. Кажется, прошлого гостя.", places: ["ovrazhnaya-loshchina", "pitychiy-les"],
    text: "Из кустов вышел путинь, зарычал и загородил дорогу. Путини не любят случайных гостей.",
    left: RUN("Отступить"), right: FIGHT(),
  },
  {
    id: "zver", name: "Дикий зверь", doodle: "thicket", hp: 7, dmg: [1, 2], loot: 6, weak: "pierce", won: "Глаза моргнули, попятились и погасли. Там, где они светились, нашлись монеты.", places: ["pitychiy-les", "hrebet", "barhonda", "zagorye", "mys", "shepchushchee"],
    text: "Два глаза смотрят из темноты, не мигая. По хрусту веток ясно, что к глазам прилагается всё остальное.",
    left: RUN("Пятиться"), right: FIGHT(),
  },
  {
    id: "mutant", name: "Искажённый зверь", doodle: "mutant", hp: 10, dmg: [1, 3], loot: 12, weak: "heavy", tough: "cut", drop: { weapon: "crystal-blade", chance: 0.4 }, won: "Зверь закрыл глаза по одному и растворился в тумане. На земле блестят монеты.", places: ["bezdna-hu", "mistikorp", "ovrazhnaya-loshchina", "amorantikum"],
    text: "Когда-то это был обычный зверь, но искажённый эфир добавил ему глаз. Все они нашли Карлоса.",
    left: RUN("Бежать без оглядки"), right: FIGHT(),
  },
];

/* ---------- аномалии ---------- */
const PASS = { label: "Пройти мимо" };
const REACH = { label: "Достать детектор", go: "anomaly" as const };

const ANOMALIES: Omit<Card, "type">[] = [
  {
    id: "anomaly-quiet", name: "Тихая аномалия", doodle: "anomaly", tier: 1, places: ["kruzhye", "rynok", "holmy", "pitychiy-les", "zagorye", "mys", "yagodnyy"],
    text: "Воздух над тропой свернулся клубком и тихонько мурлычет. Внутри что-то блестит.",
    left: PASS, right: REACH,
  },
  {
    id: "anomaly-ringing", name: "Звенящая аномалия", doodle: "anomaly", tier: 2, places: ["pitychiy-les", "ovrazhnaya-loshchina", "hrebet", "barhonda", "shepchushchee", "amorantikum", "mistikorp", "mys", "yagodnyy"],
    text: "Пространство звенит, как пустой стакан. Камешек, брошенный внутрь, прилетел обратно с другой стороны.",
    left: PASS, right: REACH,
  },
  {
    id: "anomaly-greedy", name: "Жадная аномалия", doodle: "anomaly", tier: 3, places: ["bezdna-hu", "mistikorp", "amorantikum", "hrebet"],
    text: "Эта аномалия уже проглотила дерево и половину тени Карлоса. То, что она прячет, наверняка того стоит.",
    left: PASS, right: REACH,
  },
];

/* ---------- путь внутри места ---------- */
const map = (id: string) => ({ pic: `/map/${id}.webp`, fit: "contain" as const, places: [id] });

const PATHS: Omit<Card, "type">[] = [
  {
    id: "camp", name: "Место для привала", doodle: "camp", places: ["pitychiy-les", "ovrazhnaya-loshchina", "mys", "hrebet", "barhonda", "zagorye", "yagodnyy", "amorantikum", "mistikorp", "bezdna-hu", "holmy"],
    text: "Под большим корнем сухо, рядом есть хворост. Впереди тропа ныряет в сумерки.",
    left: { label: "Идти, пока светло" },
    right: {
      label: "Развести костёр",
      roll: [
        { w: 4, fx: { stamina: 4 }, text: "Костёр потрескивал, никто не рычал. Хорошая ночь." },
        { w: 1, fx: { stamina: 3, coins: -2 }, text: "Выспался отлично. Монет, правда, к утру стало меньше, а вокруг полно чьих-то следов." },
      ],
    },
  },
  {
    id: "club", name: "Крепкая коряга", doodle: "thicket", places: ["pitychiy-les", "ovrazhnaya-loshchina", "holmy"], noWeapon: "club",
    text: "Поперёк тропы лежит коряга. Если отломить лишнее, выйдет неплохая дубина.",
    left: { label: "Перешагнуть" },
    right: { label: "Сделать дубину", fx: { stamina: -1 }, weapon: "club", text: "Лишнего оказалось много, но дубина получилась на славу." },
  },
  {
    id: "hammer", name: "Молот в стене", places: ["mistikorp", "amorantikum"], pic: "/map/mistikorp.webp", fit: "contain", noWeapon: "hammer",
    text: "Из стены торчит рукоять молота. Кто-то давным-давно ударил и не смог забрать.",
    left: { label: "Не трогать" },
    right: { label: "Вытащить", fx: { stamina: -3 }, weapon: "hammer", text: "На третий раз стена сдалась. Молот тяжёлый, и это его лучшее качество." },
  },
  {
    id: "stream", name: "Ручей", ...map("holmy"),
    text: "Тропа упёрлась в ручей. Слева далеко виднеется мостик, справа — брод, и на дне что-то поблёскивает.",
    left: { label: "К мостику", fx: { stamina: -1 } },
    right: {
      label: "Вброд",
      roll: [
        { w: 1, fx: { coins: 4 }, text: "На дне и правда лежали монеты. Ботинки высохли не скоро." },
        { w: 1, fx: { health: -1 }, text: "Блестел скользкий камень. Карлос проверил его коленкой." },
      ],
    },
  },
  {
    id: "swamp", name: "Чвакающее болото", ...map("pitychiy-les"),
    text: "Впереди чвакает. Можно прыгать по кочкам, а можно обойти, но это полдня.",
    left: { label: "В обход", fx: { stamina: -2 } },
    right: {
      label: "По кочкам",
      roll: [
        { w: 2, text: "Кочки попались порядочные: ни одна не уплыла." },
        { w: 1, fx: { health: -2 }, text: "Третья кочка обиделась и нырнула. Вместе с Карлосом." },
      ],
    },
  },
  {
    id: "clicking", name: "Сухой пень", pic: "/map/pitychiy-les.webp", fit: "contain", places: ["ovrazhnaya-loshchina"],
    text: "Тропа огибает сухой пень со светящимися жуками. Налево темно и тихо, направо светло, но кто-то щёлкает зубами.",
    left: { label: "Где тихо", fx: { stamina: -1 } },
    right: {
      label: "Где светло",
      roll: [
        { w: 1, fx: { health: 1, stamina: 1 }, text: "Карлос вежливо пощёлкал в ответ. Его пропустили и даже показали короткую дорогу." },
        { w: 1, fx: { health: -1 }, text: "Карлос пощёлкал в ответ. Судя по укусу, сказал что-то не то." },
      ],
    },
  },
  {
    id: "alley", name: "Две улочки", ...map("kruzhye"),
    text: "Налево пахнет хлебом, направо кто-то громко ищет помощника чинить забор.",
    left: { label: "На запах", fx: { coins: -1, health: 1 }, text: "Краюха тёплого хлеба стоила одну монету и каждой своей крошки." },
    right: { label: "Чинить забор", fx: { stamina: -1, coins: 3 }, text: "Забор стоит ровно. Почти." },
  },
  {
    id: "stalls", name: "Торговые ряды", ...map("rynok"),
    text: "Слева толпа обступила игру в напёрстки, справа тихий проход между навесами.",
    left: {
      label: "Сыграть",
      fx: { coins: -2 },
      roll: [
        { w: 1, fx: { coins: 4 }, text: "Горошина нашлась! Ведущий удивился: он её туда не клал." },
        { w: 2, fx: { coins: -2 }, text: "Горошины не оказалось ни под одним напёрстком." },
      ],
    },
    right: { label: "Пройти тихо" },
  },
  {
    id: "lighthouse", name: "Маяк", ...map("mys"),
    text: "Дверь маяка открыта. Наверх ведёт длинная лестница, вниз к воде — короткая тропинка.",
    left: { label: "К воде", roll: [{ w: 1, fx: { coins: 3 }, text: "Волна вынесла к ногам пару монет и ушла по своим делам." }, { w: 1, text: "Море было занято и ничего не принесло." }] },
    right: { label: "Наверх", fx: { stamina: -1, health: 2 }, text: "Сверху видно полмира. От такого воздуха даже синяки проходят." },
  },
  {
    id: "pass", name: "Перевал", ...map("hrebet"),
    text: "Налево — перевал, где дует так, что сносит мысли. Направо — пещера, из которой звенит.",
    left: { label: "Через перевал", fx: { stamina: -2 } },
    right: { label: "В пещеру", go: "anomaly" }, tier: 2,
  },
  {
    id: "tower", name: "Башня слёз и соли", ...map("barhonda"),
    text: "От кривой башни тянется узкая полоска тени. По гребню дюны короче, но солнце там в полную силу.",
    left: { label: "В тень", fx: { stamina: 2 }, text: "В тени башни прохладно, и ветер солёный, как на море." },
    right: {
      label: "По гребню",
      roll: [
        { w: 1, fx: { coins: 5 }, text: "Ветер сдул песок с чьего-то старого кошелька." },
        { w: 1, fx: { health: -2 }, text: "Солнце победило. Карлос скатился с дюны и полежал там немного." },
      ],
    },
  },
  {
    id: "petals", name: "Розовое поле", ...map("zagorye"),
    text: "Цветы кивают на ветру. В одних хочется лечь, а под другими что-то копошится.",
    left: { label: "Прилечь", fx: { stamina: 3 }, text: "Приснилось, что Карлос — цветок и никуда не надо идти." },
    right: {
      label: "Посмотреть, кто там",
      roll: [
        { w: 2, item: "krupica", text: "Никого. Зато нашёлся огромный камень из одной-единственной песчинки." },
        { w: 1, fx: { health: -1 }, text: "Там копошились те, кому не нравится, когда на них смотрят." },
      ],
    },
  },
  {
    id: "doors", name: "Круглые двери", ...map("shepchushchee"),
    text: "Две двери в земле. За левой шепчутся, за правой притихли, как только подошёл Карлос.",
    left: { label: "Где шепчутся", fx: { stamina: 2, health: 1 }, text: "Пустили погреться и шёпотом накормили супом." },
    right: {
      label: "Где притихли",
      roll: [
        { w: 1, fx: { coins: 6 }, text: "Там репетировали сюрприз. Не для Карлоса, но досталось и ему." },
        { w: 1, fx: { health: -2 }, text: "Притихли, потому что целились. Чем-то тяжёлым и, кажется, репой." },
      ],
    },
  },
  {
    id: "berries", name: "Ягодные кусты", ...map("yagodnyy"),
    text: "Слева знакомая вкусника. Справа ягоды, похожие на глаза, и они вроде бы не следят.",
    left: { label: "Вкусника", fx: { health: 2 }, text: "Сладко и немного кисло. Как малина, которая дружит с арбузом." },
    right: { label: "Глазастые", item: "glaznika", fx: { stamina: -1 }, text: "Глазника! Пришлось лезть на самый край, зато такая растёт редко." },
  },
  {
    id: "corridor", name: "Серые корпуса", ...map("amorantikum"),
    text: "Коридор раздваивается. Слева мигает лампа, справа гудит так, что дрожат стены.",
    left: { label: "К лампе", roll: [{ w: 1, fx: { coins: 4 }, text: "Под лампой стоял стол, в столе лежали монеты. Стол не возражал." }, { w: 1, fx: { stamina: -1 }, text: "Коридор сделал круг и привёл обратно." }] },
    right: { label: "На гул", go: "anomaly" }, tier: 3,
  },
  {
    id: "junk", name: "Мусорная роща", ...map("mistikorp"),
    text: "Между трубами выросла целая роща из мусора. Обойти её или покопаться?",
    left: { label: "Обойти", fx: { stamina: -1 } },
    right: {
      label: "Покопаться",
      roll: [
        { w: 1, item: "videokasseta", text: "Видеокассета! Стоило взять её в руки, как вспомнился чужой день рождения." },
        { w: 1, fx: { health: -2 }, text: "Роща оказалась острее, чем выглядела." },
      ],
    },
  },
  {
    id: "edge", name: "Край бездны", ...map("bezdna-hu"),
    text: "Тропа идёт вдоль самого края. Снизу поднимается тёплый свет, а сухие деревья тянутся прочь от него.",
    left: { label: "Подальше от края", fx: { stamina: -1 } },
    right: { label: "Заглянуть вниз", go: "anomaly" }, tier: 3,
  },
];

const typed = (type: CardType, list: Omit<Card, "type">[]): Card[] => list.map((c) => ({ ...c, type }));

export const CARDS: Card[] = [...typed("npc", NPCS), ...typed("enemy", ENEMIES), ...typed("anomaly", ANOMALIES), ...typed("path", PATHS)];
export const getCard = (id: string) => CARDS.find((c) => c.id === id);

/** чем закончилась жизнь — по виду последней карточки */
export const ENDINGS: Record<CardType, string[]> = {
  npc: ["Карлос переоценил дружелюбие. Или свой желудок.", "Доброе дело оказалось последним. Зато добрым."],
  enemy: ["Враг оказался сильнее. Зато будет что рассказать в следующей жизни.", "Карлос держался достойно. Но недолго."],
  anomaly: ["Аномалия вытащила Карлоса раньше, чем он вытащил вещичку.", "Вспышка, хлопок — и на тропе остался один ботинок."],
  path: ["Дорога оказалась длиннее Карлоса.", "Карлос присел отдохнуть на минутку. На очень долгую минутку."],
};
