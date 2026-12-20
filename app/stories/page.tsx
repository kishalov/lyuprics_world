import Link from "next/link";
import { SiteHeader } from "@/components/site/SiteNav";
import { StoryIcon } from "@/components/site/Icons";
import { chaptersLabel, getStories, minutesLabel, readingMinutes } from "@/lib/stories";
import { pageMeta } from "@/lib/meta";
import ReadProgress from "@/components/reader/ReadProgress";

export const metadata = pageMeta({
  title: "Рассказы",
  description: "Рассказы о мире люприков — читать прямо на сайте, с телефона или компьютера.",
  path: "/stories",
});

export default function StoriesPage() {
  const stories = getStories();
  return (
    <div className="site">
      <SiteHeader active="stories" />
      <main className="site-main">
        <div className="page-title">
          <h1>Рассказы</h1>
          <p>Истории из мира люприков. Читать можно с любого устройства — место, где вы остановились, запомнится.</p>
        </div>

        {stories.length === 0 ? (
          <div className="empty">
            <StoryIcon />
            <p>Рассказов пока нет. Положите файл в content/stories — и он появится здесь.</p>
          </div>
        ) : (
          <ul className="stories">
            {stories.map((s, i) => (
              <li key={s.slug} style={{ ["--i" as string]: i }}>
                <Link href={`/stories/${s.slug}`} className="story">
                  <span className="story-cover">
                    {s.cover ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={s.cover} alt="" />
                    ) : (
                      <span className="story-stub">
                        <StoryIcon />
                      </span>
                    )}
                  </span>
                  <span className="story-body">
                    <b>{s.title}</b>
                    {s.lead && <span className="story-lead">{s.lead}</span>}
                    <span className="story-meta">
                      {chaptersLabel(s.chapters.length)} · {minutesLabel(readingMinutes(s.words))}
                    </span>
                    <span className="story-cta">
                      <ReadProgress slug={s.slug} />
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </main>
    </div>
  );
}
