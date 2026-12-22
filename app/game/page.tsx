import { SiteHeader } from "@/components/site/SiteNav";
import GameApp from "@/components/game/GameApp";
import { ITEMS } from "@/game/items";
import { entryUrl, getEntry } from "@/data/encyclopedia";
import { pageMeta } from "@/lib/meta";

export const metadata = pageMeta({
  title: "Лови вещички",
  description: "Мини-игра в духе «Ну, погоди!»: ловите вещички мира люприков, собирайте коллекцию и покупайте детекторы получше.",
  path: "/game",
});

export default function GamePage() {
  // ссылки из коллекции в энциклопедию — только на те вещички, у которых уже есть карточка
  const links: Record<string, string> = {};
  for (const it of ITEMS) {
    const e = getEntry(it.id);
    if (e) links[it.id] = entryUrl(e);
  }
  return (
    <div className="site">
      <SiteHeader />
      <main className="site-main">
        <div className="page-title">
          <h1>Лови вещички</h1>
          <p>Вещички сыплются из аномальных облачков — ловите их чемоданом, собирайте коллекцию и копите монетки на детектор получше.</p>
        </div>
        <GameApp links={links} />
      </main>
    </div>
  );
}
