import Link from "next/link";
import { parseBlocks, parseInline, splitRef, type RefKey, type Refs } from "@/data/encyclopedia-schema";

/**
 * Описание карточки: абзацы, ссылки (на карточки, разделы, места карты, страницы)
 * и примечания в жёлтой рамке.
 * onLink — перехватить нажатие на ссылку (например, открыть карточку на этой же странице).
 */
export default function RichText({
  text,
  refs,
  onLink,
}: {
  text: string;
  refs: Refs;
  onLink?: (ref: RefKey, ev: React.MouseEvent<HTMLAnchorElement>) => void;
}) {
  const inline = (s: string) =>
    parseInline(s).map((x, i) => {
      if (x.t === "text") return x.s;
      const target = refs[x.ref];
      const label = x.label || target?.name || splitRef(x.ref).id;
      if (!target) return <span key={i}>{label}</span>; // цели уже нет — просто текст
      return (
        <Link
          key={i}
          className={"xref xref-" + target.kind}
          href={target.url}
          title={target.hint ? `${target.name} · ${target.hint}` : target.name}
          onClick={onLink ? (ev) => onLink(x.ref, ev) : undefined}
        >
          {label}
        </Link>
      );
    });

  return (
    <>
      {parseBlocks(text).map((b, i) =>
        b.t === "quote" ? (
          <Quote key={i} text={inline(b.text)} author={b.author ? inline(b.author) : null} image={b.author ? speakerImage(b.author, refs) : undefined} />
        ) : b.t === "note" ? (
          <aside key={i} className="note">
            {b.title && <b>{b.title}</b>}
            {inline(b.text)}
          </aside>
        ) : (
          <p key={i}>{inline(b.text)}</p>
        ),
      )}
    </>
  );
}

/** Картинка того, кто говорит: первая ссылка на карточку в подписи цитаты */
function speakerImage(author: string, refs: Refs): string | undefined {
  for (const x of parseInline(author)) if (x.t === "link" && x.ref.startsWith("card:") && refs[x.ref]?.image) return refs[x.ref].image;
  return undefined;
}

/** Цитата — как реплика в комиксе: облачко с хвостиком к тому, кто говорит */
function Quote({ text, author, image }: { text: React.ReactNode; author: React.ReactNode | null; image?: string }) {
  return (
    <figure className={"quote" + (author ? " has-author" : "")}>
      <blockquote className="bubble">{text}</blockquote>
      {author && (
        <figcaption>
          {image && (
            // eslint-disable-next-line @next/next/no-img-element
            <img className="quote-ava" src={image} alt="" loading="lazy" />
          )}
          <span>{author}</span>
        </figcaption>
      )}
    </figure>
  );
}
