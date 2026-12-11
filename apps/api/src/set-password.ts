// Sets a new password from the command line. This is how a Super Admin who forgot their password gets back in:
//   npm run set-password -- <email or username> <new password>
// (run on your own computer, with  apps/api/.env pointing at the database you want to change)
import bcrypt from "bcryptjs";
import { connectDb } from "./db.js";
import { User } from "./models.js";
import { checkPassword, normName } from "./services/admin.js";

export async function setPasswordFor(loginId: string, password: string) {
  checkPassword(password);
  const key = normName(loginId);
  const u = await User.findOne({ $or: [{ email: key }, { username: key }] });
  if (!u) throw new Error(`No user with the email or username "${loginId}".`);
  u.passwordHash = await bcrypt.hash(password, 10); u.resetHash = undefined; u.resetExpires = undefined; u.active = true;
  await u.save();
  return u.name as string;
}

if (process.argv[1]?.replace(/\\/g, "/").endsWith("/set-password.ts")) {
  const [id, pw] = process.argv.slice(2);
  (async () => {
    if (!id || !pw) throw new Error("Use: npm run set-password -- <email or username> <new password>");
    await connectDb();
    console.log(`Password changed for ${await setPasswordFor(id, pw)}. They can sign in with it now.`);
  })().then(() => process.exit(0)).catch((e) => { console.error(e.message); process.exit(1); });
}
