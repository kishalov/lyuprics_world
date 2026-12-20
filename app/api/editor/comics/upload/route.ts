import { isAuthorized, sameOriginJson } from "@/lib/editor/auth";
import { isImage } from "@/lib/editor/images";
import { putFile } from "@/lib/editor/repo";
import { PAGE_NAME_RE } from "@/lib/comic-format";

export const dynamic = "force-dynamic";

const MAX = 3.5 * 1024 * 1024;
const fail = (error: string, status = 400) => Response.json({ error }, { status });

/**
 * Одна картинка страницы: { name, base64 } → { token }.
 * Страницы загружаются по одной (у Vercel ограничение на размер запроса),
 * а в комикс попадают при сохранении — одним коммитом.
 */
export async function POST(req: Request) {
  if (!sameOriginJson(req)) return fail("Неверный запрос");
  if (!(await isAuthorized())) return fail("Нужно войти", 401);
  const body = (await req.json().catch(() => null)) as { name?: unknown; base64?: unknown } | null;
  if (!body || typeof body.name !== "string" || typeof body.base64 !== "string" || !PAGE_NAME_RE.test(body.name)) return fail("Неверное имя страницы");
  const bytes = Buffer.from(body.base64, "base64");
  if (bytes.length > MAX) return fail("Страница больше 3,5 МБ — уменьшите картинку");
  if (!isImage(bytes)) return fail("Это не картинка");
  try {
    return Response.json({ token: await putFile(`public/comic-pages/${body.name}`, bytes) });
  } catch (e) {
    console.error(e);
    return fail("Не удалось загрузить страницу: " + (e as Error).message, 500);
  }
}
