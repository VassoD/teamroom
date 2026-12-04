import { randomUUID } from "node:crypto";
import { sessionKey, snapshotsBySession } from "./overlap.js";
import type { PostActivityRequest } from "./schemas.js";
import { hashSecret, newInviteCode, newMemberToken, newRoomId, newViewKey, secretMatchesHash } from "./secrets.js";
import type { Activity, Member, Room, RoomView } from "./types.js";

export const MAX_ACTIVITY_KEPT = 1000;
/**
 * Keeps one room's file small whatever its members post: 1000 entries of 200
 * long paths would otherwise reach about 60 MB, and a public server holds many rooms.
 */
export const MAX_ACTIVITY_BYTES = 512 * 1024;
export const MAX_MEMBERS = 100;
/** Activity entries returned when a reader does not ask for a specific number. */
export const DEFAULT_ACTIVITY_LIMIT = 50;

export interface NewRoomResult {
  room: Room;
  inviteCode: string;
  token: string;
}

export type ActivityInput = Required<Pick<PostActivityRequest, "kind" | "source" | "text" | "files">> &
  Pick<PostActivityRequest, "session" | "agent" | "instance" | "branch" | "commit">;

export function createRoom(name: string, creatorName: string, now = new Date()): NewRoomResult {
  const inviteCode = newInviteCode();
  const token = newMemberToken();
  const timestamp = now.toISOString();
  return {
    room: {
      id: newRoomId(),
      name,
      inviteHash: hashSecret(inviteCode),
      members: [{ name: creatorName, role: "owner", tokenHash: hashSecret(token), joinedAt: timestamp }],
      activity: [],
      createdAt: timestamp,
      updatedAt: timestamp,
    },
    inviteCode,
    token,
  };
}

export function findMemberByToken(room: Room, token: string): Member | undefined {
  return room.members.find((member) => secretMatchesHash(token, member.tokenHash));
}

export function inviteCodeIsValid(room: Room, inviteCode: string): boolean {
  return secretMatchesHash(inviteCode, room.inviteHash);
}

export function addMember(room: Room, name: string, now = new Date()): { room: Room; token: string } {
  const token = newMemberToken();
  const timestamp = now.toISOString();
  return {
    room: {
      ...room,
      members: [...room.members, { name, role: "member", tokenHash: hashSecret(token), joinedAt: timestamp }],
      updatedAt: timestamp,
    },
    token,
  };
}

/** Removes the member and revokes their token. Their past activity stays for context. */
export function removeMember(room: Room, name: string, now = new Date()): Room {
  return {
    ...room,
    members: room.members.filter((member) => member.name !== name),
    updatedAt: now.toISOString(),
  };
}

/** Issues a new invite code. The old one stops working immediately. */
export function rotateInvite(room: Room, now = new Date()): { room: Room; inviteCode: string } {
  const inviteCode = newInviteCode();
  return {
    room: { ...room, inviteHash: hashSecret(inviteCode), updatedAt: now.toISOString() },
    inviteCode,
  };
}

/** Turns on the read-only view link, or replaces it: the previous key stops working. */
export function rotateViewKey(room: Room, now = new Date()): { room: Room; viewKey: string } {
  const viewKey = newViewKey();
  return { room: { ...room, viewKeyHash: hashSecret(viewKey), updatedAt: now.toISOString() }, viewKey };
}

export function disableViewKey(room: Room, now = new Date()): Room {
  const { viewKeyHash: _removed, ...rest } = room;
  return { ...rest, updatedAt: now.toISOString() };
}

export function viewKeyIsValid(room: Room, viewKey: string): boolean {
  return room.viewKeyHash !== undefined && secretMatchesHash(viewKey, room.viewKeyHash);
}

/** Issues a new token for the member. The old one stops working immediately. */
export function rotateMemberToken(room: Room, name: string, now = new Date()): { room: Room; token: string } {
  const token = newMemberToken();
  return {
    room: {
      ...room,
      members: room.members.map((member) =>
        member.name === name ? { ...member, tokenHash: hashSecret(token) } : member
      ),
      updatedAt: now.toISOString(),
    },
    token,
  };
}

export function appendActivity(
  room: Room,
  memberName: string,
  input: ActivityInput,
  now = new Date()
): { room: Room; entry: Activity } {
  const timestamp = now.toISOString();
  const entry: Activity = {
    id: randomUUID(),
    member: memberName,
    session: input.session,
    // An agent name only means something on agent activity.
    agent: input.source === "agent" ? input.agent : undefined,
    instance: input.source === "agent" ? input.instance : undefined,
    kind: input.kind,
    source: input.source,
    text: input.text,
    branch: input.branch,
    commit: input.commit,
    files: input.files,
    createdAt: timestamp,
  };
  return {
    room: {
      ...room,
      activity: trimActivity([...withoutReplaced(room.activity, entry), entry]),
      updatedAt: timestamp,
    },
    entry,
  };
}

/**
 * Drops the oldest entries over the count or size limit, but spares the
 * snapshots each session's state is read from: they are current state, not
 * history, and a quiet session with pending changes must not vanish because
 * others are busy. Only when current state alone is over a limit, which takes
 * that many sessions, do the oldest snapshots go too.
 */
function trimActivity(activity: Activity[]): Activity[] {
  const sizes = activity.map(entrySize);
  let count = activity.length;
  let bytes = sizes.reduce((total, size) => total + size, 0);
  const withinLimits = (): boolean => count <= MAX_ACTIVITY_KEPT && bytes <= MAX_ACTIVITY_BYTES;
  if (withinLimits()) return activity;

  const current = new Set(
    [...snapshotsBySession(activity).values()].flatMap(({ latest, latestWithFiles }) =>
      latestWithFiles ? [latest.id, latestWithFiles.id] : [latest.id]
    )
  );
  const dropped = new Set<number>();
  for (const spareCurrent of [true, false]) {
    for (const [index, entry] of activity.entries()) {
      if (withinLimits()) break;
      if (dropped.has(index) || (spareCurrent && current.has(entry.id))) continue;
      dropped.add(index);
      count -= 1;
      bytes -= sizes[index] ?? 0;
    }
  }
  return activity.filter((_entry, index) => !dropped.has(index));
}

function entrySize(entry: Activity): number {
  return Buffer.byteLength(JSON.stringify(entry), "utf8");
}

/**
 * Keeps the log to entries that still say something. Heartbeats only matter as
 * the latest one per agent instance. A snapshot replaces the session's earlier
 * ones, except the newest with files when the new one is empty, which is how
 * a finished plan is told apart from one that has not started.
 */
function withoutReplaced(activity: Activity[], next: Activity): Activity[] {
  if (next.kind === "presence") return activity.filter((previous) => !isSameAgentHeartbeat(previous, next));
  if (next.kind !== "wip") return activity;
  const key = sessionKey(next);
  const kept = next.files.length === 0 ? snapshotsBySession(activity).get(key)?.latestWithFiles : undefined;
  return activity.filter((previous) => previous.kind !== "wip" || sessionKey(previous) !== key || previous === kept);
}

function isSameAgentHeartbeat(previous: Activity, next: Activity): boolean {
  return (
    previous.kind === "presence" &&
    previous.member === next.member &&
    previous.session === next.session &&
    previous.agent === next.agent &&
    previous.instance === next.instance
  );
}

export function toRoomView(room: Room, activityLimit?: number): RoomView {
  const activity = activityLimit === undefined ? room.activity : room.activity.slice(-activityLimit);
  return {
    id: room.id,
    name: room.name,
    members: room.members.map(({ name, role, joinedAt }) => ({ name, role, joinedAt })),
    activity,
    createdAt: room.createdAt,
    updatedAt: room.updatedAt,
  };
}
