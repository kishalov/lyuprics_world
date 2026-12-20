import { notFound } from "next/navigation";
import type { Metadata, Viewport } from "next";
import ComicReader, { type ComicChip, type ReaderComic } from "@/components/comics/ComicReader";
import { getComic, getComics, getSupport, neighbours } from "@/lib/comics";
import { fullTitle, pageUrl } from "@/lib/comic-format";
import { entryUrl, getEntry } from "@/data/encyclopedia";
import { getNode, urlFor } from "@/lib/world";
import { pageMeta } from "@/lib/meta";

type Props = { params: Promise<{ slug: string }> };

export function generateStaticParams() {
  return getComics().map((c) => ({ slug: c.slug }));
}
export const dynamicParams = false;

// увеличивать щипком можно — в «Ленте» это делает сам браузер
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#ece6d8",
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const c = getComic((await params).slug);
  if (!c) return {};
  const meta = pageMeta({ title: fullTitle(c), description: c.lead || `Комикс о люприках: ${fullTitle(c)}.`, path: `/comics/${c.slug}` });
  if (c.pages[0]) {
    // превью ссылки — обложка комикса
    const img = { url: pageUrl(c.pages[0]), width: c.pages[0].w, height: c.pages[0].h, alt: fullTitle(c) };
    meta.openGraph = { ...meta.openGraph, images: [img] };
    meta.twitter = { ...meta.twitter, images: [img.url] };
  }
  return meta;
}

export default async function ComicPage({ params }: Props) {
  const c = getComic((await params).slug);
  if (!c) notFound();
  const { prev, next } = neighbours(c);

  const characters: ComicChip[] = c.characters.flatMap((id) => {
    const e = getEntry(id);
    return e ? [{ name: e.name, url: entryUrl(e), image: e.image }] : [];
  });
  const places: ComicChip[] = c.places.flatMap((id) => {
    const n = getNode(id);
    return n ? [{ name: n.name, url: urlFor(id) }] : [];
  });

  const comic: ReaderComic = {
    slug: c.slug,
    title: c.title,
    series: c.series,
    lead: c.lead,
    authors: c.authors,
    pages: c.pages,
    askAfter: c.askAfter,
    characters,
    places,
    prev: prev && { slug: prev.slug, title: prev.title },
    next: next && { slug: next.slug, title: next.title },
  };
  return <ComicReader comic={comic} support={getSupport()} />;
}
