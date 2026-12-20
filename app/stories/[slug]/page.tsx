import { notFound } from "next/navigation";
import type { Metadata, Viewport } from "next";
import Reader, { type ReaderChip, type ReaderStory } from "@/components/reader/Reader";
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
  };
  return <Reader story={story} />;
}
