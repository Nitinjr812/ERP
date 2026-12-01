import "./env";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { app } from "../src/app.js";

export function startApp(): { server: Server; base: string } {
  const server = app.listen(0);
  return { server, base: `http://127.0.0.1:${(server.address() as AddressInfo).port}/api` };
}

/** A tiny browser: keeps the session cookie between calls, and can pick a branch like the Super Admin's branch switcher does. */
export function browser(base: string) {
  let cookie = "", branch = "";
  const call = async (method: string, url: string, body?: unknown) => {
    const r = await fetch(base + url, { method, headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}), ...(branch ? { "X-Branch-Id": branch } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
    const sc = r.headers.get("set-cookie");
    if (sc) cookie = /Expires=Thu, 01 Jan 1970/.test(sc) ? "" : sc.split(";")[0];
    const text = await r.text();
    let data: any; try { data = JSON.parse(text); } catch { data = text; }
    return { status: r.status, data, headers: r.headers };
  };
  return {
    get: (u: string) => call("GET", u), post: (u: string, b?: unknown) => call("POST", u, b ?? {}), put: (u: string, b: unknown) => call("PUT", u, b), del: (u: string) => call("DELETE", u),
    useBranch: (id: string) => { branch = id; },
    login: (login: string, password: string) => call("POST", "/auth/login", { login, password }),
  };
}
