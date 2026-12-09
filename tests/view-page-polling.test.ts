import { runInNewContext } from "node:vm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PAGE_SCRIPT } from "../src/web/page.js";

const FIRST_RETRY_MS = 6000;
const LONG_WAIT_MS = 120_000;
const VIEW_LINK_HASH = "#room=r1&key=k1";

interface FakePage {
  fetch: ReturnType<typeof vi.fn>;
  setHidden: (hidden: boolean) => Promise<void>;
}

function fakeElement(): Record<string, unknown> {
  return { textContent: "", hidden: false, classList: { toggle: () => undefined }, addEventListener: () => undefined };
}

/** Runs the view page script against a tiny fake DOM. Every request fails, which keeps the page on its retry path. */
function openViewPage({ hidden = false, hash = VIEW_LINK_HASH } = {}): FakePage {
  const listeners: Record<string, Array<() => void>> = {};
  const elements: Record<string, Record<string, unknown>> = {};
  const document = {
    hidden,
    getElementById: (id: string) => {
      elements[id] ??= fakeElement();
      return elements[id];
    },
    querySelector: () => fakeElement(),
    addEventListener: (type: string, listener: () => void) => {
      listeners[type] = [...(listeners[type] ?? []), listener];
    },
  };
  const fetch = vi.fn(() => Promise.reject(new TypeError("Failed to fetch")));
  runInNewContext(PAGE_SCRIPT, {
    document,
    location: { hash, pathname: "/view" },
    fetch,
    URLSearchParams,
    AbortController,
    setTimeout,
    clearTimeout,
  });
  return {
    fetch,
    setHidden: async (nextHidden) => {
      document.hidden = nextHidden;
      for (const listener of listeners.visibilitychange ?? []) listener();
      await vi.advanceTimersByTimeAsync(0);
    },
  };
}

describe("view page polling", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("should poll on load and retry while the tab is visible", async () => {
    const page = openViewPage();
    await vi.advanceTimersByTimeAsync(0);
    expect(page.fetch).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(FIRST_RETRY_MS);
    expect(page.fetch).toHaveBeenCalledTimes(2);
  });

  it("should stop polling while the tab is hidden so the server can sleep", async () => {
    const page = openViewPage();
    await vi.advanceTimersByTimeAsync(0);
    await page.setHidden(true);

    await vi.advanceTimersByTimeAsync(LONG_WAIT_MS);
    expect(page.fetch).toHaveBeenCalledTimes(1);
  });

  it("should poll right away when a hidden tab is shown again", async () => {
    const page = openViewPage();
    await vi.advanceTimersByTimeAsync(0);
    await page.setHidden(true);
    await vi.advanceTimersByTimeAsync(LONG_WAIT_MS);

    await page.setHidden(false);
    expect(page.fetch).toHaveBeenCalledTimes(2);
  });

  it("should not poll on load when the tab opens hidden, and poll once it is shown", async () => {
    const page = openViewPage({ hidden: true });
    await vi.advanceTimersByTimeAsync(LONG_WAIT_MS);
    expect(page.fetch).not.toHaveBeenCalled();

    await page.setHidden(false);
    expect(page.fetch).toHaveBeenCalledTimes(1);
  });

  it("should replace the waiting retry instead of adding a second poll loop when shown", async () => {
    const page = openViewPage();
    await vi.advanceTimersByTimeAsync(0);
    await page.setHidden(false);
    expect(page.fetch).toHaveBeenCalledTimes(2);

    // The first retry was due at 6 s; it was cancelled, and the next one now waits 12 s after two failures.
    await vi.advanceTimersByTimeAsync(FIRST_RETRY_MS);
    expect(page.fetch).toHaveBeenCalledTimes(2);
  });

  it("should not start polling on visibility changes when the link is missing its key", async () => {
    const page = openViewPage({ hash: "" });
    await page.setHidden(true);
    await page.setHidden(false);

    expect(page.fetch).not.toHaveBeenCalled();
  });
});
