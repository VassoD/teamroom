/**
 * What an agent does when another session is changing the same file. teamroom
 * never blocks, so this rule is what keeps agents from overwriting each other:
 * stop only when the changes can really collide, say so otherwise. The same
 * words go in AGENTS.md, Claude Code's edit pause and the MCP heads-up, so an
 * agent hears one rule whichever way it is connected.
 */
export const OVERLAP_RULE = [
  "Same lines or same behaviour (the same function's logic, a rename, a changed signature): stop, tell the user who is in the file and what they plan, and ask whether to wait, coordinate or continue.",
  "A different part of the file: tell the user in one line, keep their change intact, and continue.",
  "Not sure which: ask the user.",
] as const;

export const AFTER_SHARED_EDIT =
  "After you change a file someone else is in, post a note with `teamroom_post_note` saying what you changed, so they see it before they merge.";

/** The rule as indented bullets, for Markdown lists. */
export function overlapRuleAsBullets(indent = "  "): string {
  return OVERLAP_RULE.map((line) => `${indent}- ${line}`).join("\n");
}
