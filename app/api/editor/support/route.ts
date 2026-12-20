import { isAuthorized, sameOriginJson } from "@/lib/editor/auth";
import { commit, readText, versionOf } from "@/lib/editor/repo";
import { normalizeSupport } from "@/lib/comic-format";

export const dynamic = "force-dynamic";

const FILE = "content/support.json";
const fail = (error: string, status = 400) => Response.json({ error }, { status });

/** Сохранить реквизиты для доната: { info, version } */
export async function PUT(req: Request) {
  if (!sameOriginJson(req)) return fail("Неверный запрос");
  if (!(await isAuthorized())) return fail("Нужно войти", 401);
  const body = (await req.json().catch(() => null)) as { info?: unknown; version?: unknown } | null;
  if (!body || typeof body.version !== "string") return fail("Неверный запрос");
  try {
    const cur = await readText(FILE);
    if ((cur?.version || "") !== body.version) return fail("Реквизиты успели измениться в другом месте. Обновите страницу редактора.", 409);
    const text = JSON.stringify(normalizeSupport(body.info), null, 2) + "\n";
    await commit([{ path: FILE, text }], "Комиксы: реквизиты для доната");
    return Response.json({ version: versionOf(text) });
  } catch (e) {
    console.error(e);
    return fail("Не удалось сохранить: " + (e as Error).message, 500);
  }
}
