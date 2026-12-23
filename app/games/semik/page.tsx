import { SiteHeader } from "@/components/site/SiteNav";
import SemikApp from "@/components/semik/SemikApp";
import { pageMeta } from "@/lib/meta";

export const metadata = pageMeta({
  title: "Семик и живой сад",
  description: "Спокойная игра про Семика: обводите поляны Аморантикума ростками, превращайте их в сады и подружитесь со всеми, кто там живёт.",
  path: "/games/semik",
});

export default function SemikPage() {
  return (
    <div className="site">
      <SiteHeader active="games" />
      <main className="site-main">
        <div className="page-title">
          <h1>Семик и живой сад</h1>
          <p>Обводите поляны Аморантикума ростками: всё внутри зацветёт, а те, кто там жил, станут друзьями.</p>
        </div>
        <SemikApp />
      </main>
    </div>
  );
}
