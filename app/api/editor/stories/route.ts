import { editorMode, isAuthorized, sameOriginJson } from "@/lib/editor/auth";
import { IMAGE_NAME_RE, MAX_IMAGE, isImage } from "@/lib/editor/images";
import { Conflict, type NewImage } from "@/lib/editor/storage";
import { listStories, saveStory } from "@/lib/editor/stories-storage";
import { storyProblems, type StoryDoc } from "@/lib/story-format";

export const dynamic = "force-dynamic";

const fail = (error: string, status = 400) => Response.json({ error }, { status });
const str = (v: unknown, max = 400) => (typeof v === "string" ? v.slice(0, max) : "");
const strs = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && /^[a-z0-9-]+$/.test(x)).slice(0, 60) : []);

/** Приводит присланный рассказ к надёжному виду */
function normalize(raw: unknown): StoryDoc | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const chapters = (Array.isArray(r.chapters) ? r.chapters : []).slice(0, 300).map((c) => {
    const o = (c || {}) as Record<string, unknown>;
    return {
      title: str(o.title, 200),
      paras: (Array.isArray(o.paras) ? o.paras : []).filter((p): p is string => typeof p === "string").map((p) => p.slice(0, 20000)),
    };
  });
  const cover = str(r.cover, 200);
  return {
    slug: str(r.slug, 100),
    title: str(r.title, 200),
    lead: str(r.lead, 600),
    cover: cover || undefined,
    characters: strs(r.characters),
    places: strs(r.places),
    order: Math.max(0, Math.min(9999, Math.round(Number(r.order) || 0))),
    chapters,
  };
}

/** Все рассказы с версиями файлов */
export async function GET() {
  if (!(await isAuthorized())) return fail("Нужно войти", 401);
  try {
    const stories = (await listStories()).sort((a, b) => (a.doc.order || 999) - (b.doc.order || 999) || a.doc.title.localeCompare(b.doc.title, "ru"));
    return Response.json({ stories, mode: editorMode() });
  } catch (e) {
    console.error(e);
    return fail("Не удалось прочитать рассказы: " + (e as Error).message, 500);
  }
}

/** Сохранить: { doc, oldSlug, version, cover?: { name, base64 } } */
export async function PUT(req: Request) {
  if (!sameOriginJson(req)) return fail("Неверный запрос");
  if (!(await isAuthorized())) return fail("Нужно войти", 401);
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const doc = normalize(body?.doc);
  if (!body || !doc || typeof body.oldSlug !== "string" || typeof body.version !== "string") return fail("Неверный запрос");

  const problems = storyProblems(doc, [doc]);
  if (problems.length) return fail(problems.join("\n"));

  let cover: NewImage | undefined;
  if (body.cover) {
    const { name, base64 } = body.cover as { name?: unknown; base64?: unknown };
    if (typeof name !== "string" || typeof base64 !== "string" || !IMAGE_NAME_RE.test(name)) return fail("Неверное имя обложки");
    if (doc.cover === `/story-covers/${name}`) {
      const bytes = Buffer.from(base64, "base64");
      if (bytes.length > MAX_IMAGE) return fail("Обложка больше 3 МБ");
      if (!isImage(bytes)) return fail("Обложка — не картинка");
      cover = { name, bytes };
    }
  }
  return run(() => saveStory({ doc, oldSlug: body.oldSlug as string, version: body.version as string, cover }));
}

/** Удалить: { slug, version } */
export async function DELETE(req: Request) {
  if (!sameOriginJson(req)) return fail("Неверный запрос");
  if (!(await isAuthorized())) return fail("Нужно войти", 401);
  const body = (await req.json().catch(() => null)) as { slug?: unknown; version?: unknown } | null;
  if (!body || typeof body.slug !== "string" || !body.slug || typeof body.version !== "string") return fail("Неверный запрос");
  return run(() => saveStory({ doc: null, oldSlug: body.slug as string, version: body.version as string }));
}

async function run(fn: () => Promise<string>) {
  try {
    return Response.json({ version: await fn() });
  } catch (e) {
    if (e instanceof Conflict) return fail("Рассказ успел измениться в другом месте. Обновите страницу редактора — несохранённые правки придётся повторить.", 409);
    console.error(e);
    return fail("Не удалось сохранить: " + (e as Error).message, 500);
  }
}
