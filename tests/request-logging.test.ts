import { describe, expect, it } from "vitest";
import { createApp } from "../src/server/app.js";
import type { LogLevel } from "../src/server/logger.js";
import { MemoryRoomStore } from "../src/store/memory-store.js";

interface LoggedRequest {
  level: LogLevel;
  method: unknown;
  path: unknown;
  status: unknown;
}

interface Recorder {
  app: ReturnType<typeof createApp>;
  requests: LoggedRequest[];
  roomId: string;
  token: string;
}

async function setUp(): Promise<Recorder> {
  const requests: LoggedRequest[] = [];
  const app = createApp({
    store: new MemoryRoomStore(),
    logger: (level, message, context = {}) => {
      if (message !== "request") return;
      requests.push({ level, method: context.method, path: context.path, status: context.status });
    },
  });
  const response = await app.request("/v1/rooms", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: "Core", member: "ada" }),
  });
  const body = (await response.json()) as { data: { room: { id: string }; token: string } };
  return { app, requests, roomId: body.data.room.id, token: body.data.token };
}

describe("request logging", () => {
  it("should not log successful dashboard polls so an open view link does not flood the logs", async () => {
    const { app, requests, roomId, token } = await setUp();
    const loggedBefore = requests.length;
    const response = await app.request(`/v1/rooms/${roomId}/dashboard`, {
      headers: { authorization: `Bearer ${token}` },
    });

    expect(response.status).toBe(200);
    expect(requests).toHaveLength(loggedBefore);
  });

  it("should log failed dashboard polls at info so refused links still show up", async () => {
    const { app, requests, roomId } = await setUp();
    await app.request(`/v1/rooms/${roomId}/dashboard`, { headers: { authorization: "Bearer wrong" } });

    expect(requests.at(-1)).toEqual({
      level: "info",
      method: "GET",
      path: `/v1/rooms/${roomId}/dashboard`,
      status: 401,
    });
  });

  it("should log other requests at info", async () => {
    const { requests } = await setUp();

    expect(requests.at(-1)).toMatchObject({ level: "info", method: "POST", path: "/v1/rooms", status: 201 });
  });
});
