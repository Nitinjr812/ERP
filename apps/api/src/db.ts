import mongoose, { type ClientSession } from "mongoose";
import { config, configError } from "./config.js";

let connecting: Promise<unknown> | null = null;
/** Connects once and reuses the connection. Safe to call on every request (serverless hosts keep instances warm between requests). */
export function connectDb() {
  mongoose.set("strictQuery", true);
  if (configError) return Promise.reject(new Error(configError));
  if (mongoose.connection.readyState === 1) return Promise.resolve();
  if (!connecting) connecting = mongoose.connect(config.MONGODB_URI, { maxPoolSize: 5, serverSelectionTimeoutMS: 10000 }).catch((e) => { connecting = null; throw e; });
  return connecting;
}

/** Runs money/stock work atomically. Needs a replica set (see docker-compose.yml, or MongoDB Atlas). The callback may be retried, so keep it repeatable. */
export async function tx<T>(fn: (s: ClientSession) => Promise<T>): Promise<T> {
  const s = await mongoose.startSession();
  try {
    let out!: T;
    await s.withTransaction(async () => { out = await fn(s); });
    return out;
  } finally { await s.endSession(); }
}
