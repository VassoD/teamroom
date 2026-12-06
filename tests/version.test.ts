import { describe, expect, it } from "vitest";
import { decideHook } from "../src/client/agent-events.js";
import type { RoomBackend } from "../src/client/backend.js";
import type { Workspace } from "../src/client/workspace.js";
import type { RoomView } from "../src/core/types.js";
import { isOlderVersion } from "../src/version.js";

describe("isOlderVersion", () => {
  it.each([
    ["0.2.0", "0.3.0"],
    ["0.9.0", "0.10.0"],
    ["0.8.9", "0.9.0"],
    ["1.2.3", "2.0.0"],
    ["0.3.0-beta.1", "0.3.0"],
    ["v0.2.0", "0.2.1"],
  ])("should treat %s as older than %s", (installed, other) => {
    expect(isOlderVersion(installed, other)).toBe(true);
  });

  it.each([
    ["0.3.0", "0.3.0"],
    ["0.3.0", "0.2.9"],
    ["0.10.0", "0.9.0"],
    ["0.3.0", "0.3.0-beta.1"],
    ["0.3.0", "not a version"],
    ["garbage", "0.3.0"],
  ])("should not treat %s as older than %s", (installed, other) => {
    expect(isOlderVersion(installed, other)).toBe(false);
  });
});

describe("session briefing version notice", () => {
  const emptyRoom = { activity: [], members: [] } as unknown as RoomView;

  function workspaceWith(serverVersion?: () => Promise<string>): Workspace {
    const backend: RoomBackend = {
      mode: "shared",
      getRoom: async () => ({ room: emptyRoom, me: "ada" }),
      postActivity: async () => {
        throw new Error("not used");
      },
      findOverlaps: async () => [],
      ...(serverVersion ? { serverVersion } : {}),
    };
    return { backend, member: "ada", session: "main", isIgnored: () => false } as unknown as Workspace;
  }

  async function briefing(workspace: Workspace, installed: string): Promise<string> {
    const decision = await decideHook({ event: "SessionStart", agent: "claude-code" }, workspace, installed);
    return decision.type === "context" ? decision.text : "";
  }

  it("should tell the user to update when the server runs a newer teamroom", async () => {
    const text = await briefing(
      workspaceWith(async () => "0.4.0"),
      "0.3.0"
    );

    expect(text).toContain("their teamroom 0.3.0 is older than the 0.4.0 the room server runs");
    expect(text).toContain("npm install --global teamroom@latest");
  });

  it("should say nothing about versions when the installed one is current", async () => {
    const text = await briefing(
      workspaceWith(async () => "0.4.0"),
      "0.4.0"
    );

    expect(text).not.toContain("older than");
  });

  it("should still brief the session when the server does not report its version", async () => {
    const text = await briefing(
      workspaceWith(async () => {
        throw new Error("404");
      }),
      "0.3.0"
    );

    expect(text).toContain("teamroom is on in this repo");
    expect(text).not.toContain("older than");
  });

  it("should say nothing about versions in local mode", async () => {
    const text = await briefing(workspaceWith(), "0.3.0");

    expect(text).not.toContain("older than");
  });
});
