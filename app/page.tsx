import Link from "next/link";
import { SECTIONS, secStyle } from "@/data/encyclopedia";
import { SiteHeader } from "@/components/site/SiteNav";
import { BookIcon, ComicIcon, MapIcon, SectionIcon, StoryIcon } from "@/components/site/Icons";
import { getStories } from "@/lib/stories";
import { getComics } from "@/lib/comics";
import { fullTitle, pageUrl } from "@/lib/comic-format";
import { pageMeta } from "@/lib/meta";

export const metadata = pageMeta({ path: "/" });

export default function Home() {
  const stories = getStories();
  const comics = getComics().filter((c) => c.pages.length);
  return (
    <div className="site">
      <SiteHeader />
      <main className="site-main home">
        <div className="hero">
          <h1>Люприки</h1>
          <p>Путеводитель по миру люприков: где что находится и кто есть кто.</p>
        </div>

        <div className="doors">
          <Link href="/map" className="door door-map">
            <span className="door-pic">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/map-cover.webp" alt="" />
            </span>
            <span className="door-text">
              <span className="door-title">
                <MapIcon />
                Карта мира
              </span>
              <span>Приближайте места, заглядывайте в дома и говорите с жителями.</span>
            </span>
          </Link>

          <div className="door door-wiki">
            <Link href="/encyclopedia" className="door-cover">
              <span className="door-title">
                <BookIcon />
                Энциклопедия
              </span>
              <span>Персонажи, локации, флора, фауна и вещички.</span>
            </Link>
            <ul className="door-sections">
              {SECTIONS.map((s) => (
                <li key={s.id}>
                  <Link href={`/encyclopedia/${s.id}`} style={secStyle(s)}>
                    <SectionIcon icon={s.icon} />
                    {s.name}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {comics.length > 0 && (
            <Link href="/comics" className="door door-stories door-comics">
              <span className="door-pic">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={pageUrl(comics[0].pages[0])} alt="" />
              </span>
              <span className="door-text">
                <span className="door-title">
                  <ComicIcon />
                  Комиксы
                </span>
                <span>
                  Приключения люприков в картинках — бесплатно, прямо на сайте. Первый комикс — «{fullTitle(comics[0])}».
                </span>
              </span>
            </Link>
          )}

          {stories.length > 0 && (
            <Link href="/stories" className="door door-stories">
              {stories[0].cover && (
                <span className="door-pic">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={stories[0].cover} alt="" />
                </span>
              )}
              <span className="door-text">
                <span className="door-title">
                  <StoryIcon />
                  Рассказы
                </span>
                <span>
                  Истории из мира люприков — читайте прямо на сайте. Первый рассказ: «{stories[0].title}».
                </span>
              </span>
            </Link>
          )}
        </div>
      </main>
    </div>
  );
}
