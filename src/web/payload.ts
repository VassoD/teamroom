import type { BackendMode } from "../client/backend.js";
import { readableSessionNames } from "../client/git.js";
import { agentLabel } from "../core/agents.js";
import type { Activity, ActivityKind, RoomView } from "../core/types.js";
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
  /**
   * The folder, shown only when this person works in more than one, so a
   * reader sees people rather than folder names whenever that is enough.
   */
  place?: string;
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
  /** Files named in the session's latest plan: what it intends to change, changed yet or not. */
  plannedFiles: string[];
  files: WebFile[];
  lastSeen: string;
}

export interface WebSharedFile {
  path: string;
  sessionKeys: string[];
}

/**
 * A file someone plans to change while someone else is changing it, or that
 * several people plan to change: a collision teamroom saw coming, before both edited it.
 */
export interface WebPlannedFile {
  path: string;
  /** Sessions whose plan names the file but that have not changed it. */
  plannedBy: string[];
  /** Sessions changing it now. */
  changingBy: string[];
}

export type WebActivityKind = Exclude<ActivityKind, "presence">;

export interface WebActivity {
  id: string;
  member: string;
  sessionLabel?: string;
  /** The folder, only when the person works in more than one (see WebSession.place). */
  place?: string;
  kind: WebActivityKind;
  text: string;
  files: string[];
  agent?: string;
  at: string;
  /** Identical messages in a row from the same place, folded into this one. */
  count: number;
}

/** Someone in a shared room with nothing to show yet: joined, but has never changed a file or shared a plan. */
export interface WebQuietMember {
  member: string;
  joinedAt: string;
}

/** Everything the browser dashboard shows. Built on the CLI side so the page only renders. */
export interface WebDashboard {
  room: { name: string; mode: BackendMode; people: number };
  me: string;
  sessions: WebSession[];
  /** Shared rooms only: people who joined but have not done anything yet, so a reader sees they are in. */
  notStarted: WebQuietMember[];
  sharedFiles: WebSharedFile[];
  plannedFiles: WebPlannedFile[];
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
  isIgnored = () => false,
  now = new Date(),
}: WebDashboardInput): WebDashboard {
  const dashboard = buildDashboard(room, me, now, isIgnored);
  const sharedPaths = new Set(dashboard.hotFiles.map((hotFile) => hotFile.file));
  const latestNote = new Map<string, Activity>();
  const notesOldestFirst = room.activity
    .filter((entry) => entry.kind === "note")
    .sort((first, second) => first.createdAt.localeCompare(second.createdAt));
  for (const note of notesOldestFirst) latestNote.set(sessionKey(note.member, note.session), note);
  const lastWorkedAt = new Map<string, string>();
  for (const entry of room.activity) {
    if (entry.kind !== "wip" || entry.files.length === 0) continue;
    const key = sessionKey(entry.member, entry.session);
    if (entry.createdAt > (lastWorkedAt.get(key) ?? "")) lastWorkedAt.set(key, entry.createdAt);
  }
  // A plan stands while its work is in progress, or before it has started; once the files were changed and are done, it is history.
  const planStands = (key: string, note: Activity | undefined, changingNow: boolean): note is Activity =>
    note !== undefined && (changingNow || (lastWorkedAt.get(key) ?? "") < note.createdAt);

  const sessionCount = new Map<string, number>();
  for (const member of dashboard.members) sessionCount.set(member.name, member.sessions.length);
  const placeFor = (member: string, label: string | undefined): string | undefined =>
    (sessionCount.get(member) ?? 0) > 1 ? label : undefined;

  const sessions: WebSession[] = dashboard.members.flatMap((member) =>
    member.sessions.map((session) => {
      const latestAgent = session.agents[0];
      const note = latestNote.get(session.key);
      return {
        key: session.key,
        member: session.member,
        label: session.label,
        place: placeFor(session.member, session.label),
        isHere: member.isMe && session.session === here,
        isMine: member.isMe,
        branch: session.branch,
        agent: latestAgent ? sessionAgentLabel(latestAgent) : undefined,
        active: session.state === "active",
        doing: session.doing,
        plan: session.files.length > 0 ? note?.text : undefined,
        plannedFiles: planStands(session.key, note, session.files.length > 0)
          ? note.files.filter((file) => !isIgnored(file))
          : [],
        files: session.files.map((path) => ({ path, shared: sharedPaths.has(path) })),
        lastSeen: session.lastSeen,
      };
    })
  );

  // A plan already on a session's card would only repeat itself in the history.
  const onCards = new Set(
    dashboard.members.flatMap((member) =>
      member.sessions.flatMap((session) => {
        const note = latestNote.get(session.key);
        const shownAsPlan = session.files.length > 0 && note ? [note.id] : [];
        return [...shownAsPlan, session.doingId];
      })
    )
  );
  const labelBySession = new Map(
    dashboard.members.flatMap((member) => member.sessions.map((session) => [session.session, session.label]))
  );
  const fallbackNames = readableSessionNames(room.activity.flatMap((entry) => (entry.session ? [entry.session] : [])));
  const worthShowing = (entry: Activity): boolean => {
    if (entry.kind === "presence") return false;
    if (entry.kind === "note" && onCards.has(entry.id)) return false;
    // "No pending changes" says nothing to a reader: a snapshot only matters when it lists files.
    return entry.kind !== "wip" || entry.files.length > 0;
  };
  const newestFirst = room.activity
    .filter(worthShowing)
    .sort((first, second) => second.createdAt.localeCompare(first.createdAt));

  const recent: WebActivity[] = collapseRepeats(newestFirst)
    .slice(0, WEB_RECENT_SHOWN)
    .map(({ entry, count }) => {
      const sessionLabel = entry.session
        ? (labelBySession.get(entry.session) ?? fallbackNames.get(entry.session))
        : undefined;
      return {
        id: entry.id,
        member: entry.member,
        sessionLabel,
        place: placeFor(entry.member, sessionLabel),
        kind: entry.kind as WebActivityKind,
        text: entry.text,
        files: entry.files.filter((file) => !isIgnored(file)),
        agent: entry.source === "agent" ? agentLabel(entry.agent) : undefined,
        at: entry.createdAt,
        count,
      };
    });

  // Someone whose work has aged off the page already shows in the history, so "nothing shared yet" would contradict it.
  const hasWorked = new Set(room.activity.filter((entry) => entry.kind !== "presence").map((entry) => entry.member));
  const notStarted: WebQuietMember[] =
    mode === "shared"
      ? room.members
          .filter((member) => !hasWorked.has(member.name))
          .sort((first, second) => second.joinedAt.localeCompare(first.joinedAt))
          .map((member) => ({ member: member.name, joinedAt: member.joinedAt }))
      : [];

  return {
    room: { name: room.name, mode, people: room.members.length },
    me,
    sessions,
    notStarted,
    sharedFiles: dashboard.hotFiles.map((hotFile) => ({ path: hotFile.file, sessionKeys: hotFile.sessions })),
    plannedFiles: findPlannedFiles(sessions, sharedPaths),
    recent,
    updatedAt: now.toISOString(),
  };
}

/**
 * Collisions are between people. A plan that names files the same person is
 * changing in another of their folders is usually that person reporting on
 * their own work, as an agent in the main checkout often does, not waiting on anyone.
 */
function findPlannedFiles(sessions: WebSession[], alreadyShared: Set<string>): WebPlannedFile[] {
  const memberOf = new Map(sessions.map((session) => [session.key, session.member]));
  const byPath = new Map<string, WebPlannedFile>();
  const entryFor = (path: string): WebPlannedFile => {
    const existing = byPath.get(path) ?? { path, plannedBy: [], changingBy: [] };
    byPath.set(path, existing);
    return existing;
  };
  for (const session of sessions) {
    const changing = new Set(session.files.map((file) => file.path));
    for (const path of changing) entryFor(path).changingBy.push(session.key);
    for (const path of session.plannedFiles) {
      if (!changing.has(path)) entryFor(path).plannedBy.push(session.key);
    }
  }
  const someoneElse = (key: string, others: string[]): boolean =>
    others.some((other) => memberOf.get(other) !== memberOf.get(key));
  return [...byPath.values()]
    .filter((file) => !alreadyShared.has(file.path))
    .map((file) => {
      const plannedBy = file.plannedBy.filter((key) => someoneElse(key, [...file.changingBy, ...file.plannedBy]));
      const changingBy = file.changingBy.filter((key) => someoneElse(key, plannedBy));
      return { path: file.path, plannedBy, changingBy };
    })
    .filter((file) => file.plannedBy.length > 0 && (file.changingBy.length > 0 || file.plannedBy.length > 1))
    .sort((first, second) => first.path.localeCompare(second.path));
}
