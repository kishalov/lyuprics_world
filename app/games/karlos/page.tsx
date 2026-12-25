import { SiteHeader } from "@/components/site/SiteNav";
import KarlosApp from "@/components/karlos/KarlosApp";
import { ITEMS } from "@/game/items";
import { entryLead, entryUrl, getEntry } from "@/data/encyclopedia";
import { pageMeta } from "@/lib/meta";

export const metadata = pageMeta({
  title: "1000 жизней Карлоса",
  description: "Текстовое приключение на карточках: ведите Карлоса по землям Ыш, помогайте встречным, убегайте от врагов и вытаскивайте вещички из аномалий.",
  path: "/games/karlos",
});

export default function KarlosPage() {
  // описания находок для инвентаря — из энциклопедии
  const info = Object.fromEntries(
    ITEMS.flatMap((it) => {
      const e = getEntry(it.id);
      return e ? [[it.id, { text: entryLead(e), url: entryUrl(e) }]] : [];
    }),
  );
  return (
    <div className="site">
      <SiteHeader active="games" />
      <main className="site-main">
        <div className="page-title">
          <h1>1000 жизней Карлоса</h1>
          <p>Приключение на карточках: каждый свайп решает, куда Карлос пойдёт и чем это для него кончится.</p>
        </div>
        <KarlosApp info={info} />
      </main>
    </div>
  );
}
