import { beforeEach, describe, expect, it } from "vitest";
import { formatViewLink } from "../src/client/invite-link.js";
import { createApp } from "../src/server/app.js";
import { MemoryRoomStore } from "../src/store/memory-store.js";
import type { WebDashboard } from "../src/web/payload.js";

type App = ReturnType<typeof createApp>;

interface Envelope {
  data?: Record<string, unknown>;
  error?: { code: string; message: string };
}

async function call(
  app: App,
  method: string,
  path: string,
  options: { token?: string; body?: unknown } = {}
): Promise<{ status: number; json: Envelope }> {
  const headers: Record<string, string> = {};
  if (options.body !== undefined) headers["content-type"] = "application/json";
  if (options.token) headers.authorization = `Bearer ${options.token}`;
  const response = await app.request(path, {
    method,
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  return { status: response.status, json: (await response.json()) as Envelope };
}

interface Setup {
  app: App;
  roomId: string;
  ownerToken: string;
  memberToken: string;
}

async function setUpRoom(): Promise<Setup> {
  const app = createApp({ store: new MemoryRoomStore() });
  const created = await call(app, "POST", "/v1/rooms", { body: { name: "Core", member: "ada" } });
  const data = created.json.data as { room: { id: string }; inviteCode: string; token: string };
  const joined = await call(app, "POST", `/v1/rooms/${data.room.id}/members`, {
    body: { name: "bo", inviteCode: data.inviteCode },
  });
  const memberToken = (joined.json.data as { token: string }).token;
  await call(app, "POST", `/v1/rooms/${data.room.id}/activity`, {
    token: data.token,
    body: {
      kind: "wip",
      text: "Changing 2 files on feat/auth.",
      files: ["src/user.ts", "package-lock.json"],
      session: "web-aaaaaa",
      branch: "feat/auth",
    },
  });
  await call(app, "POST", `/v1/rooms/${data.room.id}/activity`, {
    token: memberToken,
    body: {
      kind: "wip",
      text: "Changing 2 files on feat/billing.",
      files: ["src/user.ts", "package-lock.json"],
      session: "api-bbbbbb",
      branch: "feat/billing",
    },
  });
  return { app, roomId: data.room.id, ownerToken: data.token, memberToken };
}

describe("view links", () => {
  let setup: Setup;

  beforeEach(async () => {
    setup = await setUpRoom();
  });

  async function turnOn(): Promise<string> {
    const response = await call(setup.app, "POST", `/v1/rooms/${setup.roomId}/view-link`, { token: setup.ownerToken });
    expect(response.status).toBe(200);
    return (response.json.data as { viewKey: string }).viewKey;
  }

  function dashboard(key: string): Promise<{ status: number; json: Envelope }> {
    return call(setup.app, "GET", `/v1/rooms/${setup.roomId}/dashboard`, { token: key });
  }

  it("should let anyone holding the view key read the dashboard", async () => {
    const viewKey = await turnOn();
    const response = await dashboard(viewKey);
    expect(response.status).toBe(200);
    const data = response.json.data as unknown as WebDashboard;
    expect(data.me).toBe("");
    expect(data.sessions.map((session) => [session.member, session.label])).toEqual([
      ["bo", "api"],
      ["ada", "web"],
    ]);
  });

  it("should leave lockfiles out of overlaps, as every repo does by default", async () => {
    const data = (await dashboard(await turnOn())).json.data as unknown as WebDashboard;
    expect(data.sharedFiles.map((file) => file.path)).toEqual(["src/user.ts"]);
  });

  it("should never let the view key write to the room", async () => {
    const viewKey = await turnOn();
    const write = await call(setup.app, "POST", `/v1/rooms/${setup.roomId}/activity`, {
      token: viewKey,
      body: { kind: "note", text: "pretending to be someone", files: [] },
    });
    expect(write.status).toBe(401);
    const read = await call(setup.app, "GET", `/v1/rooms/${setup.roomId}`, { token: viewKey });
    expect(read.status).toBe(401);
  });

  it("should stop the old key when the owner makes a new link", async () => {
    const first = await turnOn();
    const second = await turnOn();
    expect((await dashboard(first)).status).toBe(401);
    expect((await dashboard(second)).status).toBe(200);
  });

  it("should stop every key when the owner turns the link off", async () => {
    const viewKey = await turnOn();
    const off = await call(setup.app, "DELETE", `/v1/rooms/${setup.roomId}/view-link`, { token: setup.ownerToken });
    expect(off.status).toBe(200);
    expect((await dashboard(viewKey)).status).toBe(401);
  });

  it("should refuse to read before any link is turned on, with the same answer as a wrong key", async () => {
    const response = await dashboard("trv_guess");
    expect(response.status).toBe(401);
    expect(response.json.error?.code).toBe("INVALID_TOKEN");
  });

  it("should let only the owner turn the link on or off", async () => {
    const on = await call(setup.app, "POST", `/v1/rooms/${setup.roomId}/view-link`, { token: setup.memberToken });
    expect(on.status).toBe(403);
    const off = await call(setup.app, "DELETE", `/v1/rooms/${setup.roomId}/view-link`, { token: setup.memberToken });
    expect(off.status).toBe(403);
  });

  it("should also open the dashboard with a member token, naming the member", async () => {
    const response = await dashboard(setup.memberToken);
    expect((response.json.data as unknown as WebDashboard).me).toBe("bo");
  });

  it("should limit how often one address reads the dashboard", async () => {
    const app = createApp({
      store: new MemoryRoomStore(),
      rateLimits: { dashboardRead: { limit: 1, windowMs: 60_000 } },
    });
    await call(app, "GET", "/v1/rooms/room_AAAAAAAAAAAAAAAA/dashboard", { token: "trv_x" });
    const second = await call(app, "GET", "/v1/rooms/room_AAAAAAAAAAAAAAAA/dashboard", { token: "trv_x" });
    expect(second.status).toBe(429);
  });
});

describe("hosted view page", () => {
  it("should serve the page and its assets with a strict content security policy", async () => {
    const app = createApp({ store: new MemoryRoomStore() });
    for (const path of ["/view", "/app.js", "/app.css", "/fonts/unbounded.woff2"]) {
      const response = await app.request(path);
      expect(response.status, path).toBe(200);
      expect(response.headers.get("content-security-policy"), path).toContain("script-src 'self'");
      expect(response.headers.get("referrer-policy"), path).toBe("no-referrer");
    }
  });
});

describe("formatViewLink", () => {
  it("should put the room and key after the #, so they never reach server logs", () => {
    const link = formatViewLink({
      server: "https://teamroom.example/",
      roomId: "room_AAAAAAAAAAAAAAAA",
      viewKey: "trv_abc",
    });
    expect(link).toBe("https://teamroom.example/view#room=room_AAAAAAAAAAAAAAAA&key=trv_abc");
  });
});
