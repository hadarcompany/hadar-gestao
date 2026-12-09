import { imageMimeType, isHeicImage, prepareImageForDisplay } from "./image-files";

export const MAX_LOGO_BYTES = 2 * 1024 * 1024;
export const LOGO_FILE_ACCEPT = ".png,.jpg,.jpeg,.webp,.gif,.svg,.avif,.bmp,.heic,.heif";
export const LOGO_MIMES = new Set(["image/png", "image/jpeg", "image/webp", "image/gif", "image/svg+xml"]);

/** Normalize browser MIME and resize large raster logos before the upload limit is reached. */
export async function prepareClientLogo(file: File): Promise<File> {
  if (!file.size || file.size > 8 * 1024 * 1024) throw new Error("Selecione uma imagem de até 8 MB.");
  const mime = imageMimeType(file);
  if (mime === "image/svg+xml") {
    if (file.size > MAX_LOGO_BYTES) throw new Error("O logo SVG deve ter até 2 MB.");
    return new File([file], file.name, { type: mime });
  }
  if (isHeicImage(file) && file.size > MAX_LOGO_BYTES) throw new Error("Para HEIC, use uma imagem de até 2 MB ou exporte como JPG/PNG.");
  const source = isHeicImage(file) ? await prepareImageForDisplay(file) : new Blob([file], { type: mime });
  let bitmap: ImageBitmap;
  try { bitmap = await createImageBitmap(source); }
  catch { throw new Error("Não foi possível abrir a imagem. Use PNG, JPG, WebP, GIF ou SVG."); }
  try {
    if (source.size <= MAX_LOGO_BYTES && Math.max(bitmap.width, bitmap.height) <= 1600 && LOGO_MIMES.has(source.type)) return new File([source], file.name, { type: source.type });
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas"); canvas.width = Math.max(1, Math.round(bitmap.width * scale)); canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d"); if (!context) throw new Error("Não foi possível preparar a imagem.");
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/webp", 0.9));
    if (!blob || blob.size > MAX_LOGO_BYTES) throw new Error("A imagem continua acima de 2 MB. Exporte uma versão menor e tente novamente.");
    return new File([blob], file.name.replace(/\.[^.]+$/, "") + ".webp", { type: blob.type });
  } finally { bitmap.close(); }
}
