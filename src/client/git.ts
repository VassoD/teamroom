import { execFile, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { GitError } from "./errors.js";
import { isSetupFile, isSetupOnlyChange, mayBeHookFile, type SetupLayout } from "./setup-files.js";

const execFileAsync = promisify(execFile);

const GIT_TIMEOUT_MS = 10_000;
const FETCH_TIMEOUT_MS = 20_000;
/** A checkout fetched this recently is fresh enough: hooks fire often, and each fetch is a network call. */
const FETCH_MIN_INTERVAL_MS = 5 * 60_000;
const GIT_MAX_BUFFER_BYTES = 16 * 1024 * 1024;
const SESSION_HASH_LENGTH = 6;
const SESSION_PREFIX_MAX_LENGTH = 60;
const DEFAULT_BRANCH_CANDIDATES = ["origin/main", "origin/master", "main", "master"];
const WORKTREE_LINE_PREFIX = "worktree ";
/** Stands for "the file does not exist": git writes a deleted file's blob as all zeros. */
const DELETED_BLOB = "deleted";
const ZERO_BLOB_PATTERN = /^0+$/;

export interface GitResult {
  stdout: string;
  exitCode: number;
}

export type GitRunner = (args: string[], cwd: string) => Promise<GitResult>;

export const runGit: GitRunner = async (args, cwd) => {
  try {
    const { stdout } = await execFileAsync("git", args, {
      cwd,
      timeout: GIT_TIMEOUT_MS,
      maxBuffer: GIT_MAX_BUFFER_BYTES,
      encoding: "utf8",
    });
    return { stdout, exitCode: 0 };
  } catch (error) {
    const failure = error as NodeJS.ErrnoException & { code?: unknown; stdout?: string };
    if (failure.code === "ENOENT") throw new GitError("git is not installed or not on PATH.", { cause: error });
    if (typeof failure.code === "number") return { stdout: failure.stdout ?? "", exitCode: failure.code };
    throw new GitError(`git ${args[0] ?? ""} failed: ${failure.message}`, { cause: error });
  }
};

/**
 * Runs a fetch that can never stop to ask for a password: no terminal prompt,
 * and in its own session, so ssh has no terminal to ask on. A fetch that needs
 * one simply fails.
 */
export const runQuietFetch: GitRunner = (args, cwd) =>
  new Promise((resolve) => {
    const child = spawn("git", args, {
      cwd,
      detached: true,
      stdio: ["ignore", "ignore", "ignore"],
      env: { ...process.env, GIT_TERMINAL_PROMPT: "0" },
    });
    const timer = setTimeout(() => child.kill(), FETCH_TIMEOUT_MS);
    const finish = (exitCode: number): void => {
      clearTimeout(timer);
      resolve({ stdout: "", exitCode });
    };
    child.on("error", () => finish(1));
    child.on("close", (code) => finish(code ?? 1));
  });

export interface WorkingState {
  branch?: string;
  commit?: string;
  /** The ref the changes are measured against, such as origin/main. */
  baseRef?: string;
  /** Files changed on this branch plus uncommitted and untracked files, relative to the repo root. */
  files: string[];
}

export class Git {
  constructor(
    private readonly cwd: string,
    private readonly run: GitRunner = runGit
  ) {}

  async repoRoot(): Promise<string> {
    return this.required(["rev-parse", "--show-toplevel"], "This is not a git repository.");
  }

  /** Shared by every worktree of the repo, so one config serves them all. */
  async commonDir(): Promise<string> {
    const dir = await this.required(["rev-parse", "--git-common-dir"], "This is not a git repository.");
    return path.resolve(this.cwd, dir);
  }

  async hooksDir(): Promise<string> {
    const dir = await this.required(["rev-parse", "--git-path", "hooks"], "This is not a git repository.");
    return path.resolve(this.cwd, dir);
  }

  /** The `core.hooksPath` setting, set when a tool such as husky moves git's hooks folder. */
  async hooksPathSetting(): Promise<string | undefined> {
    return (await this.optional(["config", "--get", "core.hooksPath"])) || undefined;
  }

  async userName(): Promise<string | undefined> {
    return (await this.optional(["config", "user.name"])) || undefined;
  }

  async currentBranch(): Promise<string | undefined> {
    const branch = await this.optional(["symbolic-ref", "--quiet", "--short", "HEAD"]);
    return branch || undefined;
  }

  async headCommit(): Promise<string | undefined> {
    return (await this.optional(["rev-parse", "--verify", "--quiet", "HEAD"])) || undefined;
  }

  /**
   * Brings the default branch up to date from its remote, so work merged on
   * GitHub stops counting even before anyone pulls. At most once every few
   * minutes per checkout, and only for a remote-tracking default branch such
   * as origin/main. Returns true when it fetched.
   */
  async fetchDefaultBranch(fetch: GitRunner = runQuietFetch, now = Date.now()): Promise<boolean> {
    const [baseRef, remotes, fetchHead] = await Promise.all([
      this.defaultBranchRef(),
      this.optional(["remote"]),
      this.optional(["rev-parse", "--git-path", "FETCH_HEAD"]),
    ]);
    const remote = remotes.split("\n").find((name) => name && baseRef?.startsWith(`${name}/`));
    if (!baseRef || !remote) return false;
    if (fetchHead) {
      const lastFetch = await fs.stat(path.resolve(this.cwd, fetchHead)).catch(() => undefined);
      if (lastFetch && now - lastFetch.mtimeMs < FETCH_MIN_INTERVAL_MS) return false;
    }
    const branch = baseRef.slice(remote.length + 1);
    const result = await fetch(["fetch", "--quiet", "--no-tags", remote, branch], this.cwd);
    return result.exitCode === 0;
  }

  async defaultBranchRef(): Promise<string | undefined> {
    const originHead = await this.optional(["symbolic-ref", "--quiet", "--short", "refs/remotes/origin/HEAD"]);
    const candidates = originHead ? [originHead, ...DEFAULT_BRANCH_CANDIDATES] : DEFAULT_BRANCH_CANDIDATES;
    for (const candidate of candidates) {
      const exists = await this.run(["rev-parse", "--verify", "--quiet", `${candidate}^{commit}`], this.cwd);
      if (exists.exitCode === 0) return candidate;
    }
    return undefined;
  }

  /**
   * Everything this checkout would bring to the default branch: commits since
   * the merge-base, staged and unstaged edits, and untracked files.
   *
   * A file changed since the merge-base only counts while it still differs
   * from the default branch. A squash merge leaves the merge-base where it was,
   * so without that check a merged branch would keep reporting its files.
   */
  async workingState(): Promise<WorkingState> {
    const [branch, commit, baseRef] = await Promise.all([
      this.currentBranch(),
      this.headCommit(),
      this.defaultBranchRef(),
    ]);
    const mergeBase = baseRef && commit ? await this.optional(["merge-base", "HEAD", baseRef]) : "";
    // Paths must be relative to the repo root whatever the cwd or diff.relative setting.
    // --no-renames lists both sides of a rename: someone editing the old path must hear about it.
    const diffBase = ["diff", "--name-only", "--no-relative", "--no-renames", "-z"];

    const [changedSinceMergeBase, differsFromBase, staged, untracked] = await Promise.all([
      commit ? this.lines([...diffBase, mergeBase || "HEAD"]) : Promise.resolve([]),
      mergeBase && baseRef ? this.lines([...diffBase, baseRef]) : Promise.resolve(undefined),
      this.lines([...diffBase, "--cached"]),
      this.lines(["ls-files", "--others", "--exclude-standard", "--full-name", "-z"]),
    ]);
    const stillDifferent = differsFromBase && new Set(differsFromBase);
    const changed = stillDifferent
      ? changedSinceMergeBase.filter((file) => stillDifferent.has(file))
      : changedSinceMergeBase;
    const merged =
      mergeBase && baseRef && changed.length > 0 ? await this.landedOnBase(changed, mergeBase, baseRef) : new Set();
    const unmerged = changed.filter((file) => !merged.has(file));
    const candidates = [...new Set([...unmerged, ...staged, ...untracked])].sort();
    const setupOnly = await this.setupOnlyChanges(candidates, commit ? mergeBase || "HEAD" : undefined);
    const files = candidates.filter((file) => !setupOnly.has(file));
    return { branch, commit, baseRef: mergeBase ? baseRef : undefined, files };
  }

  /**
   * Files whose committed version on this branch already reached the default
   * branch after the merge-base, typically through a squash merge. Main may
   * have changed them again since, so they differ from it, yet this branch
   * brings nothing new to them. Files with uncommitted edits always count.
   */
  private async landedOnBase(files: string[], mergeBase: string, baseRef: string): Promise<Set<string>> {
    const dirty = new Set(await this.lines(["diff", "--name-only", "--no-relative", "--no-renames", "-z", "HEAD"]));
    const committedOnly = files.filter((file) => !dirty.has(file));
    if (committedOnly.length === 0) return new Set();
    const [onBranch, onBase] = await Promise.all([
      this.lines(["--literal-pathspecs", "ls-tree", "-z", "HEAD", "--", ...committedOnly]),
      this.lines([
        "--literal-pathspecs",
        "log",
        "--raw",
        "--no-abbrev",
        "--no-renames",
        "-z",
        "--format=",
        `${mergeBase}..${baseRef}`,
        "--",
        ...committedOnly,
      ]),
    ]);
    const branchBlobs = new Map(committedOnly.map((file) => [file, DELETED_BLOB]));
    for (const entry of onBranch) {
      const tab = entry.indexOf("\t");
      const blob = entry.slice(0, tab).split(" ")[2];
      if (tab > 0 && blob) branchBlobs.set(entry.slice(tab + 1), blob);
    }
    const baseBlobs = new Map<string, Set<string>>();
    for (let index = 0; index < onBase.length - 1; index++) {
      const meta = onBase[index]?.trim() ?? "";
      if (!meta.startsWith(":")) continue;
      const file = onBase[index + 1] ?? "";
      const blob = meta.split(" ")[3];
      if (blob) baseBlobs.set(file, (baseBlobs.get(file) ?? new Set()).add(blobOrDeleted(blob)));
      index++;
    }
    return new Set(committedOnly.filter((file) => baseBlobs.get(file)?.has(branchBlobs.get(file) ?? "")));
  }

  /**
   * Files whose only difference from `base` is what `teamroom init` wrote, such
   * as its block in AGENTS.md. They are setup, not work, so they never count as overlap.
   */
  private async setupOnlyChanges(files: string[], base: string | undefined): Promise<Set<string>> {
    const possible = files.filter((file) => isSetupFile(file) || mayBeHookFile(file));
    if (possible.length === 0) return new Set();
    const root = await this.repoRoot();
    const layout: SetupLayout = possible.some(mayBeHookFile) ? { hooksDir: await this.hooksDirInCheckout(root) } : {};
    const candidates = possible.filter((file) => isSetupFile(file, layout));
    const results = await Promise.all(
      candidates.map(async (file) => {
        const [baseContent, currentContent] = await Promise.all([
          base ? this.contentAt(base, file) : Promise.resolve(undefined),
          fs.readFile(path.join(root, file), "utf8").catch(() => undefined),
        ]);
        return isSetupOnlyChange(file, baseContent, currentContent, layout) ? file : undefined;
      })
    );
    return new Set(results.filter((file): file is string => file !== undefined));
  }

  /**
   * Git's hooks folder relative to the repo root, in forward slashes, when
   * `core.hooksPath` puts it inside the checkout. Undefined when it lives elsewhere, such as `.git/hooks`.
   */
  private async hooksDirInCheckout(root: string): Promise<string | undefined> {
    const result = await this.run(["rev-parse", "--git-path", "hooks"], root);
    const dir = result.stdout.trim();
    if (result.exitCode !== 0 || dir === "") return undefined;
    const relative = path.relative(root, path.resolve(root, dir));
    if (relative === "" || relative.startsWith("..") || path.isAbsolute(relative)) return undefined;
    const inCheckout = relative.split(path.sep).join("/");
    return inCheckout === ".git" || inCheckout.startsWith(".git/") ? undefined : inCheckout;
  }

  /** The file as committed at `revision`, or undefined when it did not exist there. */
  private async contentAt(revision: string, file: string): Promise<string | undefined> {
    const result = await this.run(["show", `${revision}:${file}`], this.cwd);
    return result.exitCode === 0 ? result.stdout : undefined;
  }

  /**
   * Roots of the worktrees of this repo whose directory still exists, or
   * undefined when git cannot tell, so callers can fall back to trusting every session.
   */
  async liveWorktreeRoots(): Promise<string[] | undefined> {
    const result = await this.run(["worktree", "list", "--porcelain"], this.cwd);
    if (result.exitCode !== 0) return undefined;
    return result.stdout
      .split(/\n\s*\n/)
      .map((block) => block.split("\n"))
      .filter((lines) => !lines.some((line) => line === "bare" || line.startsWith("prunable")))
      .map((lines) => lines.find((line) => line.startsWith(WORKTREE_LINE_PREFIX))?.slice(WORKTREE_LINE_PREFIX.length))
      .filter((root): root is string => Boolean(root));
  }

  private async lines(args: string[]): Promise<string[]> {
    const result = await this.run(args, this.cwd);
    if (result.exitCode !== 0) return [];
    return result.stdout.split("\0").filter((line) => line.length > 0);
  }

  private async optional(args: string[]): Promise<string> {
    const result = await this.run(args, this.cwd);
    return result.exitCode === 0 ? result.stdout.trim() : "";
  }

  private async required(args: string[], message: string): Promise<string> {
    const result = await this.run(args, this.cwd);
    const value = result.stdout.trim();
    if (result.exitCode !== 0 || !value) throw new GitError(message);
    return value;
  }
}

function blobOrDeleted(blob: string): string {
  return ZERO_BLOB_PATTERN.test(blob) ? DELETED_BLOB : blob;
}

/**
 * Identifies one checkout of one member, so two agents in two worktrees of the
 * same person still warn each other. Readable prefix, hashed suffix for uniqueness.
 */
export function sessionForRepoRoot(repoRoot: string): string {
  const readable =
    path
      .basename(repoRoot)
      .replace(/[^A-Za-z0-9._-]/g, "-")
      .slice(0, SESSION_PREFIX_MAX_LENGTH) || "repo";
  const suffix = createHash("sha256").update(repoRoot).digest("hex").slice(0, SESSION_HASH_LENGTH);
  return `${readable}-${suffix}`;
}

/** Matches ids made by `sessionForRepoRoot`, as opposed to ones set by hand with TEAMROOM_SESSION. */
export const DERIVED_SESSION_PATTERN = new RegExp(`-[0-9a-f]{${SESSION_HASH_LENGTH}}$`);

/**
 * Display names for session ids: `app-auth-1287d7` reads as `app-auth`. The
 * hash stays on every id whose short name another id shares, such as two
 * checkouts both called `web` in different folders.
 */
export function readableSessionNames(sessionIds: Iterable<string>): Map<string, string> {
  const idsByShortName = new Map<string, Set<string>>();
  for (const id of sessionIds) {
    const shortName = id.replace(DERIVED_SESSION_PATTERN, "") || id;
    idsByShortName.set(shortName, (idsByShortName.get(shortName) ?? new Set()).add(id));
  }
  const names = new Map<string, string>();
  for (const [shortName, ids] of idsByShortName) {
    for (const id of ids) names.set(id, ids.size === 1 ? shortName : id);
  }
  return names;
}
