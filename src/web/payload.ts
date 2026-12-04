import type { BackendMode } from "../client/backend.js";
import { readableSessionNames } from "../client/git.js";
import { agentLabel } from "../core/agents.js";
import type { ActivityKind, RoomView } from "../core/types.js";
import { buildDashboard, collapseRepeats, sessionAgentLabel, sessionKey } from "../dashboard/model.js";

/** How many lines of history the page lists. */
export const WEB_RECENT_SHOWN = 15;

export interface WebFile {
  path: string;
  /** Another session is changing it too. */
  shared: boolean;
}

export interface WebSession {
  key: string;
  member: string;
  /** Folder name of the checkout, such as `app-auth`. */
  label: string;
  /** The checkout the page was opened from. */
  isHere: boolean;
  isMine: boolean;
  branch?: string;
  /** Display name of the agent working there, such as "Claude Code". Missing when only git and the CLI reported. */
  agent?: string;
  active: boolean;
  doing: string;
  /** The session's latest announced plan, while it still has changes in progress. */
  plan?: string;
  files: WebFile[];
  lastSeen: string;
}

export interface WebSharedFile {
  path: string;
  sessionKeys: string[];
}

export type WebActivityKind = Exclude<ActivityKind, "presence">;

export interface WebActivity {
  id: string;
  member: string;
  sessionLabel?: string;
  kind: WebActivityKind;
  text: string;
  agent?: string;
  at: string;
  /** Identical messages in a row from the same place, folded into this one. */
  count: number;
}

/** Everything the browser dashboard shows. Built on the CLI side so the page only renders. */
export interface WebDashboard {
  room: { name: string; mode: BackendMode; people: number };
  me: string;
  sessions: WebSession[];
  sharedFiles: WebSharedFile[];
  recent: WebActivity[];
  updatedAt: string;
}

export interface WebDashboardInput {
  room: RoomView;
  me: string;
  mode: BackendMode;
  /** Session id of the checkout the page was opened from. */
  here: string;
  isIgnored?: (file: string) => boolean;
  now?: Date;
}

export function buildWebDashboard({
  room,
  me,
  mode,
  here,
  isIgnored,
  now = new Date(),
}: WebDashboardInput): WebDashboard {
  const dashboard = buildDashboard(room, me, now, isIgnored);
  const sharedPaths = new Set(dashboard.hotFiles.map((hotFile) => hotFile.file));
  const latestPlan = new Map<string, string>();
  const notesOldestFirst = room.activity
    .filter((entry) => entry.kind === "note")
    .sort((first, second) => first.createdAt.localeCompare(second.createdAt));
  for (const note of notesOldestFirst) latestPlan.set(sessionKey(note.member, note.session), note.text);

  const sessions: WebSession[] = dashboard.members.flatMap((member) =>
    member.sessions.map((session) => {
      const latestAgent = session.agents[0];
      return {
        key: session.key,
        member: session.member,
        label: session.label,
        isHere: member.isMe && session.session === here,
        isMine: member.isMe,
        branch: session.branch,
        agent: latestAgent ? sessionAgentLabel(latestAgent) : undefined,
        active: session.state === "active",
        doing: session.doing,
        plan: session.files.length > 0 ? latestPlan.get(session.key) : undefined,
        files: session.files.map((path) => ({ path, shared: sharedPaths.has(path) })),
        lastSeen: session.lastSeen,
      };
    })
  );

  const labelBySession = new Map(
    dashboard.members.flatMap((member) => member.sessions.map((session) => [session.session, session.label]))
  );
  const fallbackNames = readableSessionNames(room.activity.flatMap((entry) => (entry.session ? [entry.session] : [])));
  const newestFirst = room.activity
    .filter((entry) => entry.kind !== "presence")
    .sort((first, second) => second.createdAt.localeCompare(first.createdAt));

  const recent: WebActivity[] = collapseRepeats(newestFirst)
    .slice(0, WEB_RECENT_SHOWN)
    .map(({ entry, count }) => ({
      id: entry.id,
      member: entry.member,
      sessionLabel: entry.session ? (labelBySession.get(entry.session) ?? fallbackNames.get(entry.session)) : undefined,
      kind: entry.kind as WebActivityKind,
      text: entry.text,
      agent: entry.source === "agent" ? agentLabel(entry.agent) : undefined,
      at: entry.createdAt,
      count,
    }));

  return {
    room: { name: room.name, mode, people: room.members.length },
    me,
    sessions,
    sharedFiles: dashboard.hotFiles.map((hotFile) => ({ path: hotFile.file, sessionKeys: hotFile.sessions })),
    recent,
    updatedAt: now.toISOString(),
  };
}
