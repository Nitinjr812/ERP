import type { ErrorRequestHandler, Request, RequestHandler, Response } from "express";
import jwt from "jsonwebtoken";
import { ZodError } from "zod";
import { config } from "./config.js";
import { Branch, User } from "./models.js";
import { runInBranch } from "./context.js";
import { can, type Role } from "./access.js";

export class HttpError extends Error { constructor(public status: number, msg: string) { super(msg); } }
export const fail = (msg: string, status = 400): never => { throw new HttpError(status, msg); };

export interface Actor { id: string; name: string; email?: string; username?: string; role: Role; branchId?: string; branchName?: string }
declare module "express-serve-static-core" { interface Request { user?: Actor } }

const COOKIE = "erp_session";
/** Signed out after this long without using the app (7 days by default, SESSION_DAYS). The cookie is renewed on every request, so active people stay signed in. */
const sessionMs = () => (config.SESSION_DAYS ?? 7) * 24 * 60 * 60 * 1000;

export function setSession(res: Response, userId: string) {
  const token = jwt.sign({ sub: userId }, config.JWT_SECRET, { expiresIn: Math.floor(sessionMs() / 1000) });
  res.cookie(COOKIE, token, { httpOnly: true, sameSite: "lax", secure: config.NODE_ENV === "production", maxAge: sessionMs(), path: "/" });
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
    // A Super Admin names the branch in a header, so it can be fetched at the same time as the user (one less round trip).
    const wanted = req.header("x-branch-id");
    const [u, wantedBranch] = await Promise.all([User.findById(sub), wanted ? Branch.findById(wanted).catch(() => null) : null]);
    if (!u || !u.active) throw new HttpError(401, "Please sign in.");
    // Which branch is this request for? Staff are fixed to their own branch (anything they send is ignored).
    // A Super Admin works in one branch at a time, chosen with the X-Branch-Id header (default: the oldest active branch).
    let branch: any;
    if (u.role === "Super Admin") {
      branch = wanted ? wantedBranch : await Branch.findOne({ active: true }).sort({ createdAt: 1 });
      if (!branch) throw new HttpError(wanted ? 400 : 409, wanted ? "That branch does not exist." : "Create a branch first.");
    } else {
      if (!u.branchId) throw new HttpError(403, "Your account is not assigned to a branch. Ask the administrator.");
      branch = await Branch.findById(u.branchId).catch(() => null);
      if (!branch) throw new HttpError(403, "Your branch could not be found. Ask the administrator.");
    }
    if (!branch.active) throw new HttpError(403, "This branch is switched off. Ask the administrator.");
    req.user = { id: String(u._id), name: u.name, email: u.email, username: u.username, role: u.role, branchId: String(branch._id), branchName: branch.name };
    setSession(res, String(u._id));
    runInBranch(String(branch._id), () => next());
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
