/* =====================================================================
   РЕДАКТОР: чтение и запись файлов проекта.
     local  — прямо в папку проекта (npm run dev)
     github — в репозиторий; одно сохранение = один коммит
   version — отпечаток файла (sha1 локально, sha блоба на GitHub): сохранение
   проходит, только если файл с момента загрузки никто не менял.
   ===================================================================== */

import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { editorMode } from "./auth";
import { gh } from "./storage";

export type FileText = { name: string; text: string; version: string };
export type Change = { path: string; text: string } | { path: string; bytes: Buffer } | { path: string; blob: string } | { path: string; remove: true };

const isGithub = () => editorMode() === "github";
const abs = (p: string) => path.join(process.cwd(), p);
const sha1 = (s: string) => createHash("sha1").update(s).digest("hex");
/** sha блоба git — то, что GitHub отдаёт как sha файла */
export const gitSha = (s: string | Buffer) => {
  const b = typeof s === "string" ? Buffer.from(s, "utf8") : s;
  return createHash("sha1").update(`blob ${b.length}\0`).update(b).digest("hex");
};
/** Версия файла после записи такого текста */
export const versionOf = (text: string) => (isGithub() ? gitSha(text) : sha1(text));

type Item = { name: string; path: string; sha: string; type: string };

/** Текстовые файлы папки с нужным окончанием */
export async function listTexts(dir: string, ext: string): Promise<FileText[]> {
  if (!isGithub()) {
    const names = await fs.readdir(abs(dir)).catch(() => [] as string[]);
    const out: FileText[] = [];
    for (const n of names.filter((n) => n.endsWith(ext))) {
      const text = await fs.readFile(abs(`${dir}/${n}`), "utf8");
      out.push({ name: n, text, version: sha1(text) });
    }
    return out;
  }
  const { branch, call } = gh();
  const items = await call<Item[]>("GET", `/contents/${dir}?ref=${encodeURIComponent(branch)}`).catch(() => [] as Item[]);
  const out: FileText[] = [];
  for (const it of items.filter((i) => i.type === "file" && i.name.endsWith(ext))) {
    const blob = await call<{ content: string }>("GET", `/git/blobs/${it.sha}`);
    out.push({ name: it.name, text: Buffer.from(blob.content, "base64").toString("utf8"), version: it.sha });
  }
  return out;
}

/** Один текстовый файл; null — его нет */
export async function readText(p: string): Promise<{ text: string; version: string } | null> {
  if (!isGithub()) {
    const text = await fs.readFile(abs(p), "utf8").catch(() => null);
    return text === null ? null : { text, version: sha1(text) };
  }
  const { branch, call } = gh();
  const f = await call<{ content: string; sha: string }>("GET", `/contents/${p}?ref=${encodeURIComponent(branch)}`).catch(() => null);
  return f ? { text: Buffer.from(f.content, "base64").toString("utf8"), version: f.sha } : null;
}

/**
 * Новая картинка. На GitHub — сразу блоб (ссылка на него уйдёт в коммит при сохранении),
 * локально — сразу файл в папке. Возвращает то, что передать в commit как blob.
 */
export async function putFile(p: string, bytes: Buffer): Promise<string> {
  if (!isGithub()) {
    await fs.mkdir(path.dirname(abs(p)), { recursive: true });
    await fs.writeFile(abs(p), bytes);
    return "local";
  }
  const { call } = gh();
  const blob = await call<{ sha: string }>("POST", "/git/blobs", { content: bytes.toString("base64"), encoding: "base64" });
  return blob.sha;
}

/** Записать и удалить файлы. На GitHub — одним коммитом */
export async function commit(changes: Change[], message: string): Promise<void> {
  if (!changes.length) return;
  if (!isGithub()) {
    for (const c of changes) {
      if ("remove" in c) await fs.rm(abs(c.path), { force: true });
      else if ("text" in c || "bytes" in c) {
        await fs.mkdir(path.dirname(abs(c.path)), { recursive: true });
        await fs.writeFile(abs(c.path), "text" in c ? c.text : c.bytes);
      }
      // blob: файл уже записан в putFile
    }
    return;
  }
  const { branch, call } = gh();
  const ref = await call<{ object: { sha: string } }>("GET", `/git/ref/heads/${encodeURIComponent(branch)}`);
  const head = await call<{ tree: { sha: string } }>("GET", `/git/commits/${ref.object.sha}`);

  // удалять можно только то, что действительно лежит в репозитории
  const removing = changes.filter((c): c is { path: string; remove: true } => "remove" in c);
  const existing = new Set<string>();
  for (const dir of new Set(removing.map((c) => path.posix.dirname(c.path)))) {
    const list = await call<Item[]>("GET", `/contents/${dir}?ref=${encodeURIComponent(branch)}`).catch(() => [] as Item[]);
    for (const it of list) existing.add(it.path);
  }

  type TreeItem = { path: string; mode: "100644"; type: "blob"; sha: string | null };
  const tree: TreeItem[] = [];
  for (const c of changes) {
    if ("remove" in c) {
      if (existing.has(c.path)) tree.push({ path: c.path, mode: "100644", type: "blob", sha: null });
      continue;
    }
    let sha: string;
    if ("blob" in c) sha = c.blob;
    else if ("text" in c) sha = (await call<{ sha: string }>("POST", "/git/blobs", { content: c.text, encoding: "utf-8" })).sha;
    else sha = (await call<{ sha: string }>("POST", "/git/blobs", { content: c.bytes.toString("base64"), encoding: "base64" })).sha;
    tree.push({ path: c.path, mode: "100644", type: "blob", sha });
  }
  if (!tree.length) return;
  const newTree = await call<{ sha: string }>("POST", "/git/trees", { base_tree: head.tree.sha, tree });
  const c = await call<{ sha: string }>("POST", "/git/commits", { message: message + "\n\nИз редактора на сайте.", tree: newTree.sha, parents: [ref.object.sha] });
  // force: false — если ветка успела уйти вперёд, GitHub откажет, и ничего не потеряется
  await call("PATCH", `/git/refs/heads/${encodeURIComponent(branch)}`, { sha: c.sha, force: false });
}
