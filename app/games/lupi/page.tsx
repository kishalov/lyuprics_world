import type { Metadata } from "next";
import { SiteHeader } from "@/components/site/SiteNav";
import LupiApp from "@/components/lupi/LupiApp";
import { pageMeta } from "@/lib/meta";

/* Прототип: открывается только по прямой ссылке. Когда игра будет готова для всех —
   убрать robots и добавить карточку в app/games/page.tsx. */
export const metadata: Metadata = {
  ...pageMeta({
    title: "Алхимическая лаборатория Люпи",
    description: "Варите зелья, выращивайте растения, раскалывайте жеоды и отправляйтесь за ингредиентами в Питучий лес.",
    path: "/games/lupi",
  }),
  robots: { index: false, follow: false },
};

export default function LupiPage() {
  return (
    <div className="site">
      <SiteHeader active="games" />
      <main className="site-main">
        <div className="page-title">
          <h1>Лаборатория Люпи</h1>
          <p>Игра про зельеварение. Пока прототип: что-то ещё не нарисовано, а что-то может сломаться.</p>
        </div>
        <LupiApp />
      </main>
    </div>
  );
}
