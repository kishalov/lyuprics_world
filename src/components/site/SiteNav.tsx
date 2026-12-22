import Link from "next/link";
import { BookIcon, ComicIcon, GameIcon, Logo, MapIcon, StoryIcon } from "./Icons";

export type SiteSection = "map" | "encyclopedia" | "stories" | "comics" | "games";

/** Название сайта со ссылкой на главную */
export function Brand() {
  return (
    <Link href="/" className="brand" aria-label="Люприки — на главную">
      <Logo />
      Люприки
    </Link>
  );
}

/**
 * Переключатель основных разделов сайта.
 * onMap — если карта уже открыта, вместо перехода плавно отдаляем её к миру.
 */
export function SiteNav({ active, onMap }: { active?: SiteSection; onMap?: () => void }) {
  return (
    <nav className="site-nav" aria-label="Разделы сайта">
      <Link
        href="/map"
        className={active === "map" ? "on" : undefined}
        aria-current={active === "map" ? "page" : undefined}
        onClick={
          onMap
            ? (e) => {
                e.preventDefault();
                onMap();
              }
            : undefined
        }
      >
        <MapIcon />
        <span>Карта</span>
      </Link>
      <Link
        href="/encyclopedia"
        className={active === "encyclopedia" ? "on" : undefined}
        aria-current={active === "encyclopedia" ? "page" : undefined}
      >
        <BookIcon />
        <span>Энциклопедия</span>
      </Link>
      <Link
        href="/stories"
        className={active === "stories" ? "on" : undefined}
        aria-current={active === "stories" ? "page" : undefined}
      >
        <StoryIcon />
        <span>Рассказы</span>
      </Link>
      <Link
        href="/comics"
        className={active === "comics" ? "on" : undefined}
        aria-current={active === "comics" ? "page" : undefined}
      >
        <ComicIcon />
        <span>Комиксы</span>
      </Link>
      <Link
        href="/games"
        className={active === "games" ? "on" : undefined}
        aria-current={active === "games" ? "page" : undefined}
      >
        <GameIcon />
        <span>Игры</span>
      </Link>
    </nav>
  );
}

/** Шапка обычных страниц (главная, энциклопедия, рассказы) */
export function SiteHeader({ active }: { active?: SiteSection }) {
  return (
    <header className="site-head">
      <Brand />
      <SiteNav active={active} />
    </header>
  );
}
