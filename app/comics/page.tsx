import Link from "next/link";
import { SiteHeader } from "@/components/site/SiteNav";
import { ComicIcon } from "@/components/site/Icons";
import ComicProgress from "@/components/comics/ComicProgress";
import Support from "@/components/comics/Support";
import { getSeries, getSupport } from "@/lib/comics";
import { hasSupport, pageUrl, pagesLabel } from "@/lib/comic-format";
import { pageMeta } from "@/lib/meta";
import "@/components/comics/comics.css";

export const metadata = pageMeta({
  title: "Комиксы",
  description: "Комиксы о люприках — читать бесплатно прямо на сайте, с телефона или компьютера.",
  path: "/comics",
});

export default function ComicsPage() {
  const series = getSeries();
  const support = getSupport();
  return (
    <div className="site">
      <SiteHeader active="comics" />
      <main className="site-main">
        <div className="page-title">
          <h1>Комиксы</h1>
          <p>Комиксы о люприках — бесплатно и с любого устройства. Листайте по страницам или читайте лентой; место, где вы остановились, запомнится.</p>
        </div>

        {series.length === 0 ? (
          <div className="empty">
            <ComicIcon />
            <p>Комиксов пока нет. Добавьте первый в редакторе — и он появится здесь.</p>
          </div>
        ) : (
          <div className="comic-series">
            {series.map((s, si) => (
              <section key={s.name} className="comic-group" style={{ ["--i" as string]: si }}>
                {s.parts.length > 1 && (
                  <h2>
                    {s.name} <small>{s.parts.length} части</small>
                  </h2>
                )}
                <ul className="comics">
                  {s.parts.map((c, i) => (
                    <li key={c.slug} style={{ ["--i" as string]: i }}>
                      <Link href={`/comics/${c.slug}`} className="comic">
                        <span className="comic-cover">
                          {c.pages[0] && (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={pageUrl(c.pages[0])} alt="" width={c.pages[0].w} height={c.pages[0].h} loading={si + i < 2 ? "eager" : "lazy"} />
                          )}
                        </span>
                        <span className="comic-body">
                          {c.series && c.series !== c.title && <span className="comic-series-name">{c.title}</span>}
                          <b>{c.series || c.title}</b>
                          {c.lead && <span className="story-lead">{c.lead}</span>}
                          <span className="story-meta">
                            {pagesLabel(c.pages.length)}
                            {c.authors && ` · ${c.authors}`}
                          </span>
                          <span className="story-cta">
                            <ComicProgress slug={c.slug} pages={c.pages.length} />
                          </span>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        )}

        {hasSupport(support) && (
          <div className="comic-support">
            <Support info={support} />
          </div>
        )}
      </main>
    </div>
  );
}
