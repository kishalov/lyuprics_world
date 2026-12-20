/** Новые картинки из редактора: проверки размера и формата */

export const MAX_IMAGE = 3 * 1024 * 1024;
export const IMAGE_NAME_RE = /^[a-z0-9][a-z0-9-]*\.(webp|jpg|jpeg|png)$/;

/** Это действительно картинка? Проверяем первые байты файла */
export function isImage(b: Buffer): boolean {
  const webp = b.subarray(0, 4).toString("ascii") === "RIFF" && b.subarray(8, 12).toString("ascii") === "WEBP";
  const png = b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  const jpg = b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
  return webp || png || jpg;
}
