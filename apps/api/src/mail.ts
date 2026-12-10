import nodemailer, { type Transporter } from "nodemailer";
import { config } from "./config.js";

interface Mail { transport: Transporter; from: string; appUrl: string }
let override: Mail | null = null;
let cached: Mail | null = null;
/** Tests only: send through a fake transport instead of a real mail server. */
export const setMailForTests = (m: Mail | null) => { override = m; };

/** The mail settings, or null when email is not set up (then "forgot password" is off and admins set passwords). */
export function mailSettings(): Mail | null {
  if (override) return override;
  if (cached) return cached;
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, MAIL_FROM, APP_URL } = config;
  if (!SMTP_HOST?.trim() || !MAIL_FROM?.trim() || !APP_URL?.trim() || !/^https?:\/\//.test(APP_URL.trim())) return null;
  const port = SMTP_PORT || 587;
  cached = {
    transport: nodemailer.createTransport({ host: SMTP_HOST.trim(), port, secure: port === 465, auth: SMTP_USER ? { user: SMTP_USER, pass: SMTP_PASS ?? "" } : undefined }),
    from: MAIL_FROM.trim(), appUrl: APP_URL.trim().replace(/\/+$/, ""),
  };
  return cached;
}
export const mailEnabled = () => mailSettings() !== null;

export async function sendResetMail(to: string, token: string) {
  const m = mailSettings();
  if (!m) throw new Error("Email is not set up.");
  const link = `${m.appUrl}/reset-password?token=${token}`;
  await m.transport.sendMail({
    from: m.from, to, subject: "Reset your Design Book password",
    text: `Someone asked to reset the password for this account.\n\nOpen this link within 30 minutes to choose a new password:\n${link}\n\nIf this was not you, ignore this email. Your password stays as it is.`,
    html: `<p>Someone asked to reset the password for this account.</p><p><a href="${link}">Choose a new password</a> (the link works for 30 minutes).</p><p>If this was not you, ignore this email. Your password stays as it is.</p>`,
  });
}
