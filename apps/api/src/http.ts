import type { ErrorRequestHandler, Request, RequestHandler, Response } from "express";
import jwt from "jsonwebtoken";
import { ZodError } from "zod";
import { config } from "./config.js";
import { User } from "./models.js";
import { can, type Role } from "./access.js";

export class HttpError extends Error { constructor(public status: number, msg: string) { super(msg); } }
export const fail = (msg: string, status = 400): never => { throw new HttpError(status, msg); };

export interface Actor { id: string; name: string; email: string; role: Role }
declare module "express-serve-static-core" { interface Request { user?: Actor } }

const COOKIE = "erp_session";
const SESSION_MS = 30 * 60 * 1000; // idle expiry: the cookie is renewed on every request

export function setSession(res: Response, userId: string) {
  const token = jwt.sign({ sub: userId }, config.JWT_SECRET, { expiresIn: Math.floor(SESSION_MS / 1000) });
  res.cookie(COOKIE, token, { httpOnly: true, sameSite: "lax", secure: config.NODE_ENV === "production", maxAge: SESSION_MS, path: "/" });
}
export const clearSession = (res: Response) => { res.clearCookie(COOKIE, { path: "/" }); };

/** Wraps an async handler: returns its value as JSON and forwards errors. */
export const h = (fn: (req: Request, res: Response) => Promise<unknown>): RequestHandler => (req, res, next) => {
  fn(req, res).then((r) => { if (!res.headersSent) res.json(r === undefined ? { ok: true } : r); }).catch(next);
};

export const requireAuth: RequestHandler = async (req, res, next) => {
  try {
    const t = req.cookies?.[COOKIE];
    if (!t) throw new HttpError(401, "Please sign in.");
    let sub: string;
    try { sub = (jwt.verify(t, config.JWT_SECRET) as { sub: string }).sub; } catch { throw new HttpError(401, "Your session expired. Please sign in again."); }
    const u = await User.findById(sub);
    if (!u || !u.active) throw new HttpError(401, "Please sign in.");
    req.user = { id: String(u._id), name: u.name, email: u.email, role: u.role };
    setSession(res, String(u._id));
    next();
  } catch (e) { next(e); }
};

export const need = (perm: string): RequestHandler => async (req, _res, next) => {
  try {
    if (!(await can(req.user!.role, perm))) throw new HttpError(403, "You don't have permission to do this.");
    next();
  } catch (e) { next(e); }
};

export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
  if (err instanceof ZodError) return res.status(400).json({ error: err.issues[0]?.message ?? "Invalid request." });
  if (err?.name === "CastError") return res.status(404).json({ error: "Not found." });
  if (err?.code === 11000) return res.status(409).json({ error: "That value is already in use." });
  console.error(err); // details stay in the server log, never in the response
  res.status(500).json({ error: "Something went wrong. Please try again." });
};
