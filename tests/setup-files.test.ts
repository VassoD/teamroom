import { execFile } from "node:child_process";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { installAgentsMd } from "../src/client/agents-md.js";
import { Git } from "../src/client/git.js";
import { hookBlock, installHooks } from "../src/client/hooks.js";
import { CODEX_SNIPPET, installMcpConfigs } from "../src/client/mcp-config.js";
import { isSetupOnlyChange } from "../src/client/setup-files.js";

const execFileAsync = promisify(execFile);

async function git(cwd: string, ...args: string[]): Promise<string> {
  const { stdout } = await execFileAsync(
    "git",
    ["-c", "user.name=Test", "-c", "user.email=test@example.com", "-c", "commit.gpgsign=false", ...args],
    { cwd }
  );
  return stdout.trim();
}

const BLOCK = "<!-- teamroom:start -->\n## Parallel agents (teamroom)\n...\n<!-- teamroom:end -->";

describe("isSetupOnlyChange", () => {
  it("should treat an AGENTS.md that only gained teamroom's block as setup", () => {
    expect(isSetupOnlyChange("AGENTS.md", "# Rules\n- i18n: en, el\n", `# Rules\n- i18n: en, el\n\n${BLOCK}\n`)).toBe(
      true
    );
    expect(isSetupOnlyChange("AGENTS.md", undefined, `${BLOCK}\n`)).toBe(true);
  });

  it("should count a real edit to AGENTS.md even when the block is there too", () => {
    expect(
      isSetupOnlyChange("AGENTS.md", "# Rules\n- i18n: en, el, fr\n", `# Rules\n- i18n: en, el\n\n${BLOCK}\n`)
    ).toBe(false);
  });

  it("should treat MCP configs that only gained the teamroom server as setup", () => {
    const teamroom = { command: "teamroom", args: ["mcp"] };
    expect(isSetupOnlyChange(".mcp.json", undefined, JSON.stringify({ mcpServers: { teamroom } }))).toBe(true);
    const before = JSON.stringify({ mcpServers: { linear: { url: "x" } } });
    const after = JSON.stringify({ mcpServers: { linear: { url: "x" }, teamroom } });
    expect(isSetupOnlyChange(".mcp.json", before, after)).toBe(true);
    expect(isSetupOnlyChange(".cursor/mcp.json", undefined, JSON.stringify({ mcpServers: { teamroom } }))).toBe(true);
  });

  it("should count a change to another MCP server as real", () => {
    const before = JSON.stringify({ mcpServers: { linear: { url: "x" } } });
    const after = JSON.stringify({ mcpServers: { linear: { url: "y" }, teamroom: { command: "teamroom" } } });
    expect(isSetupOnlyChange(".mcp.json", before, after)).toBe(false);
  });

  it("should treat a Codex config that only gained the teamroom table as setup", () => {
    expect(isSetupOnlyChange(".codex/config.toml", undefined, `${CODEX_SNIPPET}\n`)).toBe(true);
    expect(isSetupOnlyChange(".codex/config.toml", 'model = "o3"\n', `model = "o3"\n\n${CODEX_SNIPPET}\n`)).toBe(true);
    expect(isSetupOnlyChange(".codex/config.toml", 'model = "o3"\n', `model = "o4"\n\n${CODEX_SNIPPET}\n`)).toBe(false);
  });

  it("should count a deleted file, broken JSON and any other file as real changes", () => {
    expect(isSetupOnlyChange("AGENTS.md", `${BLOCK}\n`, undefined)).toBe(false);
    expect(isSetupOnlyChange(".mcp.json", undefined, "{ not json")).toBe(false);
    expect(isSetupOnlyChange("README.md", "a", "a")).toBe(false);
  });

  it("should treat teamroom's block in a hook inside the repo's hooks folder as setup", () => {
    const layout = { hooksDir: ".githooks" };
    const ownHook = `#!/bin/sh\n${hookBlock()}\n`;
    const repoHook = "#!/bin/sh\nnpm run lint-staged\n";
    expect(isSetupOnlyChange(".githooks/post-commit", undefined, ownHook, layout)).toBe(true);
    expect(isSetupOnlyChange(".githooks/post-merge", repoHook, `${repoHook}\n${hookBlock()}\n`, layout)).toBe(true);
  });

  it("should count a real hook edit, a hook-named file elsewhere and an unknown hooks folder as work", () => {
    const layout = { hooksDir: ".githooks" };
    const before = "#!/bin/sh\nnpm run lint-staged\n";
    const after = `#!/bin/sh\nnpm test\n\n${hookBlock()}\n`;
    expect(isSetupOnlyChange(".githooks/post-commit", before, after, layout)).toBe(false);
    expect(isSetupOnlyChange(".githooks/pre-commit", undefined, `#!/bin/sh\n${hookBlock()}\n`, layout)).toBe(false);
    expect(isSetupOnlyChange("scripts/post-commit", undefined, `#!/bin/sh\n${hookBlock()}\n`, layout)).toBe(false);
    expect(isSetupOnlyChange(".githooks/post-commit", undefined, `#!/bin/sh\n${hookBlock()}\n`)).toBe(false);
  });
});

describe("working state after `teamroom init` in a worktree, before its files are committed", () => {
  let repo: string;

  beforeEach(async () => {
    repo = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "teamroom-setup-")));
    await git(repo, "init", "--quiet", "-b", "main");
    await fs.writeFile(path.join(repo, "AGENTS.md"), "# Rules\n- i18n: en, el, fr\n");
    await fs.mkdir(path.join(repo, ".codex"));
    await fs.writeFile(path.join(repo, ".codex", "config.toml"), 'model = "o3"\n');
    await fs.writeFile(path.join(repo, "credits.ts"), "export const credits = 1;\n");
    await git(repo, "add", ".");
    await git(repo, "commit", "--quiet", "-m", "initial");
    await installAgentsMd(repo);
    await installMcpConfigs(repo, ["codex"]);
  });

  afterEach(async () => {
    await fs.rm(repo, { recursive: true, force: true });
  });

  it("should not list the files init wrote as work", async () => {
    expect((await new Git(repo).workingState()).files).toEqual([]);
  });

  it("should still list real work next to them, including a real edit to AGENTS.md", async () => {
    const agentsMd = path.join(repo, "AGENTS.md");
    await fs.writeFile(agentsMd, (await fs.readFile(agentsMd, "utf8")).replace("en, el, fr", "en, el"));
    await fs.writeFile(path.join(repo, "credits.ts"), "export const credits = 2;\n");
    expect((await new Git(repo).workingState()).files).toEqual(["AGENTS.md", "credits.ts"]);
  });
});

describe("working state when core.hooksPath puts git's hooks inside the repo", () => {
  let repo: string;
  const hooksDir = (): string => path.join(repo, ".githooks");

  beforeEach(async () => {
    repo = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "teamroom-hookspath-")));
    await git(repo, "init", "--quiet", "-b", "main");
    await fs.mkdir(hooksDir());
    await fs.writeFile(path.join(hooksDir(), "post-merge"), "#!/bin/sh\nnpm install\n");
    await fs.writeFile(path.join(repo, "app.ts"), "export const app = 1;\n");
    await git(repo, "add", ".");
    await git(repo, "commit", "--quiet", "-m", "initial");
    await git(repo, "config", "core.hooksPath", ".githooks");
    await installHooks(hooksDir());
  });

  afterEach(async () => {
    await fs.rm(repo, { recursive: true, force: true });
  });

  it("should not list the hooks teamroom installed there as work", async () => {
    expect((await new Git(repo).workingState()).files).toEqual([]);
  });

  it("should not list them from a subfolder either", async () => {
    await fs.mkdir(path.join(repo, "src"));
    expect((await new Git(path.join(repo, "src")).workingState()).files).toEqual([]);
  });

  it("should still list a real edit to one of the repo's hooks, and other work", async () => {
    const postMerge = path.join(hooksDir(), "post-merge");
    await fs.writeFile(postMerge, (await fs.readFile(postMerge, "utf8")).replace("npm install", "npm ci"));
    await fs.writeFile(path.join(repo, "app.ts"), "export const app = 2;\n");
    expect((await new Git(repo).workingState()).files).toEqual([".githooks/post-merge", "app.ts"]);
  });
});
