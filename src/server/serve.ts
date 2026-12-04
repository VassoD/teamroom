import { type ServerType, serve } from "@hono/node-server";
import { getConnInfo } from "@hono/node-server/conninfo";
import type { Context } from "hono";
import { FileRoomStore } from "../store/file-store.js";
import type { RoomStore } from "../store/store.js";
import { createApp } from "./app.js";
import { jsonLogger } from "./logger.js";

export const DEFAULT_PORT = 8787;
export const DEFAULT_HOST = "127.0.0.1";
export const DEFAULT_DATA_DIR = ".teamroom-data";

export interface ServeOptions {
  port: number;
  host: string;
  dataDir: string;
  /** Read the client address from X-Forwarded-For. Only enable behind a proxy you control. */
  trustProxy: boolean;
  /** When set, creating a room requires this key. Joining with an invite link never does. */
  createKey?: string;
  /** When set, creating a room fails once the server holds this many. */
  maxRooms?: number;
  /** When set, rooms nothing has changed for this many days are deleted. */
  idleRoomDays?: number;
}

/** Environment variables `teamroom serve` reads, so hosting platforms can configure it without flags. */
export const SERVE_ENV = {
  port: "PORT",
  host: "HOST",
  dataDir: "TEAMROOM_DATA_DIR",
  trustProxy: "TEAMROOM_TRUST_PROXY",
  createKey: "TEAMROOM_CREATE_KEY",
  maxRooms: "TEAMROOM_MAX_ROOMS",
  idleRoomDays: "TEAMROOM_IDLE_ROOM_DAYS",
} as const;

export interface ServeFlags {
  port?: string;
  host?: string;
  dataDir?: string;
  trustProxy?: boolean;
}

export class ServeConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ServeConfigError";
  }
}

const MIN_PORT = 1;
const MAX_PORT = 65_535;
const MIN_CREATE_KEY_LENGTH = 16;
const TRUTHY = new Set(["1", "true", "yes", "on"]);
const DAY_MS = 24 * 60 * 60 * 1000;
/** Idle rooms are looked for at start and then this often. */
const IDLE_SWEEP_INTERVAL_MS = 6 * 60 * 60 * 1000;

/** Flags win over environment variables, which win over defaults. */
export function resolveServeOptions(flags: ServeFlags, env: NodeJS.ProcessEnv = process.env): ServeOptions {
  const rawPort = flags.port ?? env[SERVE_ENV.port] ?? String(DEFAULT_PORT);
  const port = Number(rawPort);
  if (!Number.isInteger(port) || port < MIN_PORT || port > MAX_PORT) {
    throw new ServeConfigError(`Port must be ${MIN_PORT} to ${MAX_PORT}, got "${rawPort}".`);
  }

  const createKey = env[SERVE_ENV.createKey]?.trim() || undefined;
  if (createKey && createKey.length < MIN_CREATE_KEY_LENGTH) {
    throw new ServeConfigError(`${SERVE_ENV.createKey} must be at least ${MIN_CREATE_KEY_LENGTH} characters.`);
  }

  return {
    port,
    maxRooms: optionalPositiveInteger(env, SERVE_ENV.maxRooms),
    idleRoomDays: optionalPositiveInteger(env, SERVE_ENV.idleRoomDays),
    host: flags.host ?? (env[SERVE_ENV.host] || DEFAULT_HOST),
    dataDir: flags.dataDir ?? (env[SERVE_ENV.dataDir] || DEFAULT_DATA_DIR),
    trustProxy: flags.trustProxy ?? TRUTHY.has((env[SERVE_ENV.trustProxy] ?? "").toLowerCase()),
    createKey,
  };
}

function optionalPositiveInteger(env: NodeJS.ProcessEnv, name: string): number | undefined {
  const raw = env[name]?.trim();
  if (!raw) return undefined;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 1) {
    throw new ServeConfigError(`${name} must be a whole number of 1 or more, got "${raw}".`);
  }
  return value;
}

/**
 * Proxies append the address they saw to X-Forwarded-For, so with one trusted
 * proxy in front the last entry is the real client. Earlier entries come from
 * the client itself and can be forged to dodge rate limits.
 */
export function clientFromForwardedFor(header: string | undefined): string | undefined {
  const entries = (header ?? "")
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean);
  return entries.at(-1);
}

const EXIT_LISTEN_FAILED = 1;
const PRIVILEGED_PORT_LIMIT = 1024;

/**
 * Turns the errors people actually hit when starting a server into one line
 * that says what to do. Returns undefined for anything unexpected, which is
 * then reported as is.
 */
export function describeListenError(error: unknown, options: Pick<ServeOptions, "host" | "port">): string | undefined {
  const code = (error as NodeJS.ErrnoException | undefined)?.code;
  const address = `${options.host}:${options.port}`;
  if (code === "EADDRINUSE") {
    return `Port ${options.port} is already in use on ${options.host}. Another teamroom server may be running: check with \`curl http://${address}/health\`, or start this one with --port ${options.port + 1}.`;
  }
  if (code === "EACCES") {
    return options.port < PRIVILEGED_PORT_LIMIT
      ? `Port ${options.port} needs administrator rights. Use a port of ${PRIVILEGED_PORT_LIMIT} or higher, such as --port 8787, and put a reverse proxy in front for 80 or 443.`
      : `Not allowed to listen on ${address}. Check that nothing blocks this port, or try another one with --port.`;
  }
  if (code === "EADDRNOTAVAIL") {
    return `${options.host} is not an address of this machine. Use --host 127.0.0.1 for local use or --host 0.0.0.0 to accept connections from other machines.`;
  }
  return undefined;
}

export type ListenErrorHandler = (error: Error) => void;

/** Prints the problem without a stack trace and exits, since a server that cannot listen is useless. */
function exitOnListenError(options: ServeOptions): ListenErrorHandler {
  return (error) => {
    const explained = describeListenError(error, options);
    process.stderr.write(`teamroom: ${explained ?? `could not start the server: ${error.message}`}\n`);
    process.exit(EXIT_LISTEN_FAILED);
  };
}

export function startServer(
  options: ServeOptions,
  onListenError: ListenErrorHandler = exitOnListenError(options)
): ServerType {
  const getClientAddress = (context: Context): string => {
    if (options.trustProxy) {
      const forwarded = clientFromForwardedFor(context.req.header("x-forwarded-for"));
      if (forwarded) return forwarded;
    }
    return getConnInfo(context).remote.address ?? "unknown";
  };

  const store = new FileRoomStore(options.dataDir);
  const app = createApp({
    store,
    logger: jsonLogger,
    getClientAddress,
    createKey: options.createKey,
    maxRooms: options.maxRooms,
  });
  const stopSweeping = options.idleRoomDays ? sweepIdleRooms(store, options.idleRoomDays) : undefined;
  const server = serve({ fetch: app.fetch, port: options.port, hostname: options.host }, (info) => {
    jsonLogger("info", "teamroom server listening", {
      url: `http://${info.address}:${info.port}`,
      dataDir: options.dataDir,
      roomCreation: options.createKey ? "requires create key" : "open",
      maxRooms: options.maxRooms ?? "unlimited",
      idleRoomDays: options.idleRoomDays ?? "kept forever",
    });
  });

  server.once("error", onListenError);

  const shutdown = (): void => {
    stopSweeping?.();
    server.close(() => process.exit(0));
  };
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
  return server;
}

/** Deletes rooms idle for `days` now and every few hours after. Returns a function that stops it. */
export function sweepIdleRooms(store: RoomStore, days: number, now: () => Date = () => new Date()): () => void {
  const sweep = async (): Promise<void> => {
    try {
      const deleted = await store.deleteIdle(new Date(now().getTime() - days * DAY_MS));
      if (deleted > 0) jsonLogger("info", "idle rooms deleted", { deleted, idleRoomDays: days });
    } catch (error) {
      jsonLogger("error", "idle room sweep failed", { error: error instanceof Error ? error.message : String(error) });
    }
  };
  void sweep();
  const timer = setInterval(() => void sweep(), IDLE_SWEEP_INTERVAL_MS);
  timer.unref();
  return () => clearInterval(timer);
}
