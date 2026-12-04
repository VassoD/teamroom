import { describe, expect, it } from "vitest";
import { readableSessionNames, sessionForRepoRoot } from "../src/client/git.js";

describe("readableSessionNames", () => {
  it("should drop the hash from a derived session id", () => {
    const id = sessionForRepoRoot("/work/app-auth");
    expect(readableSessionNames([id]).get(id)).toBe("app-auth");
  });

  it("should keep the hash on both checkouts when their folders share a name", () => {
    const first = sessionForRepoRoot("/work/one/web");
    const second = sessionForRepoRoot("/work/two/web");
    const names = readableSessionNames([first, second]);
    expect(names.get(first)).toBe(first);
    expect(names.get(second)).toBe(second);
  });

  it("should keep a name set by hand that would otherwise clash with a derived one", () => {
    const derived = sessionForRepoRoot("/work/web");
    const names = readableSessionNames([derived, "web"]);
    expect(names.get(derived)).toBe(derived);
    expect(names.get("web")).toBe("web");
  });

  it("should leave names set by hand unchanged", () => {
    expect(readableSessionNames(["laptop", "laptop"]).get("laptop")).toBe("laptop");
  });
});
