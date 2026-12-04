/**
 * - `wip`: a snapshot of every file a session has changed but not merged yet. A newer
 *   snapshot from the same session replaces the older one.
 * - `commit`: files changed by one commit.
 * - `note`: free text, optionally about files ("about to refactor auth/").
 * - `edit`: files one coding agent just edited, reported by the agent's own hook.
 * - `presence`: a running agent saying it is still there. A newer one from the same
 *   agent instance replaces the older one, so heartbeats never pile up.
 */
export type ActivityKind = "wip" | "commit" | "note" | "edit" | "presence";

/** Who produced an activity entry: a person at the CLI, the git hook, or a coding agent via MCP. */
export type ActivitySource = "human" | "hook" | "agent";

export type MemberRole = "owner" | "member";

export interface Member {
  name: string;
  role: MemberRole;
  tokenHash: string;
  joinedAt: string;
}

export interface Activity {
  id: string;
  member: string;
  /** One member can run several sessions at once, typically one per worktree or agent. */
  session?: string;
  kind: ActivityKind;
  source: ActivitySource;
  /** Which coding agent posted it, such as `claude-code` or `codex`. Only set when `source` is `agent`. */
  agent?: string;
  /** One running copy of that agent, such as one Claude Code tab, so two tabs count as two agents. */
  instance?: string;
  text: string;
  branch?: string;
  commit?: string;
  files: string[];
  createdAt: string;
}

export interface Room {
  id: string;
  name: string;
  inviteHash: string;
  /** Hash of the read-only view key, when the owner has turned on a view link. */
  viewKeyHash?: string;
  members: Member[];
  activity: Activity[];
  createdAt: string;
  updatedAt: string;
}

export interface MemberView {
  name: string;
  role: MemberRole;
  joinedAt: string;
}

/** Room shape safe to return to clients: no token or invite hashes. */
export interface RoomView {
  id: string;
  name: string;
  members: MemberView[];
  activity: Activity[];
  createdAt: string;
  updatedAt: string;
}

export interface OverlapTouch {
  member: string;
  session?: string;
  agent?: string;
  kind: ActivityKind;
  text: string;
  branch?: string;
  commit?: string;
  at: string;
  /** The session's latest note about this file, when the latest touch is something else. */
  plan?: string;
}

export interface FileOverlap {
  file: string;
  touchedBy: OverlapTouch[];
}
