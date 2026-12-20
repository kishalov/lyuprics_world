/* =====================================================================
   РЕДАКТОР РАССКАЗОВ: чтение и запись content/stories/<адрес>.md
     local  — файлы проекта (npm run dev)
     github — те же файлы в репозитории; одно сохранение = один коммит
   version — отпечаток файла рассказа (sha1 локально, sha блоба на GitHub).
   Сохранение проходит, только если с момента загрузки файл никто не менял.
   Обложки, загруженные в редакторе, лежат в public/story-covers/.
   ===================================================================== */

import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { parseStory, serializeStory, type StoryDoc } from "@/lib/story-format";
import { editorMode } from "./auth";
import { Conflict, gh, type NewImage } from "./storage";

const DIR = "content/stories";
const IMG_DIR = "public/story-covers";

export interface StoryFile {
  doc: StoryDoc;
  version: string;
}

const sha1 = (s: string) => createHash("sha1").update(s).digest("hex");
/** sha блоба git — то же, что GitHub отдаёт как sha файла */
const gitSha = (s: string) => {
  const b = Buffer.from(s, "utf8");
  return createHash("sha1").update(`blob ${b.length}\0`).update(b).digest("hex");
};
const ownCover = (cover?: string) => (cover?.startsWith("/story-covers/") ? cover.slice("/story-covers/".length) : "");

/* ---------- local ---------- */

const abs = (...p: string[]) => path.join(process.cwd(), ...p);

async function listLocal(): Promise<StoryFile[]> {
  const names = await fs.readdir(abs(DIR)).catch(() => [] as string[]);
  const out: StoryFile[] = [];
  for (const n of names.filter((n) => n.endsWith(".md"))) {
    const text = await fs.readFile(abs(DIR, n), "utf8");
    out.push({ doc: parseStory(n.slice(0, -3), text), version: sha1(text) });
  }
  return out;
}

async function versionLocal(slug: string): Promise<string> {
  const text = await fs.readFile(abs(DIR, `${slug}.md`), "utf8").catch(() => null);
  return text === null ? "" : sha1(text);
}

/* ---------- github ---------- */

type Item = { name: string; path: string; sha: string; type: string };

async function listGithub(): Promise<StoryFile[]> {
  const { branch, call } = gh();
  const ref = encodeURIComponent(branch);
  const items = await call<Item[]>("GET", `/contents/${DIR}?ref=${ref}`).catch(() => [] as Item[]);
  const out: StoryFile[] = [];
  for (const it of items.filter((i) => i.type === "file" && i.name.endsWith(".md"))) {
    const blob = await call<{ content: string }>("GET", `/git/blobs/${it.sha}`);
    const text = Buffer.from(blob.content, "base64").toString("utf8");
    out.push({ doc: parseStory(it.name.slice(0, -3), text), version: it.sha });
  }
  return out;
}

/* ---------- общее ---------- */

export function listStories(): Promise<StoryFile[]> {
  return editorMode() === "github" ? listGithub() : listLocal();
}

export interface StoryChange {
  /** новый вид рассказа; null — удалить */
  doc: StoryDoc | null;
  /** адрес, под которым рассказ лежал раньше ("" — новый рассказ) */
  oldSlug: string;
  /** версия старого файла, полученная при загрузке */
  version: string;
  cover?: NewImage;
}

/** Сохраняет один рассказ (или удаляет). Возвращает новую версию файла. */
export async function saveStory(ch: StoryChange): Promise<string> {
  const all = await listStories();
  const old = all.find((s) => s.doc.slug === ch.oldSlug);
  if ((old?.version || "") !== (ch.oldSlug ? ch.version : "")) throw new Conflict();
  if (ch.doc && ch.doc.slug !== ch.oldSlug && all.some((s) => s.doc.slug === ch.doc!.slug)) {
    throw new Error(`Адрес «${ch.doc.slug}» уже занят другим рассказом.`);
  }

  // обложку из public/story-covers/, которой больше никто не пользуется, удаляем
  const gone = ownCover(old?.doc.cover);
  const stillUsed = gone && (ownCover(ch.doc?.cover) === gone || all.some((s) => s.doc.slug !== ch.oldSlug && ownCover(s.doc.cover) === gone));
  const dropCover = gone && !stillUsed ? gone : "";

  const text = ch.doc ? serializeStory(ch.doc) : "";
  const newPath = ch.doc ? `${DIR}/${ch.doc.slug}.md` : "";
  const oldPath = ch.oldSlug ? `${DIR}/${ch.oldSlug}.md` : "";

  if (editorMode() !== "github") {
    if (ch.cover) {
      await fs.mkdir(abs(IMG_DIR), { recursive: true });
      await fs.writeFile(abs(IMG_DIR, ch.cover.name), ch.cover.bytes);
    }
    if (ch.doc) {
      await fs.mkdir(abs(DIR), { recursive: true });
      await fs.writeFile(abs(newPath), text, "utf8");
    }
    if (oldPath && oldPath !== newPath) await fs.rm(abs(oldPath), { force: true });
    if (dropCover) await fs.rm(abs(IMG_DIR, dropCover), { force: true });
    return ch.doc ? versionLocal(ch.doc.slug) : "";
  }

  const { branch, call } = gh();
  const ref = await call<{ object: { sha: string } }>("GET", `/git/ref/heads/${encodeURIComponent(branch)}`);
  const head = await call<{ tree: { sha: string } }>("GET", `/git/commits/${ref.object.sha}`);
  type TreeItem = { path: string; mode: "100644"; type: "blob"; sha: string | null };
  const tree: TreeItem[] = [];
  if (ch.cover) {
    const blob = await call<{ sha: string }>("POST", "/git/blobs", { content: ch.cover.bytes.toString("base64"), encoding: "base64" });
    tree.push({ path: `${IMG_DIR}/${ch.cover.name}`, mode: "100644", type: "blob", sha: blob.sha });
  }
  if (ch.doc) {
    const blob = await call<{ sha: string }>("POST", "/git/blobs", { content: text, encoding: "utf-8" });
    tree.push({ path: newPath, mode: "100644", type: "blob", sha: blob.sha });
  }
  if (oldPath && oldPath !== newPath && old) tree.push({ path: oldPath, mode: "100644", type: "blob", sha: null });
  if (dropCover) {
    const exists = await call("GET", `/contents/${IMG_DIR}/${dropCover}?ref=${encodeURIComponent(branch)}`).then(
      () => true,
      () => false,
    );
    if (exists) tree.push({ path: `${IMG_DIR}/${dropCover}`, mode: "100644", type: "blob", sha: null });
  }

  const title = ch.doc?.title || old?.doc.title || ch.oldSlug;
  const sign = !ch.doc ? "−" : old ? "✎" : "+";
  const message = `Рассказы: ${sign} ${title}\n\nИз редактора на сайте.`;
  const newTree = await call<{ sha: string }>("POST", "/git/trees", { base_tree: head.tree.sha, tree });
  const commit = await call<{ sha: string }>("POST", "/git/commits", { message, tree: newTree.sha, parents: [ref.object.sha] });
  await call("PATCH", `/git/refs/heads/${encodeURIComponent(branch)}`, { sha: commit.sha, force: false });
  return ch.doc ? gitSha(text) : "";
}
