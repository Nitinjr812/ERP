import crypto from "node:crypto";

// Optional photo storage on Cloudinary. Active only when all three variables are set; otherwise photos stay in the database.
// Keys are read from the environment and never reach the browser.
const env = () => {
  const cloud = process.env.CLOUDINARY_CLOUD_NAME?.trim(), key = process.env.CLOUDINARY_API_KEY?.trim(), secret = process.env.CLOUDINARY_API_SECRET?.trim();
  return cloud && key && secret ? { cloud, key, secret } : null;
};
const sha1 = (s: string) => crypto.createHash("sha1").update(s).digest();

/** Uploads a photo as "authenticated" (it cannot be opened without a signed link). Returns its id, or null to keep it in the database. */
export async function cloudUpload(dataUrl: string, id: string): Promise<string | null> {
  const c = env();
  if (!c) return null;
  try {
    const params = { public_id: `erp/${id}`, timestamp: String(Math.floor(Date.now() / 1000)), type: "authenticated" };
    const signature = sha1(Object.entries(params).map(([k, v]) => `${k}=${v}`).join("&") + c.secret).toString("hex");
    const body = new URLSearchParams({ ...params, file: dataUrl, api_key: c.key, signature });
    const res = await fetch(`https://api.cloudinary.com/v1_1/${c.cloud}/image/upload`, { method: "POST", body, signal: AbortSignal.timeout(15_000) });
    if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
    return params.public_id;
  } catch (e) {
    console.error("Cloudinary upload failed, photo kept in the database:", e instanceof Error ? e.message : e);
    return null;
  }
}

/** Signed delivery link, handed out only after the app has checked who is asking. */
export function cloudUrl(publicId: string, ext: string) {
  const c = env();
  if (!c) return null;
  const path = `${publicId}.${ext}`;
  const sig = sha1(path + c.secret).toString("base64url").slice(0, 8);
  return `https://res.cloudinary.com/${c.cloud}/image/authenticated/s--${sig}--/${path}`;
}
