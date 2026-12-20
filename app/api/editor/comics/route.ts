import { isAuthorized, sameOriginJson } from "@/lib/editor/auth";
import { commit, listTexts, readText, versionOf, type Change } from "@/lib/editor/repo";
import { Conflict } from "@/lib/editor/storage";
import { PAGE_NAME_RE, comicProblems, fullTitle, normalizeComic, normalizeSupport, pageFiles, serializeComic, type ComicDoc } from "@/lib/comic-format";

export const dynamic = "force-dynamic";

const DIR = "content/comics";
const PAGES = "public/comic-pages";
const SUPPORT = "content/support.json";
const fail = (error: string, status = 400) => Response.json({ error }, { status });

async function all() {
  return (await listTexts(DIR, ".json")).map((f) => ({ doc: normalizeComic(JSON.parse(f.text), f.name.slice(0, -5)), version: f.version }));
}

/** Все комиксы с версиями файлов и реквизиты для доната */
export async function GET() {
  if (!(await isAuthorized())) return fail("Нужно войти", 401);
  try {
    const comics = (await all()).sort((a, b) => (a.doc.order || 999) - (b.doc.order || 999) || a.doc.title.localeCompare(b.doc.title, "ru"));
    const sup = await readText(SUPPORT);
    return Response.json({ comics, support: { info: normalizeSupport(sup ? JSON.parse(sup.text) : {}), version: sup?.version || "" } });
  } catch (e) {
    console.error(e);
    return fail("Не удалось прочитать комиксы: " + (e as Error).message, 500);
  }
}

/**
 * Сохранить один комикс: { doc, oldSlug, version, uploads: [{ name, token }] }
 * uploads — страницы, загруженные через /api/editor/comics/upload перед сохранением.
 */
export async function PUT(req: Request) {
  if (!sameOriginJson(req)) return fail("Неверный запрос");
  if (!(await isAuthorized())) return fail("Нужно войти", 401);
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body.oldSlug !== "string" || typeof body.version !== "string") return fail("Неверный запрос");
  const doc: ComicDoc = normalizeComic(body.doc);
  const problems = comicProblems(doc, [doc]);
  if (problems.length) return fail(problems.join("\n"));

  const uploads = (Array.isArray(body.uploads) ? body.uploads : []).flatMap((u) => {
    const { name, token } = (u || {}) as { name?: unknown; token?: unknown };
    return typeof name === "string" && typeof token === "string" && PAGE_NAME_RE.test(name) && /^(local|[0-9a-f]{40})$/.test(token) ? [{ name, token }] : [];
  });

  try {
    const list = await all();
    const old = list.find((c) => c.doc.slug === body.oldSlug);
    if ((old?.version || "") !== (body.oldSlug ? body.version : "")) throw new Conflict();
    if (doc.slug !== body.oldSlug && list.some((c) => c.doc.slug === doc.slug)) return fail(`Адрес «${doc.slug}» уже занят другим комиксом.`);

    const text = serializeComic(doc);
    const changes: Change[] = [{ path: `${DIR}/${doc.slug}.json`, text }];
    if (body.oldSlug && body.oldSlug !== doc.slug) changes.push({ path: `${DIR}/${body.oldSlug}.json`, remove: true });
    // новые страницы — только те, что есть в комиксе
    const wanted = new Set(doc.pages.flatMap(pageFiles));
    for (const u of uploads) if (wanted.has(u.name) && u.token !== "local") changes.push({ path: `${PAGES}/${u.name}`, blob: u.token });
    // убранные страницы — удаляем файлы
    const used = new Set([...wanted, ...list.filter((c) => c.doc.slug !== body.oldSlug).flatMap((c) => c.doc.pages.flatMap(pageFiles))]);
    for (const f of old?.doc.pages.flatMap(pageFiles) || []) if (!used.has(f)) changes.push({ path: `${PAGES}/${f}`, remove: true });

    await commit(changes, `Комиксы: ${old ? "✎" : "+"} ${fullTitle(doc)}`);
    return Response.json({ version: versionOf(text) });
  } catch (e) {
    return failure(e);
  }
}

/** Удалить комикс вместе со страницами: { slug, version } */
export async function DELETE(req: Request) {
  if (!sameOriginJson(req)) return fail("Неверный запрос");
  if (!(await isAuthorized())) return fail("Нужно войти", 401);
  const body = (await req.json().catch(() => null)) as { slug?: unknown; version?: unknown } | null;
  if (!body || typeof body.slug !== "string" || !body.slug || typeof body.version !== "string") return fail("Неверный запрос");
  try {
    const list = await all();
    const old = list.find((c) => c.doc.slug === body.slug);
    if (!old || old.version !== body.version) throw new Conflict();
    const used = new Set(list.filter((c) => c.doc.slug !== body.slug).flatMap((c) => c.doc.pages.flatMap(pageFiles)));
    const changes: Change[] = [{ path: `${DIR}/${old.doc.slug}.json`, remove: true }];
    for (const f of old.doc.pages.flatMap(pageFiles)) if (!used.has(f)) changes.push({ path: `${PAGES}/${f}`, remove: true });
    await commit(changes, `Комиксы: − ${fullTitle(old.doc)}`);
    return Response.json({ version: "" });
  } catch (e) {
    return failure(e);
  }
}

function failure(e: unknown) {
  if (e instanceof Conflict) return fail("Комикс успел измениться в другом месте. Обновите страницу редактора — несохранённые правки придётся повторить.", 409);
  console.error(e);
  return fail("Не удалось сохранить: " + (e as Error).message, 500);
}
