import { describe, expect, it } from "vitest";

process.env.SUFLERA_API_KEYS = "test-key";
const { app } = await import("./server.js");

describe("API", () => {
  it("odpowiada na /health bez klucza", async () => {
    expect((await app.request("/health")).status).toBe(200);
  });

  it("odrzuca żądanie bez klucza", async () => {
    expect((await app.request("/v1/meetings", { method: "POST" })).status).toBe(401);
  });

  it("odrzuca spotkanie bez transkrypcji", async () => {
    const res = await app.request("/v1/meetings", {
      method: "POST",
      headers: { Authorization: "Bearer test-key", "Content-Type": "application/json" },
      body: JSON.stringify({ title: "Test", durationSecs: 10, transcript: [] }),
    });
    expect(res.status).toBe(400);
  });
});
