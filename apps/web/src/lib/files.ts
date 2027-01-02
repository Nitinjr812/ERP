import { preUpload } from "../api";

// Photos are shrunk in the browser before upload: phone cameras produce 3-8 MB images, which hosts like Vercel reject
// (about 4.5 MB per request) and which would fill the database. 1100px on the long side is plenty for a catalogue photo.
const MAX_INPUT_MB = 15;
export const MAX_SIDE = 1100, QUALITY = 0.75;

function load(f: File) {
  return new Promise<HTMLImageElement>((res, rej) => {
    const url = URL.createObjectURL(f), img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); res(img); };
    img.onerror = () => { URL.revokeObjectURL(url); rej(new Error("Could not read that image.")); };
    img.src = url;
  });
}

export async function readImage(f: File): Promise<string> {
  if (!/^image\/(jpeg|png|webp)$/.test(f.type)) throw new Error("Use a JPG, PNG or WebP image.");
  if (f.size > MAX_INPUT_MB * 1048576) throw new Error(`Image must be under ${MAX_INPUT_MB} MB.`);
  const img = await load(f);
  const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(1, Math.round(img.naturalWidth * scale)), h = Math.max(1, Math.round(img.naturalHeight * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Could not process that image.");
  ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, w, h); // transparent PNGs get a white background instead of black
  ctx.drawImage(img, 0, 0, w, h);
  const out = canvas.toDataURL("image/jpeg", QUALITY);
  if (out.length > 4_000_000) throw new Error("That image is still too large. Try a smaller one.");
  preUpload(out);
  return out;
}
