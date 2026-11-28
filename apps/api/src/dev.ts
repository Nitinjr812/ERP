// Local server for development and for running the API on your own machine/VPS. (Vercel uses app.ts directly.)
import { config } from "./config.js";
import { connectDb } from "./db.js";
import { app } from "./app.js";

connectDb()
  .then(() => app.listen(config.PORT, () => console.log(`API ready on http://localhost:${config.PORT}`)))
  .catch((e) => { console.error("Could not connect to MongoDB:", e.message); process.exit(1); });
