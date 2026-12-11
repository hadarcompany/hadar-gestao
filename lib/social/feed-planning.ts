export const FEED_IMAGE_MAX_BYTES = 1048576;
export const FEED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];
export const feedFormats = { POST: "Post estático", REEL: "Capa de Reels" } as const;
export type FeedFormat = keyof typeof feedFormats;
export type PlannedPost = {
  id: string;
  title: string;
  format: FeedFormat;
  plannedOn: string | null;
  updatedAt: string;
};

export function feedImageType(bytes: Uint8Array) {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if ([137, 80, 78, 71, 13, 10, 26, 10].every((value, index) => bytes[index] === value)) return "image/png";
  if (bytes.length >= 12 && String.fromCharCode(...bytes.subarray(0, 4)) === "RIFF" &&
    String.fromCharCode(...bytes.subarray(8, 12)) === "WEBP") return "image/webp";
  return null;
}
