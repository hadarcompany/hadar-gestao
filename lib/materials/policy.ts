export const MATERIAL_MIMES: Record<string, string> = {
  "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "video/mp4": "mp4", "application/octet-stream": "bin",
};
export const MATERIAL_CHUNK = 8 * 1024 * 1024;
export const MATERIAL_MAX_FILE = 1024 ** 3;
export const MATERIAL_MAX_TOTAL = 2 * 1024 ** 3;
export interface MaterialAsset { id: string; path: string; name: string; mime: string; bytes: number }
export class MaterialError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}
/** Unknown formats remain original binary attachments, never inline documents. */
export function materialMime(name: string, mime: string) {
  const declared = mime.toLowerCase().split(";", 1)[0].trim();
  const extensions: Record<string, string> = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", mp4: "video/mp4" };
  const suffix = name.split(".").pop()?.toLowerCase() || "";
  const inferred = Object.hasOwn(extensions, suffix) ? extensions[suffix] : undefined;
  if (Object.hasOwn(MATERIAL_MIMES, declared) && declared !== "application/octet-stream") return declared;
  if ((!declared || declared === "application/octet-stream") && inferred) return inferred;
  return "application/octet-stream";
}
export function validateFiles(input: unknown): Array<{name: string; mime: string; bytes: number}> {
  if (!Array.isArray(input) || input.length > 10) throw new MaterialError("Envie até 10 arquivos por solicitação.");
  let total = 0;
  return input.map(file => {
    if (!file || typeof file.name !== "string" || typeof file.mime !== "string" || !Number.isSafeInteger(file.bytes) || file.bytes <= 0) {
      throw new MaterialError("Selecione arquivos válidos e não vazios.");
    }
    const mime = materialMime(file.name, file.mime);
    if (file.bytes > MATERIAL_MAX_FILE) throw new MaterialError("Cada arquivo deve ter até 1 GB. Reduza o arquivo ou envie um link para a equipe.");
    total += file.bytes;
    if (total > MATERIAL_MAX_TOTAL) throw new MaterialError("O total por envio deve ser de até 2 GB. Divida os arquivos em mais de um envio.");
    const name = file.name.replace(/[\x00-\x1f\x7f/\\]/g, "_").slice(0, 180).trim();
    if (!name) throw new MaterialError("Nome de arquivo inválido.");
    return {name, mime, bytes: file.bytes};
  });
}
export function materialAssignee(needsEditing: boolean, config: Record<string,string|undefined> = process.env) {
  const email = needsEditing ? config.MATERIALS_EDITOR_EMAIL : config.MATERIALS_READY_EMAIL;
  if (!email) throw new MaterialError("A distribuição das tarefas precisa ser configurada pela equipe.", 503);
  return email;
}
export function validateSubmission(input: unknown) {
  const value = input as Record<string, unknown> | null;
  if (!value || typeof value.observations !== "string" || value.observations.trim().length < 3 || value.observations.length > 10000 || typeof value.needsEditing !== "boolean") {
    throw new MaterialError("Descreva o material e informe se precisa de edição.");
  }
  return {observations: value.observations.trim(), needsEditing: value.needsEditing};
}
