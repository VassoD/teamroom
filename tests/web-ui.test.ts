import { describe, expect, it } from "vitest";
import type { Activity, RoomView } from "../src/core/types.js";
import { PAGE_SCRIPT } from "../src/web/page.js";
import { buildWebDashboard, type WebDashboard } from "../src/web/payload.js";
import { createUiApp } from "../src/web/server.js";

const NOW = new Date("2026-12-04T12:00:00.000Z");

function minutesAgo(minutes: number): string {
  return new Date(NOW.getTime() - minutes * 60_000).toISOString();
}

function entry(overrides: Partial<Activity>): Activity {
  return {
    id: crypto.randomUUID(),
    member: "alice",
    session: "app-auth-1287d7",
    kind: "wip",
    source: "hook",
    text: "Changing files.",
    files: [],
    createdAt: minutesAgo(1),
    ...overrides,
  };
}

function room(activity: Activity[]): RoomView {
  return {
    id: "room_AAAAAAAAAAAAAAAA",
    name: "app",
    members: [
      { name: "alice", role: "owner", joinedAt: minutesAgo(1000) },
      { name: "bob", role: "member", joinedAt: minutesAgo(1000) },
    ],
    activity,
    createdAt: minutesAgo(1000),
    updatedAt: minutesAgo(1),
  };
}

const OVERLAPPING_ROOM = room([
  entry({
    session: "app-auth-1287d7",
    branch: "feat/auth",
    files: ["src/user.ts", "README.md"],
    createdAt: minutesAgo(5),
  }),
  entry({
    session: "app-auth-1287d7",
    kind: "note",
    source: "agent",
    agent: "claude-code",
    text: "Renaming User to Account",
    files: ["src/user.ts"],
    createdAt: minutesAgo(4),
  }),
  entry({ member: "bob", session: "app-billing-6838b5", branch: "feat/billing", files: ["src/user.ts"] }),
]);

describe("buildWebDashboard", () => {
  const dashboard = buildWebDashboard({
    room: OVERLAPPING_ROOM,
    me: "alice",
    mode: "local",
    here: "app-auth-1287d7",
    now: NOW,
  });

  it("should name sessions by folder and mark the one the page was opened from", () => {
    expect(dashboard.sessions.map((session) => [session.label, session.isHere, session.isMine])).toEqual([
      ["app-auth", true, true],
      ["app-billing", false, false],
    ]);
  });

  it("should list the file two sessions are changing and flag it on each session", () => {
    expect(dashboard.sharedFiles).toEqual([
      { path: "src/user.ts", sessionKeys: ["alice/app-auth-1287d7", "bob/app-billing-6838b5"] },
    ]);
    const auth = dashboard.sessions[0];
    expect(auth?.files).toEqual([
      { path: "src/user.ts", shared: true },
      { path: "README.md", shared: false },
    ]);
  });

  it("should give agents their display name and say what each session is doing", () => {
    expect(dashboard.sessions[0]?.agent).toBe("Claude Code");
    expect(dashboard.sessions[0]?.doing).toBe("Renaming User to Account");
    expect(dashboard.sessions[1]?.agent).toBeUndefined();
  });

  it("should keep a session's plan next to its latest changes, and drop it once the work is done", () => {
    expect(dashboard.sessions[0]?.plan).toBe("Renaming User to Account");
    const done = buildWebDashboard({
      room: room([
        entry({ kind: "note", text: "Renaming User", files: ["src/user.ts"], createdAt: minutesAgo(9) }),
        entry({ files: [], text: "No pending changes on main.", createdAt: minutesAgo(2) }),
      ]),
      me: "alice",
      mode: "local",
      here: "x",
      now: NOW,
    });
    expect(done.sessions[0]?.plan).toBeUndefined();
  });

  it("should label history lines with the folder and fold repeats", () => {
    const repeated = buildWebDashboard({
      room: room([
        entry({ text: "Changing 3 files on main.", createdAt: minutesAgo(9) }),
        entry({ text: "Changing 3 files on main.", createdAt: minutesAgo(8) }),
      ]),
      me: "alice",
      mode: "shared",
      here: "elsewhere-aaaaaa",
      now: NOW,
    });
    expect(repeated.recent.map((line) => [line.sessionLabel, line.text, line.count])).toEqual([
      ["app-auth", "Changing 3 files on main.", 2],
    ]);
    expect(repeated.room).toEqual({ name: "app", mode: "shared", people: 2 });
  });
});

describe("createUiApp", () => {
  const dashboard: WebDashboard = buildWebDashboard({
    room: OVERLAPPING_ROOM,
    me: "alice",
    mode: "local",
    here: "x",
    now: NOW,
  });
  const app = createUiApp(async () => dashboard);

  it("should serve the dashboard data to a local page", async () => {
    const response = await app.request("http://127.0.0.1:4747/api/dashboard");
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ data: dashboard });
  });

  it("should refuse requests sent under another hostname, which is how DNS rebinding reaches local servers", async () => {
    const response = await app.request("http://evil.example:4747/api/dashboard");
    expect(response.status).toBe(403);
    expect(((await response.json()) as { error: { code: string } }).error.code).toBe("FORBIDDEN_HOST");
  });

  it("should accept localhost and the IPv6 loopback", async () => {
    expect((await app.request("http://localhost:4747/")).status).toBe(200);
    expect((await app.request("http://[::1]:4747/")).status).toBe(200);
  });

  it("should forbid scripts from anywhere but itself on every page", async () => {
    for (const path of ["/", "/app.js", "/app.css", "/api/dashboard"]) {
      const response = await app.request(`http://127.0.0.1:4747${path}`);
      expect(response.headers.get("content-security-policy"), path).toContain("script-src 'self'");
      expect(response.headers.get("x-content-type-options"), path).toBe("nosniff");
    }
  });

  it("should explain in plain words when the room cannot be read", async () => {
    const failing = createUiApp(async () => {
      throw new Error("Could not reach https://teamroom.example.");
    });
    const response = await failing.request("http://127.0.0.1:4747/api/dashboard");
    expect(response.status).toBe(502);
    expect(((await response.json()) as { error: { code: string } }).error.code).toBe("ROOM_UNREACHABLE");
  });
});

describe("page script", () => {
  it("should never turn room data into HTML", () => {
    expect(PAGE_SCRIPT).not.toMatch(/innerHTML|outerHTML|insertAdjacentHTML|document\.write/);
  });
});
