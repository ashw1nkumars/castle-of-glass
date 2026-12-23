import { describe, expect, it } from "vitest";
import { modelAvailable } from "./model";

const reply = (ok: boolean, type: string) =>
  (async () => new Response(null, { status: ok ? 200 : 404, headers: { "content-type": type } })) as typeof fetch;

describe("modelAvailable", () => {
  it("is true for a binary response", async () => {
    expect(await modelAvailable(reply(true, "application/octet-stream"))).toBe(true);
  });
  it("is false when the dev server falls back to index.html", async () => {
    expect(await modelAvailable(reply(true, "text/html"))).toBe(false);
  });
  it("is false on 404 and on network errors", async () => {
    expect(await modelAvailable(reply(false, "text/plain"))).toBe(false);
    expect(await modelAvailable((async () => { throw new Error("x"); }) as typeof fetch)).toBe(false);
  });
});
