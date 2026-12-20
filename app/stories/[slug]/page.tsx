import { notFound } from "next/navigation";
import type { Metadata, Viewport } from "next";
import Reader, { type ReaderChip, type ReaderLinks, type ReaderStory } from "@/components/reader/Reader";
import { parseInline } from "@/data/encyclopedia-schema";
import { siteRefs } from "@/lib/where";
import { chaptersLabel, getStories, getStory, minutesLabel, readingMinutes } from "@/lib/stories";
import { entryUrl, getEntry } from "@/data/encyclopedia";
import { getNode, urlFor } from "@/lib/world";
import { pageMeta } from "@/lib/meta";

type Props = { params: Promise<{ slug: string }> };

export function generateStaticParams() {
  return getStories().map((s) => ({ slug: s.slug }));
}
export const dynamicParams = false;

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  viewportFit: "cover",
  themeColor: "#fffdf8",
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const s = getStory((await params).slug);
  if (!s) return {};
  return pageMeta({ title: s.title, description: s.lead || `Рассказ из мира люприков: ${s.title}.`, path: `/stories/${s.slug}` });
}

export default async function StoryPage({ params }: Props) {
  const s = getStory((await params).slug);
  if (!s) notFound();

  // герои — карточки энциклопедии, места — точки карты
  const characters: ReaderChip[] = s.characters.flatMap((id) => {
    const e = getEntry(id);
    return e ? [{ name: e.name, url: entryUrl(e), image: e.image }] : [];
  });
  const places: ReaderChip[] = s.places.flatMap((id) => {
    const n = getNode(id);
    return n ? [{ name: n.name, url: urlFor(id) }] : [];
  });

  // ссылки внутри текста — отдаём читалке только те, что в нём встречаются
  const refs = siteRefs();
  const links: ReaderLinks = {};
  for (const c of s.chapters)
    for (const p of c.paras)
      for (const x of parseInline(p))
        if (x.t === "link" && refs[x.ref]) {
          const r = refs[x.ref];
          links[x.ref] = { name: r.name, url: r.url, kind: r.kind, hint: r.hint };
        }

  const story: ReaderStory = {
    slug: s.slug,
    title: s.title,
    lead: s.lead,
    cover: s.cover,
    chapters: s.chapters,
    words: s.words,
    meta: `${chaptersLabel(s.chapters.length)} · ${minutesLabel(readingMinutes(s.words))}`,
    characters,
    places,
    links,
  };
  return <Reader story={story} />;
}
