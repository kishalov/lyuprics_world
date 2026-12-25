import Link from "next/link";
import { SiteHeader } from "@/components/site/SiteNav";
import { pageMeta } from "@/lib/meta";

export const metadata = pageMeta({
  title: "Игры",
  description: "Мини-игры по миру люприков: «Охота за вещичками», «Семик и живой сад», «Земли Ыш сафари» и «1000 жизней Карлоса».",
  path: "/games",
});

const GAMES = [
  {
    href: "/games/okhota",
    name: "Охота за вещичками",
    pic: "/game/dusoch/idle-1.webp",
    text: "Дусоч ловит чемоданом вещички, падающие из аномальных облачков. Собирайте коллекцию и покупайте детекторы получше.",
  },
  {
    href: "/games/semik",
    name: "Семик и живой сад",
    pic: "/game/semik/cover.webp",
    text: "Спокойная игра без проигрыша: обводите поляны ростками, выращивайте сады и дружите с теми, кто там живёт.",
  },
  {
    href: "/games/safari",
    name: "Земли Ыш сафари",
    pic: null,
    text: "Бесконечный спуск по склонам: прыжки, сальто, задания, дзен-режим и герои со своими умениями. Пока прототип.",
  },
  {
    href: "/games/karlos",
    name: "1000 жизней Карлоса",
    pic: "/game/karlos/cover.webp",
    text: "Приключение на карточках: свайп влево или вправо решает, кому помочь, от кого убежать и куда свернуть. Пока прототип.",
  },
];

export default function GamesPage() {
  return (
    <div className="site">
      <SiteHeader active="games" />
      <main className="site-main">
        <div className="page-title">
          <h1>Игры</h1>
          <p>Мини-игры по миру люприков. Прогресс сохраняется в браузере.</p>
        </div>
        <ul className="games-list">
          {GAMES.map((g) => (
            <li key={g.href}>
              <Link href={g.href} className="games-card">
                <span className="games-pic">
                  {g.pic ? (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img src={g.pic} alt="" />
                  ) : (
                    <span className="games-stub" aria-hidden="true" />
                  )}
                </span>
                <span className="games-text">
                  <b>{g.name}</b>
                  <span>{g.text}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </main>
    </div>
  );
}
