/* =====================================================================
   1000 ЖИЗНЕЙ КАРЛОСА — МЕСТА И ДОРОГИ
   id — те же, что на карте мира (src/data/world.ts). near — куда отсюда
   ведут тропы: из них собирается развилка. Тропа работает в обе стороны,
   записать её достаточно у одного из мест.
   ===================================================================== */

export interface Place {
  id: string;
  name: string;
  /** что видно с развилки, когда место ещё впереди */
  ahead: string;
  /** рисунок с карты */
  pic: string;
  /** сколько выносливости стоит дорога сюда */
  cost: number;
  near: string[];
  /** как часто здесь попадаются карточки каждого вида */
  deck: { npc: number; enemy: number; anomaly: number; path: number };
}

export const START = "kruzhye";

export const PLACES: Place[] = [
  { id: "kruzhye", name: "Кружье", ahead: "крыши, огороды и свет в окнах", pic: "/map/kruzhye.webp", cost: 1, near: ["pitychiy-les", "rynok", "holmy"], deck: { npc: 6, enemy: 1, anomaly: 1, path: 2 } },
  { id: "rynok", name: "Рынок", ahead: "пёстрые навесы и запах еды", pic: "/map/rynok.webp", cost: 1, near: ["pitychiy-les", "mys"], deck: { npc: 7, enemy: 1, anomaly: 1, path: 1 } },
  { id: "holmy", name: "Питучие холмы", ahead: "низкая трава, и питы поют про погоду", pic: "/map/holmy.webp", cost: 1, near: ["barhonda", "hrebet"], deck: { npc: 6, enemy: 1, anomaly: 2, path: 2 } },
  { id: "pitychiy-les", name: "Питучий лес", ahead: "деревья до самого неба, внутри темно", pic: "/map/pitychiy-les.webp", cost: 1, near: ["ovrazhnaya-loshchina", "hrebet"], deck: { npc: 4, enemy: 3, anomaly: 3, path: 2 } },
  { id: "ovrazhnaya-loshchina", name: "Овражная лощина", ahead: "самая дремучая часть леса, и там кто-то щёлкает зубами", pic: "/map/pitychiy-les.webp", cost: 1, near: ["mys", "mistikorp", "bezdna-hu"], deck: { npc: 3, enemy: 4, anomaly: 3, path: 2 } },
  { id: "mys", name: "Мыс «Живущий»", ahead: "полосатый маяк и ветер с моря", pic: "/map/mys.webp", cost: 1, near: ["mistikorp"], deck: { npc: 2, enemy: 2, anomaly: 2, path: 3 } },
  { id: "hrebet", name: "Драконий хребет", ahead: "острые вершины и ни одной лавочки", pic: "/map/hrebet.webp", cost: 2, near: ["zagorye", "shepchushchee", "bezdna-hu"], deck: { npc: 1, enemy: 3, anomaly: 3, path: 3 } },
  { id: "barhonda", name: "Бархонда", ahead: "дюны и одинокая кривая башня", pic: "/map/barhonda.webp", cost: 2, near: ["zagorye"], deck: { npc: 1, enemy: 3, anomaly: 3, path: 3 } },
  { id: "zagorye", name: "Загорье", ahead: "розовые поля, цветы выше домов", pic: "/map/zagorye.webp", cost: 1, near: ["shepchushchee"], deck: { npc: 2, enemy: 2, anomaly: 2, path: 3 } },
  { id: "shepchushchee", name: "Шепчущее королевство", ahead: "круглые двери прямо в земле", pic: "/map/shepchushchee.webp", cost: 1, near: ["yagodnyy", "amorantikum"], deck: { npc: 3, enemy: 2, anomaly: 2, path: 3 } },
  { id: "yagodnyy", name: "Ягодный перевал", ahead: "скала, кусты с ягодами и огромный телескоп", pic: "/map/yagodnyy.webp", cost: 2, near: ["amorantikum"], deck: { npc: 1, enemy: 2, anomaly: 2, path: 4 } },
  { id: "amorantikum", name: "Аморантикум", ahead: "серые корпуса, и гудит что-то внутри", pic: "/map/amorantikum.webp", cost: 1, near: ["bezdna-hu"], deck: { npc: 1, enemy: 3, anomaly: 4, path: 3 } },
  { id: "mistikorp", name: "Мистикорп", ahead: "трубы, трубы и мусорная роща", pic: "/map/mistikorp.webp", cost: 1, near: ["bezdna-hu"], deck: { npc: 2, enemy: 3, anomaly: 4, path: 3 } },
  { id: "bezdna-hu", name: "Бездна Ху", ahead: "сухие деревья и дыра, у которой не видно дна", pic: "/map/bezdna-hu.webp", cost: 2, near: [], deck: { npc: 1, enemy: 4, anomaly: 6, path: 2 } },
];

export const getPlace = (id: string) => PLACES.find((p) => p.id === id) || PLACES[0];

/** соседи с учётом того, что тропы двусторонние */
export const neighbours = (id: string): string[] => [
  ...new Set([...getPlace(id).near, ...PLACES.filter((p) => p.near.includes(id)).map((p) => p.id)]),
];
