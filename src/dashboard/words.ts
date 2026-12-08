import { type SessionSummary, sessionAgentLabel } from "./model.js";
import { SYMBOLS } from "./theme.js";

export function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

/** "alice", "alice and bob", "alice, bob and carol". */
export function listNames(names: string[]): string {
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

export function whoIs(session: SessionSummary, me: string): string {
  return session.member === me ? "you" : session.member;
}

/**
 * The agents running in a session, such as "◆ Codex ◆ Cursor", or the last
 * one seen when none is running now. Compact gives "◆ 2 agents" for narrow terminals.
 */
export function describeAgents(session: SessionSummary, compact = false): string {
  const running = session.activeAgents.map(sessionAgentLabel);
  const latest = session.agents[0];
  if (running.length === 0) return latest ? `${SYMBOLS.agent} ${sessionAgentLabel(latest)}` : "";
  if (compact && running.length > 1) return `${SYMBOLS.agent} ${running.length} agents`;
  const counts = new Map<string, number>();
  for (const label of running) counts.set(label, (counts.get(label) ?? 0) + 1);
  return [...counts.entries()]
    .map(([label, count]) => `${SYMBOLS.agent} ${count > 1 ? `${count} ` : ""}${label}`)
    .join(" ");
}
