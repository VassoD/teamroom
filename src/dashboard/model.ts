import { readableSessionNames } from "../client/git.js";
import { AGENT_PRESENCE_TTL_MS, agentLabel } from "../core/agents.js";
import { normalizePath } from "../core/overlap.js";
import type { Activity, MemberRole, RoomView } from "../core/types.js";

const MINUTE_MS = 60_000;
/** A session that posted within this window counts as working right now. */
export const ACTIVE_WINDOW_MS = 15 * MINUTE_MS;
/** Sessions silent for longer than this are left off the dashboard. */
export const VISIBLE_WINDOW_MS = 72 * 60 * MINUTE_MS;

export type SessionState = "active" | "idle";

export interface AgentEdit {
  file: string;
  agent: string;
  at: string;
}

export interface SessionSummary {
  key: string;
  member: string;
  /** Checkout name, such as `web-3f2a1c`. Missing for entries posted without one. */
  session?: string;
  /** What people see for the checkout, such as `web`, or `web-3f2a1c` when two checkouts are called `web`. */
  label: string;
  state: SessionState;
  /** True when a coding agent posted from this session. */
  hasAgent: boolean;
  /** Agent ids seen in this session, most recent first, such as `claude-code`. */
  agents: string[];
  /**
   * One agent id per running agent, so two Claude Code tabs give
   * `["claude-code", "claude-code"]`. An agent counts while it sends heartbeats
   * or has posted within the active window.
   */
  activeAgents: string[];
  /** Files an agent's own hook reported editing, newest first, one entry per file. */
  edits: AgentEdit[];
  branch?: string;
  /** Files in the latest snapshot, plus files agents edited since then. */
  files: string[];
  /** What the session last said or did, in one line. */
  doing: string;
  /** The session's latest shared plan, while it has changes in progress. */
  plan?: string;
  /** The activity entry `doing` comes from. */
  doingId: string;
  lastSeen: string;
}

export interface MemberSummary {
  name: string;
  role: MemberRole;
  isMe: boolean;
  sessions: SessionSummary[];
  activeAgents: number;
}

export interface HotFile {
  file: string;
  /** Session keys currently changing this file. Always two or more. */
  sessions: string[];
  members: string[];
}

/** Files that the same set of sessions are all changing: one overlap to talk about. */
export interface OverlapGroup {
  /** Stable id built from the session keys. */
  key: string;
  /** Session keys involved, the viewer's first, then the most recently active. */
  sessions: string[];
  files: string[];
}

/** One line of recent activity, standing for `count` identical entries in a row. */
export interface RecentEntry {
  entry: Activity;
  count: number;
}

export interface Dashboard {
  roomName: string;
  me: string;
  members: MemberSummary[];
  totals: {
    members: number;
    activeSessions: number;
    activeAgents: number;
    /** Active agents by display name, such as { "Claude Code": 2, Codex: 1 }. */
    activeAgentsByLabel: Record<string, number>;
  };
  hotFiles: HotFile[];
  /** Overlaps involving the viewer first, then the ones touching the most files. */
  overlaps: OverlapGroup[];
}

export function sessionKey(member: string, session: string | undefined): string {
  return `${member}/${session ?? "default"}`;
}

/**
 * Turns the raw activity log into who is doing what, per member and per
 * session. Ignored files (lockfiles and the like) are left out of the picture.
 */
export function buildDashboard(
  room: RoomView,
  me: string,
  now = new Date(),
  isIgnored: (file: string) => boolean = () => false
): Dashboard {
  const nowMs = now.getTime();
  const byKey = new Map<string, Activity[]>();
  for (const entry of room.activity) {
    const key = sessionKey(entry.member, entry.session);
    byKey.set(key, [...(byKey.get(key) ?? []), entry]);
  }

  const sessions: SessionSummary[] = [];
  for (const [key, entries] of byKey) {
    const ordered = [...entries].sort((first, second) => first.createdAt.localeCompare(second.createdAt));
    const latest = ordered.at(-1);
    if (!latest) continue;
    const age = nowMs - Date.parse(latest.createdAt);
    if (Number.isNaN(age) || age > VISIBLE_WINDOW_MS) continue;

    const latestSnapshot = ordered.filter((entry) => entry.kind === "wip").at(-1);
    const snapshotAt = latestSnapshot?.createdAt ?? "";
    const latestSaid = ordered.filter((entry) => entry.kind === "note" || entry.kind === "edit").at(-1);
    const latestWork = ordered.filter((entry) => entry.kind !== "presence").at(-1) ?? latest;
    const describing = latestSaid && latestSaid.createdAt >= snapshotAt ? latestSaid : latestWork;
    const latestPlan = ordered.filter((entry) => entry.kind === "note").at(-1);

    const agentLastSeen = new Map<string, number>();
    for (const entry of ordered) {
      if (entry.source !== "agent") continue;
      agentLastSeen.set(entry.agent ?? UNKNOWN_AGENT, Date.parse(entry.createdAt));
    }
    const agents = [...agentLastSeen.entries()].sort((first, second) => second[1] - first[1]).map(([agent]) => agent);

    const workedAt = lastWorkedAt(ordered) ?? latest.createdAt;
    const workAge = nowMs - Date.parse(workedAt);

    const edits = latestEditPerFile(ordered);
    const editedSinceSnapshot = edits.filter((edit) => edit.at >= snapshotAt).map((edit) => edit.file);
    const files = [...new Set([...(latestSnapshot?.files ?? []).map(normalizePath), ...editedSinceSnapshot])].filter(
      (file) => !isIgnored(file)
    );

    sessions.push({
      key,
      member: latest.member,
      session: latest.session,
      label: latest.session ?? NO_SESSION_LABEL,
      state: workAge <= ACTIVE_WINDOW_MS ? "active" : "idle",
      hasAgent: agents.length > 0,
      agents,
      activeAgents: runningAgents(ordered, nowMs),
      edits,
      branch: latest.branch ?? latestSnapshot?.branch,
      files,
      doing: describing.text,
      // Once the work is done and its files are gone, the plan is history.
      plan: files.length > 0 ? latestPlan?.text : undefined,
      doingId: describing.id,
      lastSeen: workedAt,
    });
  }

  const labels = readableSessionNames(sessions.flatMap((session) => (session.session ? [session.session] : [])));
  for (const session of sessions) {
    if (session.session) session.label = labels.get(session.session) ?? session.session;
  }

  const newestFirst = (first: SessionSummary, second: SessionSummary): number =>
    second.lastSeen.localeCompare(first.lastSeen);

  const members: MemberSummary[] = room.members
    .map((member) => {
      const own = sessions.filter((session) => session.member === member.name).sort(newestFirst);
      return {
        name: member.name,
        role: member.role,
        isMe: member.name === me,
        sessions: own,
        activeAgents: own.reduce((count, session) => count + session.activeAgents.length, 0),
      };
    })
    // Me first, then whoever was active most recently, then members with no activity.
    .sort((first, second) => {
      if (first.isMe !== second.isMe) return first.isMe ? -1 : 1;
      const firstSeen = first.sessions[0]?.lastSeen ?? "";
      const secondSeen = second.sessions[0]?.lastSeen ?? "";
      return secondSeen.localeCompare(firstSeen) || first.name.localeCompare(second.name);
    });

  const activeAgentsByLabel: Record<string, number> = {};
  for (const agent of sessions.flatMap((session) => session.activeAgents)) {
    const label = agentLabel(agent === UNKNOWN_AGENT ? undefined : agent);
    activeAgentsByLabel[label] = (activeAgentsByLabel[label] ?? 0) + 1;
  }

  const hotFiles = findHotFiles(sessions);
  return {
    roomName: room.name,
    me,
    members,
    totals: {
      members: room.members.length,
      activeSessions: sessions.filter((session) => session.state === "active").length,
      activeAgents: sessions.reduce((count, session) => count + session.activeAgents.length, 0),
      activeAgentsByLabel,
    },
    hotFiles,
    overlaps: groupOverlaps(hotFiles, sessions, me),
  };
}

export const NO_SESSION_LABEL = "no session";

/**
 * Folds runs of the same message from the same checkout into one line, so a
 * session that reports "Changing 3 files" on every commit shows up once.
 */
export function collapseRepeats(newestFirst: Activity[]): RecentEntry[] {
  const collapsed: RecentEntry[] = [];
  for (const entry of newestFirst) {
    const previous = collapsed.at(-1);
    if (previous && isRepeat(previous.entry, entry)) previous.count += 1;
    else collapsed.push({ entry, count: 1 });
  }
  return collapsed;
}

function isRepeat(first: Activity, second: Activity): boolean {
  return (
    first.member === second.member &&
    first.session === second.session &&
    first.kind === second.kind &&
    first.text === second.text &&
    first.source === second.source &&
    first.agent === second.agent
  );
}

/** Stands in for agents that connected without sending a client name. */
export const UNKNOWN_AGENT = "agent";

/** Display name for an agent id as stored on a session. */
export function sessionAgentLabel(agent: string): string {
  return agentLabel(agent === UNKNOWN_AGENT ? undefined : agent);
}

/**
 * Counts each running copy of an agent. Entries from the same instance are
 * one agent. Entries without an instance (Claude Code's edit hook, older
 * installs) only count when no instance of that agent is known, since they
 * most likely come from one of those instances.
 */
function runningAgents(ordered: Activity[], nowMs: number): string[] {
  const aliveUntil = new Map<string, { agent: string; instance?: string; until: number }>();
  for (const entry of ordered) {
    if (entry.source !== "agent") continue;
    const agent = entry.agent ?? UNKNOWN_AGENT;
    const key = `${agent}\u0000${entry.instance ?? ""}`;
    const ttl = entry.kind === "presence" ? AGENT_PRESENCE_TTL_MS : ACTIVE_WINDOW_MS;
    const until = Date.parse(entry.createdAt) + ttl;
    const previous = aliveUntil.get(key);
    if (!previous || previous.until < until) aliveUntil.set(key, { agent, instance: entry.instance, until });
  }

  const alive = [...aliveUntil.values()].filter((candidate) => candidate.until >= nowMs);
  const withInstance = new Set(alive.filter((candidate) => candidate.instance).map((candidate) => candidate.agent));
  return alive
    .filter((candidate) => candidate.instance || !withInstance.has(candidate.agent))
    .sort((first, second) => second.until - first.until)
    .map((candidate) => candidate.agent);
}

/**
 * When the session last did something. A git hook snapshot that only drops
 * files, such as after a pull request is merged and pulled, is not work, so
 * it neither marks a session as working nor resets how long it has been quiet.
 */
function lastWorkedAt(ordered: Activity[]): string | undefined {
  let previousFiles: string[] | undefined;
  let workedAt: string | undefined;
  for (const entry of ordered) {
    const onlyDropsFiles =
      entry.kind === "wip" &&
      entry.source === "hook" &&
      previousFiles !== undefined &&
      entry.files.length < previousFiles.length &&
      entry.files.every((file) => previousFiles?.includes(file));
    if (!onlyDropsFiles) workedAt = entry.createdAt;
    if (entry.kind === "wip") previousFiles = entry.files;
  }
  return workedAt;
}

function latestEditPerFile(ordered: Activity[]): AgentEdit[] {
  const byFile = new Map<string, AgentEdit>();
  for (const entry of ordered) {
    if (entry.kind !== "edit") continue;
    for (const rawFile of entry.files) {
      const file = normalizePath(rawFile);
      byFile.set(file, { file, agent: entry.agent ?? UNKNOWN_AGENT, at: entry.createdAt });
    }
  }
  return [...byFile.values()].sort((first, second) => second.at.localeCompare(first.at));
}

/** Files that two or more sessions are changing at once: the merge conflicts waiting to happen. */
function findHotFiles(sessions: SessionSummary[]): HotFile[] {
  const byFile = new Map<string, SessionSummary[]>();
  for (const session of sessions) {
    for (const file of session.files) byFile.set(file, [...(byFile.get(file) ?? []), session]);
  }
  return [...byFile.entries()]
    .filter(([, touching]) => touching.length > 1)
    .map(([file, touching]) => ({
      file,
      sessions: touching.map((session) => session.key),
      members: [...new Set(touching.map((session) => session.member))],
    }))
    .sort((first, second) => second.sessions.length - first.sessions.length || first.file.localeCompare(second.file));
}

/**
 * An overlap is between sessions, not about one file, so files shared by the
 * same sessions are told as one story: who, which files, and each side's plan.
 */
function groupOverlaps(hotFiles: HotFile[], sessions: SessionSummary[], me: string): OverlapGroup[] {
  const byKey = new Map(sessions.map((session) => [session.key, session]));
  const viewerFirst = (first: string, second: string): number => {
    const firstIsMe = byKey.get(first)?.member === me;
    const secondIsMe = byKey.get(second)?.member === me;
    if (firstIsMe !== secondIsMe) return firstIsMe ? -1 : 1;
    return (byKey.get(second)?.lastSeen ?? "").localeCompare(byKey.get(first)?.lastSeen ?? "");
  };
  const groups = new Map<string, OverlapGroup>();
  for (const hotFile of hotFiles) {
    const key = [...hotFile.sessions].sort().join("\n");
    const group = groups.get(key) ?? { key, sessions: [...hotFile.sessions].sort(viewerFirst), files: [] };
    group.files.push(hotFile.file);
    groups.set(key, group);
  }
  const involvesMe = (group: OverlapGroup): boolean => group.sessions.some((key) => byKey.get(key)?.member === me);
  return [...groups.values()].sort(
    (first, second) =>
      Number(involvesMe(second)) - Number(involvesMe(first)) ||
      second.files.length - first.files.length ||
      first.key.localeCompare(second.key)
  );
}

/** Every session in display order, which is also the order arrow keys move through. */
export function flattenSessions(dashboard: Dashboard): SessionSummary[] {
  return dashboard.members.flatMap((member) => member.sessions);
}
