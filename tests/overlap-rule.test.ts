import { describe, expect, it } from "vitest";
import { AGENT_INSTRUCTIONS } from "../src/client/agents-md.js";
import { AFTER_SHARED_EDIT, OVERLAP_RULE } from "../src/core/overlap-rule.js";

describe("the overlap rule", () => {
  it("should tell agents in AGENTS.md when to stop and when to continue", () => {
    for (const line of [...OVERLAP_RULE, AFTER_SHARED_EDIT]) expect(AGENT_INSTRUCTIONS).toContain(line);
  });

  it("should stop only for changes that can collide, and ask when unsure", () => {
    expect(OVERLAP_RULE[0]).toMatch(/^Same lines or same behaviour.*stop/);
    expect(OVERLAP_RULE[1]).toMatch(/^A different part of the file.*continue/);
    expect(OVERLAP_RULE[2]).toMatch(/ask the user/);
  });
});
