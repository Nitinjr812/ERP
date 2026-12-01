// Starts the app with NO settings at all and asks it for /api/health, like a fresh Vercel deploy that is missing its environment variables.
import http from "node:http";
import { app } from "../../src/app.js";
const srv = http.createServer(app).listen(0, async () => {
  const port = (srv.address() as import("node:net").AddressInfo).port;
  const r = await fetch(`http://127.0.0.1:${port}/api/health`);
  console.log(JSON.stringify({ status: r.status, body: await r.text() }));
  srv.close(); process.exit(0);
});
