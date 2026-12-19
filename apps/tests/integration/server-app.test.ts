import { beforeAll, describe, expect, it } from "vitest";

type ServerApp = (typeof import("../../server/src/index"))["default"];

describe("server application", () => {
  let app: ServerApp;

  beforeAll(async () => {
    const module = await import("../../server/src/index");
    app = module.default;
  });

  it("serves the health response", async () => {
    const response = await app.request("/health");

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ status: "ok" });
  });

  it("rejects private access without a session", async () => {
    const response = await app.request("/private");

    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toEqual({ message: "Authentication required" });
  });
});
