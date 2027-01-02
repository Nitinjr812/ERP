import crypto from "node:crypto";
import { cloudUpload } from "./cloudinary.js";
import { fail } from "./http.js";
import { FileDoc } from "./models.js";

// Photos live in the database (collection "files"): nothing is written to disk, so this works on Vercel and any other host,
// access always goes through the signed-in /api/files route, and `npm run backup` includes them automatically.
// To move to S3 later, replace saveImage and the /api/files route; the stored URLs (/api/files/<name>) stay the same.
const SIGS: Record<string, (b: Buffer) => boolean> = {
  "image/jpeg": (b) => b[0] === 0xff && b[1] === 0xd8,
  "image/png": (b) => b.subarray(0, 4).toString("hex") === "89504e47",
  "image/webp": (b) => b.subarray(0, 4).toString() === "RIFF" && b.subarray(8, 12).toString() === "WEBP",
};
const EXT: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
const MAX_BYTES = 3 * 1048576;

/** Accepts a data URL (validated by type, size and file signature) and returns a private file URL. Existing file URLs pass through. */
export async function saveImage(v?: string | null): Promise<string | undefined> {
  if (!v) return undefined;
  if (v.startsWith("/api/files/")) return v;
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(v);
  if (!m) fail("Use a JPG, PNG or WebP image.");
  const buf = Buffer.from(m![2], "base64");
  if (buf.length > MAX_BYTES) fail("Image must be under 3 MB.");
  if (!SIGS[m![1]](buf)) fail("That file is not a valid image.");
  const id = crypto.randomUUID(), name = `${id}.${EXT[m![1]]}`;
  const cloud = await cloudUpload(v, id);
  await FileDoc.create({ _id: name, contentType: m![1], size: buf.length, ...(cloud ? { cloud } : { data: buf }), createdAt: new Date() });
  return `/api/files/${name}`;
}
