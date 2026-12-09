import { randomUUID, timingSafeEqual } from "node:crypto";
import { type Context, Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import type { z } from "zod";
import { compileIgnore, DEFAULT_IGNORED_PATTERNS } from "../client/ignore.js";
import { findOverlaps } from "../core/overlap.js";
import {
  addMember,
  appendActivity,
  createRoom,
  DEFAULT_ACTIVITY_LIMIT,
  disableViewKey,
  findMemberByToken,
  inviteCodeIsValid,
  MAX_ACTIVITY_KEPT,
  MAX_MEMBERS,
  removeMember,
  rotateInvite,
  rotateMemberToken,
  rotateViewKey,
  toRoomView,
  viewKeyIsValid,
} from "../core/room.js";
import {
  createRoomRequestSchema,
  joinRoomRequestSchema,
  memberNameSchema,
  overlapRequestSchema,
  postActivityRequestSchema,
  roomIdSchema,
} from "../core/schemas.js";
import type { Member, Room } from "../core/types.js";
import { RoomNotFoundError, type RoomStore, StoreLockTimeoutError } from "../store/store.js";
import { PACKAGE_VERSION } from "../version.js";
import { JOIN_HTML, JOIN_SCRIPT, JOIN_STYLES } from "../web/join-page.js";
import { PAGE_HTML, PAGE_SCRIPT, PAGE_SECURITY_HEADERS, PAGE_STYLES, pageFontResponse } from "../web/page.js";
import { buildWebDashboard } from "../web/payload.js";
import { type Logger, silentLogger } from "./logger.js";
import { RateLimiter, type RateLimitRule } from "./rate-limit.js";

const MAX_BODY_BYTES = 128 * 1024;
/** Enough history to find every session active in the last few days, same as `teamroom watch`. */
const DASHBOARD_ACTIVITY_LIMIT = 300;
/** The server never sees a repo's .teamroomignore, so view links leave out only the built-in lockfiles. */
const isIgnoredOnServer = compileIgnore(DEFAULT_IGNORED_PATTERNS);
const DASHBOARD_PATH = /^\/v1\/rooms\/[^/]+\/dashboard$/;
const FIRST_ERROR_STATUS = 400;
const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;

export const DEFAULT_RATE_LIMITS = {
  createRoom: { limit: 20, windowMs: HOUR_MS },
  joinRoom: { limit: 60, windowMs: HOUR_MS },
  memberWrite: { limit: 240, windowMs: MINUTE_MS },
  // A view link polls every 3 seconds: 20 a minute per open page, so this allows a few pages per address.
  dashboardRead: { limit: 120, windowMs: MINUTE_MS },
} satisfies Record<string, RateLimitRule>;

export interface AppOptions {
  store: RoomStore;
  logger?: Logger;
  rateLimits?: Partial<typeof DEFAULT_RATE_LIMITS>;
  /** Identifies the caller for anonymous rate limits (room creation, joining). */
  getClientAddress?: (context: Context) => string;
  /** When set, `POST /v1/rooms` requires it in the X-Teamroom-Create-Key header. */
  createKey?: string;
  /** When set, creating a room fails once the server holds this many, so a public server cannot fill its disk. */
  maxRooms?: number;
}

export const CREATE_KEY_HEADER = "x-teamroom-create-key";

/** Constant-time comparison, so response timing does not leak how much of a guessed key was right. */
export function createKeyMatches(expected: string, provided: string | undefined): boolean {
  if (provided === undefined) return false;
  const expectedBytes = Buffer.from(expected);
  const providedBytes = Buffer.from(provided);
  return expectedBytes.length === providedBytes.length && timingSafeEqual(expectedBytes, providedBytes);
}

interface AppVariables {
  requestId: string;
}

type AppContext = Context<{ Variables: AppVariables }>;

export type ErrorCode =
  | "AUTH_REQUIRED"
  | "INVALID_TOKEN"
  | "FORBIDDEN"
  | "CREATE_KEY_REQUIRED"
  | "INVALID_INVITE"
  | "INVALID_INPUT"
  | "INVALID_JSON"
  | "PAYLOAD_TOO_LARGE"
  | "NAME_TAKEN"
  | "ROOM_FULL"
  | "ROOM_NOT_FOUND"
  | "MEMBER_NOT_FOUND"
  | "NOT_FOUND"
  | "RATE_LIMIT_EXCEEDED"
  | "STORE_BUSY"
  | "SERVER_FULL"
  | "INTERNAL_ERROR";

class HttpError extends Error {
  constructor(
    public readonly status: ContentfulStatusCode,
    public readonly code: ErrorCode,
    message: string,
    public readonly details?: unknown
  ) {
    super(message);
    this.name = "HttpError";
  }
}

export function createApp({
  store,
  logger = silentLogger,
  rateLimits = {},
  getClientAddress = () => "anonymous",
  createKey,
  maxRooms,
}: AppOptions): Hono<{ Variables: AppVariables }> {
  const limits = { ...DEFAULT_RATE_LIMITS, ...rateLimits };
  const createLimiter = new RateLimiter(limits.createRoom);
  const joinLimiter = new RateLimiter(limits.joinRoom);
  const writeLimiter = new RateLimiter(limits.memberWrite);
  const dashboardLimiter = new RateLimiter(limits.dashboardRead);

  const app = new Hono<{ Variables: AppVariables }>();

  app.use(async (context, next) => {
    const requestId = randomUUID();
    const startedAt = performance.now();
    context.set("requestId", requestId);
    context.header("X-Request-Id", requestId);
    await next();
    // An open view link polls every few seconds, so successful polls would bury every other line.
    const isRoutinePoll =
      context.req.method === "GET" && DASHBOARD_PATH.test(context.req.path) && context.res.status < FIRST_ERROR_STATUS;
    if (isRoutinePoll) return;
    logger("info", "request", {
      requestId,
      method: context.req.method,
      path: context.req.path,
      status: context.res.status,
      durationMs: Math.round(performance.now() - startedAt),
    });
  });

  app.onError((error, context) => {
    const requestId = context.get("requestId");
    if (error instanceof HttpError) {
      return errorResponse(context, error.status, error.code, error.message, error.details);
    }
    if (error instanceof RoomNotFoundError) {
      return errorResponse(context, 404, "ROOM_NOT_FOUND", "No room exists with this id.");
    }
    if (error instanceof StoreLockTimeoutError) {
      return errorResponse(context, 503, "STORE_BUSY", "The room is busy. Retry in a moment.");
    }
    logger("error", "unhandled error", {
      requestId,
      path: context.req.path,
      error: error instanceof Error ? { name: error.name, message: error.message, stack: error.stack } : String(error),
    });
    return errorResponse(context, 500, "INTERNAL_ERROR", "Something went wrong on the server.");
  });

  // Enforced while the body streams in, so a request without Content-Length cannot make the server buffer it all.
  app.use(
    "/v1/*",
    bodyLimit({
      maxSize: MAX_BODY_BYTES,
      onError: (context) =>
        errorResponse(
          context as AppContext,
          413,
          "PAYLOAD_TOO_LARGE",
          `Request bodies are limited to ${MAX_BODY_BYTES} bytes.`
        ),
    })
  );

  app.notFound((context) => errorResponse(context, 404, "NOT_FOUND", "No route matches this request."));

  app.get("/health", (context) => context.json({ data: { status: "ok" } }));

  // Clients compare this with their own version to tell people when to update.
  app.get("/version", (context) => context.json({ data: { version: PACKAGE_VERSION } }));

  // Invite links point here. The invite code is in the URL fragment, which
  // browsers never send: the page reads it in the browser and the server never sees it.
  app.get("/join/:roomId", (context) => withPageHeaders(context.html(JOIN_HTML)));
  app.get("/join.css", (context) =>
    withPageHeaders(context.body(JOIN_STYLES, 200, { "Content-Type": "text/css; charset=utf-8" }))
  );
  app.get("/join.js", (context) =>
    withPageHeaders(context.body(JOIN_SCRIPT, 200, { "Content-Type": "text/javascript; charset=utf-8" }))
  );

  app.post("/v1/rooms", async (context) => {
    enforceRateLimit(createLimiter, `create:${getClientAddress(context)}`);
    if (createKey && !createKeyMatches(createKey, context.req.header(CREATE_KEY_HEADER))) {
      throw new HttpError(
        403,
        "CREATE_KEY_REQUIRED",
        "This server only lets people with its create key make rooms. Ask whoever runs it, or join a room with an invite link."
      );
    }
    const input = await parseBody(context, createRoomRequestSchema);
    if (maxRooms !== undefined && (await store.count()) >= maxRooms) {
      logger("warn", "room limit reached", { requestId: context.get("requestId"), maxRooms });
      throw new HttpError(
        503,
        "SERVER_FULL",
        "This server holds as many rooms as it can right now. Try again later, or run your own server: https://github.com/VassoD/teamroom/blob/main/docs/hosting.md"
      );
    }
    const { room, inviteCode, token } = createRoom(input.name, input.member);
    await store.create(room);
    logger("info", "room created", { requestId: context.get("requestId"), roomId: room.id });
    return context.json({ data: { room: toRoomView(room), me: input.member, inviteCode, token } }, 201);
  });

  app.post("/v1/rooms/:roomId/members", async (context) => {
    const roomId = parseRoomId(context);
    enforceRateLimit(joinLimiter, `join:${getClientAddress(context)}`);
    const input = await parseBody(context, joinRoomRequestSchema);

    let issuedToken = "";
    const room = await store.update(roomId, (current) => {
      if (!inviteCodeIsValid(current, input.inviteCode)) {
        throw new HttpError(403, "INVALID_INVITE", "This invite code is not valid for the room.");
      }
      if (current.members.some((member) => member.name === input.name)) {
        throw new HttpError(409, "NAME_TAKEN", "Someone in this room already uses that name. Pick another.");
      }
      if (current.members.length >= MAX_MEMBERS) {
        throw new HttpError(409, "ROOM_FULL", `A room holds at most ${MAX_MEMBERS} members.`);
      }
      const joined = addMember(current, input.name);
      issuedToken = joined.token;
      return joined.room;
    });

    return context.json(
      { data: { room: toRoomView(room, DEFAULT_ACTIVITY_LIMIT), me: input.name, token: issuedToken } },
      201
    );
  });

  app.get("/v1/rooms/:roomId", async (context) => {
    const { room, member } = await authenticate(context);
    const limit = parseLimit(context.req.query("limit"));
    return context.json({ data: { room: toRoomView(room, limit), me: member.name } });
  });

  // The read-only dashboard. Accepts a member token or the room's view key, so
  // people who do not code can follow the room from a link.
  app.get("/v1/rooms/:roomId/dashboard", async (context) => {
    enforceRateLimit(dashboardLimiter, `dashboard:${getClientAddress(context)}`);
    const { room, member } = await authenticateReader(context);
    return context.json({
      data: buildWebDashboard({
        room: toRoomView(room, DASHBOARD_ACTIVITY_LIMIT),
        me: member?.name ?? "",
        mode: "shared",
        here: "",
        isIgnored: isIgnoredOnServer,
      }),
    });
  });

  app.post("/v1/rooms/:roomId/view-link", async (context) => {
    const { room: authenticatedRoom, member, token } = await authenticate(context);
    enforceRateLimit(writeLimiter, `write:${authenticatedRoom.id}:${member.name}`);
    let viewKey = "";
    await store.update(authenticatedRoom.id, (current) => {
      requireOwnerInLatest(current, token, "Only the room owner can turn on the view link.");
      const rotated = rotateViewKey(current);
      viewKey = rotated.viewKey;
      return rotated.room;
    });
    return context.json({ data: { viewKey } });
  });

  app.delete("/v1/rooms/:roomId/view-link", async (context) => {
    const { room: authenticatedRoom, member, token } = await authenticate(context);
    enforceRateLimit(writeLimiter, `write:${authenticatedRoom.id}:${member.name}`);
    await store.update(authenticatedRoom.id, (current) => {
      requireOwnerInLatest(current, token, "Only the room owner can turn off the view link.");
      return disableViewKey(current);
    });
    return context.json({ data: { disabled: true } });
  });

  // View links open this page. The room id and key sit in the URL fragment,
  // which browsers never send, so they stay out of server and proxy logs.
  app.get("/view", (context) => withPageHeaders(context.html(PAGE_HTML)));
  app.get("/app.css", (context) =>
    withPageHeaders(context.body(PAGE_STYLES, 200, { "Content-Type": "text/css; charset=utf-8" }))
  );
  app.get("/app.js", (context) =>
    withPageHeaders(context.body(PAGE_SCRIPT, 200, { "Content-Type": "text/javascript; charset=utf-8" }))
  );
  app.get("/fonts/:file", (context) => pageFontResponse(context.req.path) ?? context.notFound());

  app.post("/v1/rooms/:roomId/activity", async (context) => {
    const { room: authenticatedRoom, member, token } = await authenticate(context);
    enforceRateLimit(writeLimiter, `write:${authenticatedRoom.id}:${member.name}`);
    const input = await parseBody(context, postActivityRequestSchema);

    let created: ReturnType<typeof appendActivity>["entry"] | undefined;
    await store.update(authenticatedRoom.id, (current) => {
      const writer = requireMemberInLatest(current, token);
      const result = appendActivity(current, writer.name, input);
      created = result.entry;
      return result.room;
    });
    return context.json({ data: { activity: created } }, 201);
  });

  app.post("/v1/rooms/:roomId/overlap", async (context) => {
    const { room, member } = await authenticate(context);
    const input = await parseBody(context, overlapRequestSchema);
    const overlaps = findOverlaps({
      activity: room.activity,
      files: input.files,
      member: member.name,
      session: input.session,
      sinceHours: input.sinceHours,
    });
    return context.json({ data: { overlaps } });
  });

  app.post("/v1/rooms/:roomId/members/me/token", async (context) => {
    const { room: authenticatedRoom, member, token } = await authenticate(context);
    enforceRateLimit(writeLimiter, `write:${authenticatedRoom.id}:${member.name}`);

    let issuedToken = "";
    await store.update(authenticatedRoom.id, (current) => {
      const caller = requireMemberInLatest(current, token);
      const rotated = rotateMemberToken(current, caller.name);
      issuedToken = rotated.token;
      return rotated.room;
    });
    return context.json({ data: { me: member.name, token: issuedToken } });
  });

  app.delete("/v1/rooms/:roomId/members/:memberName", async (context) => {
    const { room: authenticatedRoom, member, token } = await authenticate(context);
    enforceRateLimit(writeLimiter, `write:${authenticatedRoom.id}:${member.name}`);
    const parsedName = memberNameSchema.safeParse(context.req.param("memberName"));
    if (!parsedName.success) {
      throw new HttpError(404, "MEMBER_NOT_FOUND", "No member of this room has that name.");
    }
    const targetName = parsedName.data;

    const room = await store.update(authenticatedRoom.id, (current) => {
      const caller = requireMemberInLatest(current, token);
      const target = current.members.find((candidate) => candidate.name === targetName);
      if (!target) {
        throw new HttpError(404, "MEMBER_NOT_FOUND", "No member of this room has that name.");
      }
      if (target.role === "owner") {
        throw new HttpError(403, "FORBIDDEN", "The room owner cannot be removed.");
      }
      if (caller.role !== "owner" && caller.name !== target.name) {
        throw new HttpError(403, "FORBIDDEN", "Only the room owner can remove other members.");
      }
      return removeMember(current, target.name);
    });
    logger("info", "member removed", { requestId: context.get("requestId"), roomId: room.id });
    return context.json({ data: { room: toRoomView(room, DEFAULT_ACTIVITY_LIMIT) } });
  });

  app.post("/v1/rooms/:roomId/invite", async (context) => {
    const { room: authenticatedRoom, member, token } = await authenticate(context);
    enforceRateLimit(writeLimiter, `write:${authenticatedRoom.id}:${member.name}`);

    let inviteCode = "";
    await store.update(authenticatedRoom.id, (current) => {
      const caller = requireMemberInLatest(current, token);
      if (caller.role !== "owner") {
        throw new HttpError(403, "FORBIDDEN", "Only the room owner can rotate the invite code.");
      }
      const rotated = rotateInvite(current);
      inviteCode = rotated.inviteCode;
      return rotated.room;
    });
    return context.json({ data: { inviteCode } });
  });

  /** A member token or the view key. Members come back with their name; view key holders without one. */
  async function authenticateReader(context: AppContext): Promise<{ room: Room; member?: Member }> {
    const roomId = parseRoomId(context);
    const secret = bearerToken(context);
    if (!secret) {
      throw new HttpError(
        401,
        "AUTH_REQUIRED",
        "Send a member token or the view key as `Authorization: Bearer <key>`."
      );
    }
    const room = await store.get(roomId);
    const member = room ? findMemberByToken(room, secret) : undefined;
    if (room && (member || viewKeyIsValid(room, secret))) return { room, member };
    // Same answer for "no such room", "wrong key" and "view link turned off", so nothing can be probed.
    throw new HttpError(401, "INVALID_TOKEN", "This link or token does not open the room.");
  }

  async function authenticate(context: AppContext): Promise<{ room: Room; member: Member; token: string }> {
    const roomId = parseRoomId(context);
    const token = bearerToken(context);
    if (!token) {
      throw new HttpError(401, "AUTH_REQUIRED", "Send your member token as `Authorization: Bearer <token>`.");
    }
    const room = await store.get(roomId);
    // Same answer for "no such room" and "wrong token" so room ids cannot be probed.
    const member = room ? findMemberByToken(room, token) : undefined;
    if (!room || !member) {
      throw invalidTokenError();
    }
    return { room, member, token };
  }

  return app;
}

/**
 * Writes re-check the token against the state inside the lock, so a member
 * removed or a token rotated between authentication and the write cannot slip through.
 */
function requireMemberInLatest(room: Room, token: string): Member {
  const member = findMemberByToken(room, token);
  if (!member) throw invalidTokenError();
  return member;
}

function requireOwnerInLatest(room: Room, token: string, refusal: string): Member {
  const caller = requireMemberInLatest(room, token);
  if (caller.role !== "owner") throw new HttpError(403, "FORBIDDEN", refusal);
  return caller;
}

function bearerToken(context: AppContext): string {
  const header = context.req.header("authorization") ?? "";
  return header.startsWith("Bearer ") ? header.slice("Bearer ".length).trim() : "";
}

function withPageHeaders(response: Response): Response {
  for (const [name, value] of Object.entries(PAGE_SECURITY_HEADERS)) response.headers.set(name, value);
  return response;
}

function invalidTokenError(): HttpError {
  return new HttpError(401, "INVALID_TOKEN", "This token does not belong to a member of the room.");
}

function parseRoomId(context: AppContext): string {
  const parsed = roomIdSchema.safeParse(context.req.param("roomId"));
  if (!parsed.success) {
    throw new HttpError(404, "ROOM_NOT_FOUND", "No room exists with this id.");
  }
  return parsed.data;
}

async function parseBody<Schema extends z.ZodType>(context: AppContext, schema: Schema): Promise<z.output<Schema>> {
  const raw = await context.req.text();

  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    throw new HttpError(400, "INVALID_JSON", "Request body must be valid JSON.");
  }

  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    const details = parsed.error.issues.map((issue) => ({ path: issue.path.join("."), message: issue.message }));
    throw new HttpError(400, "INVALID_INPUT", "Some fields are missing or invalid.", details);
  }
  return parsed.data;
}

function parseLimit(raw: string | undefined): number {
  if (raw === undefined) return DEFAULT_ACTIVITY_LIMIT;
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > MAX_ACTIVITY_KEPT) {
    throw new HttpError(400, "INVALID_INPUT", `limit must be an integer between 1 and ${MAX_ACTIVITY_KEPT}.`);
  }
  return parsed;
}

function enforceRateLimit(limiter: RateLimiter, key: string): void {
  const retryAfterSeconds = limiter.hit(key);
  if (retryAfterSeconds !== null) {
    throw new HttpError(429, "RATE_LIMIT_EXCEEDED", `Too many requests. Retry in ${retryAfterSeconds}s.`, {
      retryAfterSeconds,
    });
  }
}

function errorResponse(
  context: AppContext,
  status: ContentfulStatusCode,
  code: ErrorCode,
  message: string,
  details?: unknown
): Response {
  const error = { code, message, requestId: context.get("requestId"), ...(details === undefined ? {} : { details }) };
  return context.json({ error }, status);
}
