import "dotenv/config";
import { z } from "zod";

const schema = z.object({
  PORT: z.coerce.number().default(4000),
  MONGODB_URI: z.string().min(1, "MONGODB_URI is required"),
  JWT_SECRET: z.string().min(32, "JWT_SECRET must be at least 32 characters"),
  NODE_ENV: z.string().default("development"),
  SEED_ADMIN_NAME: z.string().default("Owner"),
  SEED_ADMIN_EMAIL: z.string().optional(),
  SEED_ADMIN_PASSWORD: z.string().optional(),
});
const parsed = schema.safeParse(process.env);

/** Set when the environment variables are missing or wrong. The server does NOT crash on this: on a host like Vercel a crash only shows
 *  an unhelpful "500 FUNCTION_INVOCATION_FAILED", so instead every request answers with this message (it names the setting, never its value). */
export const configError: string | null = parsed.success ? null
  : `Server is not configured. ${parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}. Fix the Environment Variables and redeploy.`;
if (configError) console.error(configError);
export const config = (parsed.success ? parsed.data : {}) as z.infer<typeof schema>;
