import express from "express";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import rateLimit from "express-rate-limit";
import { connectDb } from "./db.js";
import { configError } from "./config.js";
import { api } from "./routes.js";
import { errorHandler } from "./http.js";

export const app = express();
app.disable("x-powered-by");
if (process.env.VERCEL) app.set("trust proxy", 2); // browser -> web project -> API project
app.use(helmet());
app.use(express.json({ limit: "7mb" })); // photos arrive as base64 and are validated then stored as files
app.use(cookieParser());
app.use((_req, res, next) => (configError ? res.status(500).json({ error: configError }) : next())); // visible reason instead of a crash
app.use("/api", (_req, _res, next) => { connectDb().then(() => next(), next); }); // no-op when already connected
app.use("/api", rateLimit({ windowMs: 60 * 1000, limit: 600, standardHeaders: true, legacyHeaders: false }));
app.get("/api/health", (_req, res) => res.json({ ok: true }));
app.use("/api", api);
app.use("/api", (_req, res) => res.status(404).json({ error: "Not found." }));
app.use(errorHandler);

export default app; // Vercel looks for the Express app as the default export of this file
