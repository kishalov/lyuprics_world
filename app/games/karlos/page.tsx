import { SiteHeader } from "@/components/site/SiteNav";
import KarlosApp from "@/components/karlos/KarlosApp";
import { pageMeta } from "@/lib/meta";

export const metadata = pageMeta({
  title: "1000 жизней Карлоса",
  description: "Текстовое приключение на карточках: ведите Карлоса по землям Ыш, помогайте встречным, убегайте от врагов и вытаскивайте вещички из аномалий.",
  path: "/games/karlos",
});

export default function KarlosPage() {
  return (
    <div className="site">
      <SiteHeader active="games" />
      <main className="site-main">
        <div className="page-title">
          <h1>1000 жизней Карлоса</h1>
          <p>Приключение на карточках: каждый свайп решает, куда Карлос пойдёт и чем это для него кончится.</p>
        </div>
        <KarlosApp />
      </main>
    </div>
  );
}
