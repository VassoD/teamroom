import { AGENTS_MD_FILE, BLOCK_END, BLOCK_START } from "./agents-md.js";
import { CODEX_SNIPPET, MCP_SERVER_NAME, MCP_TARGETS } from "./mcp-config.js";

/**
 * Files `teamroom init` writes into. In a checkout where init ran but its
 * files were not committed yet, they differ from the base in every worktree,
 * and would show up as the same files being changed everywhere.
 */
const FORMAT_BY_FILE = new Map<string, "markdown" | "json" | "toml">([
  [AGENTS_MD_FILE, "markdown"],
  ...MCP_TARGETS.map((target) => [toRepoPath(target.file), target.format] as const),
]);

function toRepoPath(file: string): string {
  return file.split("\\").join("/");
}

export function isSetupFile(file: string): boolean {
  return FORMAT_BY_FILE.has(file);
}

/**
 * The file's content with what teamroom added taken out, so two versions can
 * be compared on what people wrote. Returns undefined when that cannot be
 * done safely (unknown file, broken JSON): the change then counts as real.
 */
export function withoutTeamroomSetup(file: string, content: string | undefined): string | undefined {
  const format = FORMAT_BY_FILE.get(file);
  if (!format) return undefined;
  const text = content ?? "";
  if (format === "markdown") return stripAgentsBlock(text);
  if (format === "toml") return text.replace(CODEX_SNIPPET, "").trimEnd();
  return stripJsonEntry(text);
}

/**
 * True when the working copy differs from the base only by what `teamroom init` wrote.
 * A deleted file is always a real change.
 */
export function isSetupOnlyChange(file: string, base: string | undefined, current: string | undefined): boolean {
  if (current === undefined) return false;
  const baseWithout = withoutTeamroomSetup(file, base);
  const currentWithout = withoutTeamroomSetup(file, current);
  return baseWithout !== undefined && currentWithout !== undefined && baseWithout === currentWithout;
}

function stripAgentsBlock(text: string): string {
  const start = text.indexOf(BLOCK_START);
  const end = text.indexOf(BLOCK_END, start);
  if (start === -1 || end === -1) return text.trimEnd();
  return `${text.slice(0, start).trimEnd()}${text.slice(end + BLOCK_END.length)}`.trimEnd();
}

function stripJsonEntry(text: string): string | undefined {
  if (text.trim() === "") return "{}";
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return undefined;
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return undefined;
  const { mcpServers, ...rest } = parsed as { mcpServers?: Record<string, unknown> };
  if (mcpServers === undefined || typeof mcpServers !== "object" || mcpServers === null) return JSON.stringify(rest);
  const { [MCP_SERVER_NAME]: _teamroom, ...otherServers } = mcpServers;
  return JSON.stringify(Object.keys(otherServers).length > 0 ? { ...rest, mcpServers: otherServers } : rest);
}
