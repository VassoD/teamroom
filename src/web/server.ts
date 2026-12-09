import { spawn } from "node:child_process";
import { type ServerType, serve } from "@hono/node-server";
import { Hono } from "hono";
import { describeError } from "../client/errors.js";
import type { Workspace } from "../client/workspace.js";
import { PAGE_HTML, PAGE_SCRIPT, PAGE_SECURITY_HEADERS, PAGE_STYLES, pageFontResponse } from "./page.js";
import { buildWebDashboard, type WebDashboard } from "./payload.js";

export const DEFAULT_UI_PORT = 4747;
export const UI_HOST = "127.0.0.1";
/** Enough history to find every session active in the last few days, same as `teamroom watch`. */
const UI_ACTIVITY_LIMIT = 300;
/** Hostnames the page may be reached under. Anything else is a DNS rebinding attempt or a mistake. */
const LOCAL_HOSTNAMES = new Set(["127.0.0.1", "localhost", "[::1]"]);

export type LoadDashboard = () => Promise<WebDashboard>;

export function loadFromWorkspace(workspace: Workspace): LoadDashboard {
  return async () => {
    const { room, me } = await workspace.backend.getRoom(UI_ACTIVITY_LIMIT);
    return buildWebDashboard({
      room,
      me,
      mode: workspace.mode,
      here: workspace.session,
      isIgnored: workspace.isIgnored,
    });
  };
}

function hostnameOf(hostHeader: string | undefined): string | undefined {
  if (!hostHeader) return undefined;
  if (hostHeader.startsWith("[")) return hostHeader.slice(0, hostHeader.indexOf("]") + 1);
  return hostHeader.split(":")[0];
}

export function createUiApp(load: LoadDashboard): Hono {
  const app = new Hono();

  app.use("*", async (context, next) => {
    const hostname = hostnameOf(context.req.header("host")) ?? new URL(context.req.url).hostname;
    if (!hostname || !LOCAL_HOSTNAMES.has(hostname)) {
      return context.json(
        { error: { code: "FORBIDDEN_HOST", message: "Open the dashboard at http://127.0.0.1 or http://localhost." } },
        403
      );
    }
    await next();
    for (const [name, value] of Object.entries(PAGE_SECURITY_HEADERS)) {
      // Fonts set their own caching; everything else is never cached.
      if (name === "Cache-Control" && context.res.headers.has(name)) continue;
      context.res.headers.set(name, value);
    }
  });

  app.get("/", (context) => context.html(PAGE_HTML));
  app.get("/app.css", (context) => context.body(PAGE_STYLES, 200, { "Content-Type": "text/css; charset=utf-8" }));
  app.get("/app.js", (context) => context.body(PAGE_SCRIPT, 200, { "Content-Type": "text/javascript; charset=utf-8" }));
  app.get("/fonts/:file", (context) => pageFontResponse(context.req.path) ?? context.notFound());

  app.get("/api/dashboard", async (context) => {
    try {
      return context.json({ data: await load() });
    } catch (caught) {
      return context.json({ error: { code: "ROOM_UNREACHABLE", message: describeError(caught) } }, 502);
    }
  });

  app.notFound((context) => context.json({ error: { code: "NOT_FOUND", message: "No such page." } }, 404));
  return app;
}

export interface RunningUi {
  url: string;
  close: () => Promise<void>;
}

function listen(app: Hono, port: number): Promise<{ server: ServerType; port: number }> {
  return new Promise((resolve, reject) => {
    const server = serve({ fetch: app.fetch, port, hostname: UI_HOST }, (info) => resolve({ server, port: info.port }));
    server.once("error", reject);
  });
}

function isAddressInUse(error: unknown): boolean {
  return (error as NodeJS.ErrnoException | undefined)?.code === "EADDRINUSE";
}

/**
 * Serves the dashboard on this machine only. Without an explicit port it
 * tries the usual one, then any free port, so two repos can each have one open.
 */
export async function startUi(load: LoadDashboard, requestedPort?: number): Promise<RunningUi> {
  const app = createUiApp(load);
  let listening: { server: ServerType; port: number };
  try {
    listening = await listen(app, requestedPort ?? DEFAULT_UI_PORT);
  } catch (caught) {
    if (requestedPort !== undefined || !isAddressInUse(caught)) throw caught;
    listening = await listen(app, 0);
  }
  const { server, port } = listening;
  return {
    url: `http://${UI_HOST}:${port}`,
    close: () => new Promise((resolve) => server.close(() => resolve())),
  };
}

/** Best effort: when no browser opens, the printed URL still works. */
export function openInBrowser(url: string, platform = process.platform): void {
  const [command, args] =
    platform === "darwin"
      ? ["open", [url]]
      : platform === "win32"
        ? ["cmd", ["/c", "start", "", url]]
        : ["xdg-open", [url]];
  try {
    const child = spawn(command, args, { detached: true, stdio: "ignore" });
    child.on("error", () => {});
    child.unref();
  } catch {
    // The URL is printed either way.
  }
}
