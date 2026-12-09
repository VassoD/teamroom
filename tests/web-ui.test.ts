import { describe, expect, it } from "vitest";
import type { Activity, RoomView } from "../src/core/types.js";
import { PAGE_FONTS } from "../src/web/fonts.js";
import { PAGE_SCRIPT, PAGE_STYLES } from "../src/web/page.js";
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
        entry({ text: "Changing 3 files on main.", files: ["a.ts", "b.ts", "c.ts"], createdAt: minutesAgo(9) }),
        entry({ text: "Changing 3 files on main.", files: ["a.ts", "b.ts", "c.ts"], createdAt: minutesAgo(8) }),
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

describe("buildWebDashboard for people who read it from a link", () => {
  const planned = buildWebDashboard({
    room: room([
      entry({ session: "newspulse-03986f", files: ["src/credits.ts"], createdAt: minutesAgo(3) }),
      entry({
        member: "bob",
        session: "newspulse-07837f",
        kind: "note",
        source: "agent",
        agent: "claude-code",
        text: "Holding off on credits until alice is done",
        files: ["src/credits.ts"],
        createdAt: minutesAgo(2),
      }),
    ]),
    me: "",
    mode: "shared",
    here: "x",
    now: NOW,
  });

  it("should name people, not folders, when each person works in one folder", () => {
    expect(planned.sessions.map((session) => [session.member, session.place])).toEqual([
      ["bob", undefined],
      ["alice", undefined],
    ]);
    const twoFolders = buildWebDashboard({
      room: room([
        entry({ session: "web-aaaaaa", files: ["a.ts"] }),
        entry({ session: "api-bbbbbb", files: ["b.ts"] }),
      ]),
      me: "alice",
      mode: "local",
      here: "x",
      now: NOW,
    });
    expect(twoFolders.sessions.map((session) => session.place).sort()).toEqual(["api", "web"]);
  });

  it("should see a collision coming when someone plans a file another person is changing", () => {
    expect(planned.sharedFiles).toEqual([]);
    expect(planned.plannedFiles).toEqual([
      { path: "src/credits.ts", plannedBy: ["bob/newspulse-07837f"], changingBy: ["alice/newspulse-03986f"] },
    ]);
  });

  it("should not show someone as waiting on a file they change themselves in another folder", () => {
    const ownWork = buildWebDashboard({
      room: room([
        entry({ member: "bob", session: "feature-bbbbbb", files: ["src/credits.ts"], createdAt: minutesAgo(9) }),
        entry({
          member: "bob",
          session: "main-cccccc",
          kind: "note",
          source: "agent",
          text: "Pull request 20 is up: credits now refund.",
          files: ["src/credits.ts"],
          createdAt: minutesAgo(5),
        }),
      ]),
      me: "",
      mode: "shared",
      here: "x",
      now: NOW,
    });
    expect(ownWork.plannedFiles).toEqual([]);
  });

  it("should still show someone else waiting on a file its owner both plans and changes", () => {
    const mixed = buildWebDashboard({
      room: room([
        entry({ member: "bob", session: "feature-bbbbbb", files: ["src/credits.ts"], createdAt: minutesAgo(9) }),
        entry({
          member: "bob",
          session: "main-cccccc",
          kind: "note",
          text: "Pull request 20 is up",
          files: ["src/credits.ts"],
          createdAt: minutesAgo(6),
        }),
        entry({
          member: "alice",
          session: "a-dddddd",
          kind: "note",
          text: "Refund credits",
          files: ["src/credits.ts"],
          createdAt: minutesAgo(5),
        }),
      ]),
      me: "",
      mode: "shared",
      here: "x",
      now: NOW,
    });
    expect(mixed.plannedFiles).toEqual([
      {
        path: "src/credits.ts",
        plannedBy: expect.arrayContaining(["alice/a-dddddd"]),
        changingBy: ["bob/feature-bbbbbb"],
      },
    ]);
  });

  it("should let a plan lapse once its work was done", () => {
    const done = buildWebDashboard({
      room: room([
        entry({ session: "a-aaaaaa", files: ["src/credits.ts"], createdAt: minutesAgo(9) }),
        entry({
          member: "bob",
          session: "b-bbbbbb",
          kind: "note",
          text: "Fix credits",
          files: ["src/credits.ts"],
          createdAt: minutesAgo(8),
        }),
        entry({ member: "bob", session: "b-bbbbbb", files: ["src/credits.ts"], createdAt: minutesAgo(7) }),
        entry({
          member: "bob",
          session: "b-bbbbbb",
          files: [],
          text: "No pending changes on main.",
          createdAt: minutesAgo(6),
        }),
      ]),
      me: "",
      mode: "shared",
      here: "x",
      now: NOW,
    });
    expect(done.plannedFiles).toEqual([]);
  });

  it("should keep the history to what someone did: no empty snapshots, no plan already on a card", () => {
    const busy = buildWebDashboard({
      room: room([
        entry({ files: [], text: "No pending changes on main.", createdAt: minutesAgo(9) }),
        entry({ kind: "note", text: "Old plan", files: [], createdAt: minutesAgo(8) }),
        entry({
          kind: "edit",
          source: "agent",
          agent: "claude-code",
          text: "Claude Code edited src/a.ts",
          files: ["src/a.ts"],
          createdAt: minutesAgo(7),
        }),
        entry({ kind: "note", text: "Current plan", files: ["src/a.ts"], createdAt: minutesAgo(6) }),
        entry({ files: ["src/a.ts"], text: "Changing 1 file on main.", createdAt: minutesAgo(5) }),
      ]),
      me: "alice",
      mode: "shared",
      here: "x",
      now: NOW,
    });
    expect(busy.sessions[0]?.plan).toBe("Current plan");
    expect(busy.recent.map((line) => [line.kind, line.files])).toEqual([
      ["wip", ["src/a.ts"]],
      ["edit", ["src/a.ts"]],
      ["note", []],
    ]);
  });
});

describe("buildWebDashboard for people who joined but have not started", () => {
  const quietRoom = room([entry({ session: "app-auth-1287d7", files: ["src/user.ts"] })]);

  it("should list someone in a shared room who has nothing on the page yet", () => {
    const shared = buildWebDashboard({ room: quietRoom, me: "alice", mode: "shared", here: "x", now: NOW });
    expect(shared.sessions.map((session) => session.member)).toEqual(["alice"]);
    expect(shared.notStarted).toEqual([{ member: "bob", joinedAt: minutesAgo(1000) }]);
  });

  it("should drop them once they show up with a session", () => {
    const started = buildWebDashboard({
      room: room([entry({}), entry({ member: "bob", session: "app-billing-6838b5", kind: "note", text: "Billing" })]),
      me: "alice",
      mode: "shared",
      here: "x",
      now: NOW,
    });
    expect(started.notStarted).toEqual([]);
  });

  it("should not call someone new once their work has aged off the page, since the history still shows it", () => {
    const wentQuiet = buildWebDashboard({
      room: room([
        entry({}),
        entry({
          member: "bob",
          session: "app-billing-6838b5",
          kind: "note",
          text: "Billing",
          createdAt: minutesAgo(5000),
        }),
      ]),
      me: "alice",
      mode: "shared",
      here: "x",
      now: NOW,
    });
    expect(wentQuiet.sessions.map((session) => session.member)).toEqual(["alice"]);
    expect(wentQuiet.notStarted).toEqual([]);
  });

  it("should still list someone whose only trace is an agent saying it is online", () => {
    const onlyPresence = buildWebDashboard({
      room: room([entry({}), entry({ member: "bob", session: "app-billing-6838b5", kind: "presence", files: [] })]),
      me: "alice",
      mode: "shared",
      here: "x",
      now: NOW,
    });
    expect(onlyPresence.notStarted.map((quiet) => quiet.member)).toEqual(["bob"]);
  });

  it("should list no one in local mode, where there is nobody to join", () => {
    const local = buildWebDashboard({ room: quietRoom, me: "alice", mode: "local", here: "x", now: NOW });
    expect(local.notStarted).toEqual([]);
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

  it("should serve the page's own fonts and their license, since the page may load fonts from nowhere else", async () => {
    const page = await app.request("http://127.0.0.1:4747/");
    expect(page.headers.get("content-security-policy")).toContain("font-src 'self'");
    for (const font of Object.keys(PAGE_FONTS)) {
      const response = await app.request(`http://127.0.0.1:4747${font}`);
      expect(response.status, font).toBe(200);
      expect(response.headers.get("content-type"), font).toBe("font/woff2");
      expect(response.headers.get("cache-control"), font).toContain("max-age");
      expect(PAGE_STYLES, font).toContain(`url("${font}")`);
    }
    const license = await app.request("http://127.0.0.1:4747/fonts/LICENSE.txt");
    expect(await license.text()).toContain("SIL Open Font License");
    expect((await app.request("http://127.0.0.1:4747/fonts/missing.woff2")).status).toBe(404);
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
