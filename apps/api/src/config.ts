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
  /** How many days of NOT using the app before someone is signed out. Every use renews it. */
  SESSION_DAYS: z.coerce.number().min(1).max(90).default(7),
  /** Password-reset emails: all four must be set, otherwise "forgot password" is switched off and an admin sets new passwords. */
  APP_URL: z.string().optional(),
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().default(587),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  MAIL_FROM: z.string().optional(),
});
const parsed = schema.safeParse(process.env);

/** Set when the environment variables are missing or wrong. The server does NOT crash on this: on a host like Vercel a crash only shows
 *  an unhelpful "500 FUNCTION_INVOCATION_FAILED", so instead every request answers with this message (it names the setting, never its value). */
export const configError: string | null = parsed.success ? null
  : `Server is not configured. ${parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}. Fix the Environment Variables and redeploy.`;
if (configError) console.error(configError);
export const config = (parsed.success ? parsed.data : {}) as z.infer<typeof schema>;
