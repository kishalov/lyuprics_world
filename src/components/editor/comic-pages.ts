/* =====================================================================
   Страницы комикса в редакторе: картинки и PDF → готовые файлы для сайта.
   Обычная картинка — до 1400 px по ширине, крупная (@2x) — до 2400 px,
   если исходник достаточно большой. WebP, а если браузер не умеет — JPEG.
   Всё делается прямо в браузере, на сервер уходят уже уменьшенные файлы.
   ===================================================================== */

export const NORMAL_W = 1400;
export const HD_W = 2400;
/** крупную картинку делаем, только если исходник заметно больше обычной */
const HD_FROM = 1800;

export interface Processed {
  w: number;
  h: number;
  hd: boolean;
  ext: "webp" | "jpg";
  normal: Blob;
  big?: Blob;
  /** для показа в редакторе */
  preview: string;
}

let webpOk: boolean | null = null;
async function canWebp(): Promise<boolean> {
  if (webpOk !== null) return webpOk;
  const c = document.createElement("canvas");
  c.width = c.height = 2;
  const b = await new Promise<Blob | null>((r) => c.toBlob(r, "image/webp", 0.8));
  webpOk = !!b && b.type === "image/webp";
  return webpOk;
}

/** Уменьшить картинку до ширины w — ступенями по половине, так чище линии */
function resize(src: CanvasImageSource, sw: number, sh: number, w: number): HTMLCanvasElement {
  let cur: CanvasImageSource = src;
  let cw = sw, ch = sh;
  while (cw / 2 >= w * 1.05) {
    const c = document.createElement("canvas");
    c.width = Math.round(cw / 2);
    c.height = Math.round(ch / 2);
    const x = c.getContext("2d")!;
    x.imageSmoothingQuality = "high";
    x.drawImage(cur, 0, 0, c.width, c.height);
    cur = c;
    cw = c.width;
    ch = c.height;
  }
  const out = document.createElement("canvas");
  out.width = Math.round(w);
  out.height = Math.round((sh * w) / sw);
  const x = out.getContext("2d")!;
  x.imageSmoothingQuality = "high";
  x.fillStyle = "#fff"; // прозрачные места — белые, как бумага
  x.fillRect(0, 0, out.width, out.height);
  x.drawImage(cur, 0, 0, out.width, out.height);
  return out;
}

const encode = (c: HTMLCanvasElement, type: string, q: number) =>
  new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("Не получилось сохранить картинку"))), type, q));

export async function processSource(src: CanvasImageSource, sw: number, sh: number): Promise<Processed> {
  const webp = await canWebp();
  const type = webp ? "image/webp" : "image/jpeg";
  const nw = Math.min(NORMAL_W, sw);
  const normalC = resize(src, sw, sh, nw);
  const normal = await encode(normalC, type, webp ? 0.85 : 0.88);
  let big: Blob | undefined;
  if (sw >= HD_FROM) big = await encode(resize(src, sw, sh, Math.min(HD_W, sw)), type, webp ? 0.82 : 0.86);
  return { w: normalC.width, h: normalC.height, hd: !!big, ext: webp ? "webp" : "jpg", normal, big, preview: URL.createObjectURL(normal) };
}

/** Картинка или PDF → страницы. onStep — «обработано столько-то из стольких» */
export async function processFile(file: File, onStep?: (done: number, total: number) => void): Promise<Processed[]> {
  if (file.type === "application/pdf" || /\.pdf$/i.test(file.name)) return processPdf(file, onStep);
  if (!file.type.startsWith("image/")) throw new Error(`«${file.name}» — не картинка и не PDF`);
  const bmp = await createImageBitmap(file);
  try {
    const p = await processSource(bmp, bmp.width, bmp.height);
    onStep?.(1, 1);
    return [p];
  } finally {
    bmp.close();
  }
}

async function processPdf(file: File, onStep?: (done: number, total: number) => void): Promise<Processed[]> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  const doc = await task.promise;
  const out: Processed[] = [];
  try {
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i);
      const base = page.getViewport({ scale: 1 });
      // рисуем страницу так, чтобы хватило на крупную картинку
      const viewport = page.getViewport({ scale: HD_W / base.width });
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvas, canvasContext: ctx, viewport }).promise;
      out.push(await processSource(canvas, canvas.width, canvas.height));
      page.cleanup();
      onStep?.(i, doc.numPages);
    }
  } finally {
    await task.destroy();
  }
  return out;
}

export const toBase64 = (blob: Blob) =>
  new Promise<string>((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result).split(",")[1] || "");
    r.onerror = () => rej(r.error);
    r.readAsDataURL(blob);
  });
