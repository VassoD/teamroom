import vm from "node:vm";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/server/app.js";
import { MemoryRoomStore } from "../src/store/memory-store.js";
import { JOIN_PLACEHOLDER_COMMAND, JOIN_SCRIPT } from "../src/web/join-page.js";

const ROOM_ID = "room_AAAAAAAAAAAAAAAA";
const INVITE_CODE = "tri_example-invite-code";

interface FakeElement {
  textContent: string;
  hidden: boolean;
}

/** Runs the page script against the few parts of a browser it touches. */
function openJoinPage(href: string): { joinCommand: FakeElement; incomplete: FakeElement } {
  const url = new URL(href);
  const elements: Record<string, FakeElement> = {
    "join-command": { textContent: JOIN_PLACEHOLDER_COMMAND, hidden: false },
    "link-incomplete": { textContent: "", hidden: true },
  };
  vm.runInNewContext(JOIN_SCRIPT, {
    location: { origin: url.origin, pathname: url.pathname, hash: url.hash },
    document: {
      getElementById: (id: string) => elements[id],
      querySelectorAll: () => [],
    },
  });
  return {
    joinCommand: elements["join-command"] as FakeElement,
    incomplete: elements["link-incomplete"] as FakeElement,
  };
}

describe("invite page", () => {
  it("should fill in the join command with the link it was opened with", () => {
    const page = openJoinPage(`https://teamroom.example/join/${ROOM_ID}#${INVITE_CODE}`);
    expect(page.joinCommand.textContent).toBe(
      `teamroom join 'https://teamroom.example/join/${ROOM_ID}#${INVITE_CODE}'`
    );
    expect(page.incomplete.hidden).toBe(true);
  });

  it("should keep the placeholder and say so when the part after # is missing", () => {
    const page = openJoinPage(`https://teamroom.example/join/${ROOM_ID}`);
    expect(page.joinCommand.textContent).toBe(JOIN_PLACEHOLDER_COMMAND);
    expect(page.incomplete.hidden).toBe(false);
  });

  it("should never put a code that could break out of the shell quotes into the command", () => {
    const page = openJoinPage(`https://teamroom.example/join/${ROOM_ID}#${INVITE_CODE}';touch x;'`);
    expect(page.joinCommand.textContent).toBe(JOIN_PLACEHOLDER_COMMAND);
    expect(page.incomplete.hidden).toBe(false);
  });

  it("should build the page from text only", () => {
    expect(JOIN_SCRIPT).not.toMatch(/innerHTML|outerHTML|insertAdjacentHTML|document\.write/);
  });

  it("should serve the page and its assets with a strict content security policy", async () => {
    const app = createApp({ store: new MemoryRoomStore() });
    for (const path of [`/join/${ROOM_ID}`, "/join.js", "/join.css"]) {
      const response = await app.request(path);
      expect(response.status, path).toBe(200);
      expect(response.headers.get("content-security-policy"), path).toContain("script-src 'self'");
      expect(response.headers.get("referrer-policy"), path).toBe("no-referrer");
    }
    const page = await (await app.request(`/join/${ROOM_ID}`)).text();
    expect(page).toContain("npm install --global teamroom");
    expect(page).toContain("teamroom join");
  });
});
