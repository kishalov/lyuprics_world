import { SiteHeader } from "@/components/site/SiteNav";
import SafariApp from "@/components/safari/SafariApp";
import { pageMeta } from "@/lib/meta";

export const metadata = pageMeta({
  title: "Земли Ыш сафари",
  description: "Бесконечный спуск по склонам Земель Ыш: прыжки, сальто, задания, дзен-режим и герои мира люприков со своими умениями.",
  path: "/games/safari",
});

export default function SafariPage() {
  return (
    <div className="site">
      <SiteHeader active="games" />
      <main className="site-main">
        <div className="page-title">
          <h1>Земли Ыш сафари</h1>
          <p>Бесконечный спуск по склонам Земель Ыш. Прыгайте через камни, крутите сальто, выполняйте задания и открывайте новых героев.</p>
        </div>
        <SafariApp />
      </main>
    </div>
  );
}
