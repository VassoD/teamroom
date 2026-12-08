import { execFile } from "node:child_process";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AgentHookEvent } from "../src/client/agent-events.js";
import { handleAgentHook } from "../src/client/agent-hooks.js";
import { LOCAL_ROOM_ID, localStoreDir } from "../src/client/backend.js";
import { CLAUDE_AGENT_ID, claudeHooks } from "../src/client/claude-hook.js";
import { Git } from "../src/client/git.js";
import {
  checkOverlap,
  openWorkspace,
  postNote,
  refreshOtherWorktrees,
  reportWork,
  type Workspace,
} from "../src/client/workspace.js";
import { OVERLAP_RULE } from "../src/core/overlap-rule.js";
import { buildDashboard } from "../src/dashboard/model.js";
import { AutoReporter } from "../src/mcp/auto-report.js";

const execFileAsync = promisify(execFile);

async function handleClaudeHook(event: Omit<AgentHookEvent, "agent">, workspace: Workspace): Promise<string> {
  return handleAgentHook(claudeHooks, { ...event, agent: CLAUDE_AGENT_ID }, workspace);
}

async function git(cwd: string, ...args: string[]): Promise<string> {
  const { stdout } = await execFileAsync(
    "git",
    ["-c", "user.name=Test", "-c", "user.email=test@example.com", "-c", "commit.gpgsign=false", ...args],
    { cwd }
  );
  return stdout.trim();
}

/** A fixed member name, and no TEAMROOM_* variables from the developer's shell. */
const ENV: NodeJS.ProcessEnv = { TEAMROOM_MEMBER: "ada" };

interface PreToolUseOutput {
  hookSpecificOutput: { hookEventName: string; permissionDecision: string; permissionDecisionReason: string };
}

interface SessionStartOutput {
  hookSpecificOutput: { hookEventName: string; additionalContext: string };
}

describe("local mode: parallel agents in two worktrees, no server", () => {
  let tempDir: string;
  let worktreeA: Workspace;
  let worktreeB: Workspace;

  beforeAll(async () => {
    tempDir = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "teamroom-local-")));
    const mainRepo = path.join(tempDir, "repo");
    await fs.mkdir(path.join(mainRepo, "src"), { recursive: true });
    await git(mainRepo, "init", "--quiet", "-b", "main");
    await fs.writeFile(path.join(mainRepo, "src", "auth.ts"), "export const auth = 1;\n");
    await fs.writeFile(path.join(mainRepo, "src", "user.ts"), "export const user = 1;\n");
    await fs.writeFile(path.join(mainRepo, "package-lock.json"), "{}\n");
    await git(mainRepo, "add", ".");
    await git(mainRepo, "commit", "--quiet", "-m", "initial");
    await git(mainRepo, "worktree", "add", "--quiet", "-b", "feature-a", path.join(tempDir, "a"));
    await git(mainRepo, "worktree", "add", "--quiet", "-b", "feature-b", path.join(tempDir, "b"));

    worktreeA = await openWorkspace(path.join(tempDir, "a"), { env: ENV });
    worktreeB = await openWorkspace(path.join(tempDir, "b"), { env: ENV });
  });

  afterAll(async () => {
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  it("should run in local mode with one store shared by both worktrees", () => {
    expect(worktreeA.mode).toBe("local");
    expect(worktreeA.commonDir).toBe(worktreeB.commonDir);
    expect(worktreeA.session).not.toBe(worktreeB.session);
  });

  it("should warn one worktree about uncommitted work in the other", async () => {
    await fs.writeFile(path.join(worktreeA.repoRoot, "src", "auth.ts"), "export const auth = 2;\n");
    await reportWork(worktreeA, { source: "agent", agent: "codex" });

    const check = await checkOverlap(worktreeB, { files: ["src/auth.ts"] });

    expect(check.overlaps).toEqual([
      {
        file: "src/auth.ts",
        touchedBy: [expect.objectContaining({ member: "ada", session: worktreeA.session, agent: "codex" })],
      },
    ]);
    const stored = path.join(localStoreDir(worktreeA.commonDir), `${LOCAL_ROOM_ID}.json`);
    await expect(fs.access(stored)).resolves.toBeUndefined();
  });

  it("should never report overlap on lockfiles", async () => {
    await fs.writeFile(path.join(worktreeA.repoRoot, "package-lock.json"), '{"changed":true}\n');
    await reportWork(worktreeA, { source: "hook" });

    const check = await checkOverlap(worktreeB, { files: ["package-lock.json"] });

    expect(check).toEqual({ files: [], overlaps: [] });
  });

  it("should pause a Claude edit once per overlap, then let the retry through", async () => {
    const file = path.join(worktreeB.repoRoot, "src", "auth.ts");
    const pre = { event: "PreToolUse", sessionId: "claude-1", file } as const;

    const first = JSON.parse(await handleClaudeHook(pre, worktreeB)) as PreToolUseOutput;
    const retry = await handleClaudeHook(pre, worktreeB);
    const otherSession = await handleClaudeHook({ ...pre, sessionId: "claude-2" }, worktreeB);

    expect(first.hookSpecificOutput.permissionDecision).toBe("deny");
    expect(first.hookSpecificOutput.permissionDecisionReason).toContain("src/auth.ts");
    expect(first.hookSpecificOutput.permissionDecisionReason).toContain(worktreeA.session);
    for (const line of OVERLAP_RULE) expect(first.hookSpecificOutput.permissionDecisionReason).toContain(line);
    expect(retry).toBe("");
    expect(otherSession).not.toBe("");
  });

  it("should not pause again while the other session keeps editing, only when it posts a new plan", async () => {
    const file = path.join(worktreeB.repoRoot, "src", "auth.ts");
    const pre = { event: "PreToolUse", sessionId: "claude-1", file } as const;

    await handleClaudeHook(
      { ...pre, file: path.join(worktreeA.repoRoot, "src", "auth.ts"), event: "PostToolUse" },
      worktreeA
    );
    const afterMoreEdits = await handleClaudeHook(pre, worktreeB);
    await postNote(worktreeA, { text: "Moving auth to sessions", files: ["src/auth.ts"], source: "agent" });
    const afterNewPlan = JSON.parse(await handleClaudeHook(pre, worktreeB)) as PreToolUseOutput;

    expect(afterMoreEdits).toBe("");
    expect(afterNewPlan.hookSpecificOutput.permissionDecision).toBe("deny");
    expect(afterNewPlan.hookSpecificOutput.permissionDecisionReason).toContain("Moving auth to sessions");
  });

  it("should let edits to files nobody else is changing through silently", async () => {
    const file = path.join(worktreeB.repoRoot, "src", "user.ts");

    expect(await handleClaudeHook({ event: "PreToolUse", sessionId: "claude-1", file }, worktreeB)).toBe("");
  });

  it("should brief a new Claude session on what the other worktree is changing", async () => {
    const output = JSON.parse(await handleClaudeHook({ event: "SessionStart", sessionId: "claude-3" }, worktreeB)) as
      | SessionStartOutput
      | undefined;
    const context = output?.hookSpecificOutput.additionalContext ?? "";

    expect(output?.hookSpecificOutput.hookEventName).toBe("SessionStart");
    expect(context).toContain(worktreeA.session);
    expect(context).toContain("src/auth.ts");
    expect(context).not.toContain("package-lock.json");
    expect(context).toContain("teamroom_post_note");
  });

  it("should share each Claude edit as it happens", async () => {
    const file = path.join(worktreeB.repoRoot, "src", "user.ts");
    await handleClaudeHook({ event: "PostToolUse", sessionId: "claude-1", file }, worktreeB);

    const check = await checkOverlap(worktreeA, { files: ["src/user.ts"] });

    expect(check.overlaps[0]?.touchedBy).toEqual([
      expect.objectContaining({ kind: "edit", agent: "claude-code", session: worktreeB.session }),
    ]);
  });

  it("should let the MCP server of any agent report changes and raise one heads-up per new overlap", async () => {
    const reporter = new AutoReporter(async () => worktreeB, { agent: "mistral-vibe" });
    await fs.writeFile(path.join(worktreeB.repoRoot, "src", "auth.ts"), "export const auth = 3;\n");

    await reporter.tick();
    const headsUp = reporter.takeHeadsUp();
    await reporter.tick();

    expect(headsUp).toContain("Heads up");
    expect(headsUp).toContain("src/auth.ts");
    for (const line of OVERLAP_RULE) expect(headsUp).toContain(line);
    expect(reporter.takeHeadsUp()).toBeUndefined();
    const seenFromA = await checkOverlap(worktreeA, { files: ["src/auth.ts"] });
    expect(seenFromA.overlaps[0]?.touchedBy).toEqual([
      expect.objectContaining({ session: worktreeB.session, agent: "mistral-vibe", kind: "wip" }),
    ]);
  });

  it("should count two agent tabs in the same checkout as two running agents", async () => {
    const firstTab = new AutoReporter(async () => worktreeA, { agent: "claude-code", instance: "tab-one" });
    const secondTab = new AutoReporter(async () => worktreeA, { agent: "claude-code", instance: "tab-two" });

    await Promise.all([firstTab.tick(), secondTab.tick()]);
    const { room, me } = await worktreeA.backend.getRoom(1000);
    const session = buildDashboard(room, me)
      .members.flatMap((member) => member.sessions)
      .find((candidate) => candidate.session === worktreeA.session);

    expect(session?.activeAgents.filter((agent) => agent === "claude-code")).toHaveLength(2);
    expect(room.activity.filter((entry) => entry.kind === "presence" && entry.instance === "tab-one")).toHaveLength(1);
  });

  it("should not lose writes when many hooks fire at once from both worktrees", async () => {
    const before = (await worktreeA.backend.getRoom(1000)).room.activity.length;
    const writes = Array.from({ length: 20 }, (_, index) =>
      (index % 2 === 0 ? worktreeA : worktreeB).backend.postActivity({
        kind: "note",
        source: "agent",
        text: `note ${index}`,
      })
    );

    await Promise.all(writes);

    expect((await worktreeA.backend.getRoom(1000)).room.activity.length).toBe(before + 20);
  });

  it("should stop warning about a worktree once it is removed", async () => {
    const removedRoot = path.join(tempDir, "c");
    await git(path.join(tempDir, "repo"), "worktree", "add", "--quiet", "-b", "feature-c", removedRoot);
    const removed = await openWorkspace(removedRoot, { env: ENV });
    await fs.writeFile(path.join(removedRoot, "src", "billing.ts"), "export const billing = 1;\n");
    await reportWork(removed, { source: "hook" });
    const sessionsInFile = async (): Promise<Array<string | undefined>> =>
      (await checkOverlap(worktreeB, { files: ["src/billing.ts"] })).overlaps.flatMap((overlap) =>
        overlap.touchedBy.map((touch) => touch.session)
      );
    expect(await sessionsInFile()).toEqual([removed.session]);

    await git(path.join(tempDir, "repo"), "worktree", "remove", "--force", removedRoot);

    expect(await sessionsInFile()).toEqual([]);
  });

  it("should leave a removed worktree off the dashboard", async () => {
    const removedRoot = path.join(tempDir, "d");
    await git(path.join(tempDir, "repo"), "worktree", "add", "--quiet", "-b", "feature-d", removedRoot);
    const removed = await openWorkspace(removedRoot, { env: ENV });
    await fs.writeFile(path.join(removedRoot, "src", "invoices.ts"), "export const invoices = 1;\n");
    await reportWork(removed, { source: "hook" });
    const dashboardSessions = async (): Promise<string[]> => {
      const { room, me } = await worktreeB.backend.getRoom(1000);
      return buildDashboard(room, me).members.flatMap((member) =>
        member.sessions.flatMap((session) => (session.session ? [session.session] : []))
      );
    };
    expect(await dashboardSessions()).toContain(removed.session);

    await git(path.join(tempDir, "repo"), "worktree", "remove", "--force", removedRoot);

    const after = await dashboardSessions();
    expect(after).not.toContain(removed.session);
    expect(after).toContain(worktreeB.session);
  });
});

describe("working state", () => {
  let tempDir: string;

  beforeAll(async () => {
    tempDir = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "teamroom-rename-")));
  });

  afterAll(async () => {
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  it("should list both paths of a renamed file, so edits to the old path still overlap", async () => {
    await git(tempDir, "init", "--quiet", "-b", "main");
    await fs.writeFile(path.join(tempDir, "old.ts"), "export const value = 1;\n");
    await git(tempDir, "add", ".");
    await git(tempDir, "commit", "--quiet", "-m", "initial");
    await git(tempDir, "checkout", "--quiet", "-b", "rename");
    await git(tempDir, "mv", "old.ts", "new.ts");
    await git(tempDir, "commit", "--quiet", "-m", "rename");

    const state = await new Git(tempDir).workingState();

    expect(state.files).toEqual(["new.ts", "old.ts"]);
  });

  it("should stop listing a branch's files once it is squash-merged into main", async () => {
    const repo = path.join(tempDir, "squash");
    await fs.mkdir(repo);
    await git(repo, "init", "--quiet", "-b", "main");
    await fs.writeFile(path.join(repo, "auth.ts"), "export const auth = 1;\n");
    await git(repo, "add", ".");
    await git(repo, "commit", "--quiet", "-m", "initial");
    await git(repo, "checkout", "--quiet", "-b", "feature");
    await fs.writeFile(path.join(repo, "auth.ts"), "export const auth = 2;\n");
    await git(repo, "commit", "--quiet", "-am", "change auth");
    expect((await new Git(repo).workingState()).files).toEqual(["auth.ts"]);

    await git(repo, "checkout", "--quiet", "main");
    await git(repo, "merge", "--quiet", "--squash", "feature");
    await git(repo, "commit", "--quiet", "-m", "squash feature");
    await git(repo, "checkout", "--quiet", "feature");

    expect((await new Git(repo).workingState()).files).toEqual([]);
  });

  describe("after a squash merge that main changed again", () => {
    let repo: string;

    beforeAll(async () => {
      repo = path.join(tempDir, "squash-then-main");
      await fs.mkdir(repo);
      await git(repo, "init", "--quiet", "-b", "main");
      await fs.writeFile(path.join(repo, "auth.ts"), "export const auth = 1;\n");
      await fs.writeFile(path.join(repo, "old.ts"), "export const old = 1;\n");
      await git(repo, "add", ".");
      await git(repo, "commit", "--quiet", "-m", "initial");
      await git(repo, "checkout", "--quiet", "-b", "feature");
      await fs.writeFile(path.join(repo, "auth.ts"), "export const auth = 2;\n");
      await git(repo, "rm", "--quiet", "old.ts");
      await git(repo, "commit", "--quiet", "-am", "change auth, drop old");
      await git(repo, "checkout", "--quiet", "main");
      await git(repo, "merge", "--quiet", "--squash", "feature");
      await git(repo, "commit", "--quiet", "-m", "squash feature");
      await fs.writeFile(path.join(repo, "auth.ts"), "export const auth = 3;\n");
      await fs.writeFile(path.join(repo, "old.ts"), "export const old = 2;\n");
      await git(repo, "add", ".");
      await git(repo, "commit", "--quiet", "-m", "next pull request changes auth and brings old back");
      await git(repo, "checkout", "--quiet", "feature");
    });

    it("should not list the branch's files, even though they now differ from main", async () => {
      expect((await new Git(repo).workingState()).files).toEqual([]);
    });

    it("should list a merged file again once it is edited, committed or not", async () => {
      await fs.writeFile(path.join(repo, "auth.ts"), "export const auth = 4;\n");
      expect((await new Git(repo).workingState()).files).toEqual(["auth.ts"]);

      await git(repo, "commit", "--quiet", "-am", "more auth work after the merge");
      expect((await new Git(repo).workingState()).files).toEqual(["auth.ts"]);
    });
  });
});

describe("refreshing other worktrees after a merge", () => {
  let tempDir: string;
  let mainRepo: string;
  let main: Workspace;
  let merged: Workspace;
  let ongoing: Workspace;

  const latestFiles = async (session: string): Promise<string[] | undefined> =>
    (await main.backend.getRoom(1000)).room.activity
      .filter((entry) => entry.kind === "wip" && entry.session === session)
      .at(-1)?.files;

  beforeAll(async () => {
    tempDir = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "teamroom-refresh-")));
    mainRepo = path.join(tempDir, "repo");
    await fs.mkdir(mainRepo);
    await git(mainRepo, "init", "--quiet", "-b", "main");
    await fs.writeFile(path.join(mainRepo, "auth.ts"), "export const auth = 1;\n");
    await git(mainRepo, "add", ".");
    await git(mainRepo, "commit", "--quiet", "-m", "initial");
    await git(mainRepo, "worktree", "add", "--quiet", "-b", "merged", path.join(tempDir, "merged"));
    await git(mainRepo, "worktree", "add", "--quiet", "-b", "ongoing", path.join(tempDir, "ongoing"));
    main = await openWorkspace(mainRepo, { env: ENV });
    merged = await openWorkspace(path.join(tempDir, "merged"), { env: ENV });
    ongoing = await openWorkspace(path.join(tempDir, "ongoing"), { env: ENV });

    await fs.writeFile(path.join(tempDir, "merged", "auth.ts"), "export const auth = 2;\n");
    await git(path.join(tempDir, "merged"), "commit", "--quiet", "-am", "change auth");
    await reportWork(merged, { source: "hook" });
    await fs.writeFile(path.join(tempDir, "ongoing", "billing.ts"), "export const billing = 1;\n");
    await reportWork(ongoing, { source: "hook" });
  });

  afterAll(async () => {
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  it("should leave other worktrees alone while nothing of theirs is merged", async () => {
    expect(await refreshOtherWorktrees(main, ENV)).toEqual([]);
    expect(await latestFiles(merged.session)).toEqual(["auth.ts"]);
  });

  it("should clear a worktree's files once its branch is merged in another checkout", async () => {
    await git(mainRepo, "merge", "--quiet", "--squash", "merged");
    await git(mainRepo, "commit", "--quiet", "-m", "squash merged");

    expect(await refreshOtherWorktrees(main, ENV)).toEqual([merged.session]);
    expect(await latestFiles(merged.session)).toEqual([]);
    expect(await latestFiles(ongoing.session)).toEqual(["billing.ts"]);
  });

  it("should not post again when nothing changed since the last refresh", async () => {
    expect(await refreshOtherWorktrees(main, ENV)).toEqual([]);
  });

  it("should not report new work for another worktree, only merged work", async () => {
    await fs.writeFile(path.join(tempDir, "ongoing", "invoice.ts"), "export const invoice = 1;\n");
    expect(await refreshOtherWorktrees(main, ENV)).toEqual([]);
    expect(await latestFiles(ongoing.session)).toEqual(["billing.ts"]);
  });
});

describe("fetching the default branch from a git hook", () => {
  let tempDir: string;
  let remote: string;
  let clone: string;
  let other: string;

  beforeAll(async () => {
    tempDir = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "teamroom-fetch-")));
    remote = path.join(tempDir, "remote.git");
    clone = path.join(tempDir, "clone");
    other = path.join(tempDir, "other");
    await git(tempDir, "init", "--quiet", "--bare", "-b", "main", remote);
    await git(tempDir, "clone", "--quiet", remote, other);
    await fs.writeFile(path.join(other, "auth.ts"), "export const auth = 1;\n");
    await git(other, "add", ".");
    await git(other, "commit", "--quiet", "-m", "initial");
    await git(other, "push", "--quiet", "origin", "main");
    await git(tempDir, "clone", "--quiet", remote, clone);
  });

  afterAll(async () => {
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  it("should bring origin/main up to date, then wait a few minutes before fetching again", async () => {
    await fs.writeFile(path.join(other, "auth.ts"), "export const auth = 2;\n");
    await git(other, "commit", "--quiet", "-am", "merged on the remote");
    await git(other, "push", "--quiet", "origin", "main");
    const pushed = await git(other, "rev-parse", "HEAD");
    const cloneGit = new Git(clone);

    expect(await cloneGit.fetchDefaultBranch()).toBe(true);
    expect(await git(clone, "rev-parse", "origin/main")).toBe(pushed);
    expect(await cloneGit.fetchDefaultBranch()).toBe(false);
    expect(await cloneGit.fetchDefaultBranch(undefined, Date.now() + 10 * 60_000)).toBe(true);
  });

  it("should not fetch a repo whose default branch has no remote", async () => {
    const local = path.join(tempDir, "local");
    await fs.mkdir(local);
    await git(local, "init", "--quiet", "-b", "main");
    await fs.writeFile(path.join(local, "a.ts"), "export const a = 1;\n");
    await git(local, "add", ".");
    await git(local, "commit", "--quiet", "-m", "initial");
    const calls: string[][] = [];
    const fetch = async (args: string[]): Promise<{ stdout: string; exitCode: number }> => {
      calls.push(args);
      return { stdout: "", exitCode: 0 };
    };

    expect(await new Git(local).fetchDefaultBranch(fetch)).toBe(false);
    expect(calls).toEqual([]);
  });
});
