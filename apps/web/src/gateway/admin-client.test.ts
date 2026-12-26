import { afterEach, describe, expect, it, vi } from "vitest";
import { getGatewaySession } from "./admin-client";

vi.mock("server-only", () => ({}));

describe("the state of the bot's WhatsApp", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("is elsewhere on the live website: the bot runs on the owner's PC", async () => {
    const fetched = vi.fn();
    vi.stubGlobal("fetch", fetched);
    vi.stubEnv("GATEWAY_BASE_URL", "");
    vi.stubEnv("GATEWAY_ADMIN_TOKEN", "");
    vi.stubEnv("VERCEL", "1");
    expect(await getGatewaySession()).toEqual({ ok: false, reason: "elsewhere" });
    // On the PC itself the settings are missing.
    vi.stubEnv("VERCEL", "");
    expect(await getGatewaySession()).toEqual({ ok: false, reason: "not_configured" });
    expect(fetched).not.toHaveBeenCalled();
  });

  it("comes from the gateway wherever that can be reached", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ state: "ready", phoneNumber: "923000000000" })));
    vi.stubEnv("GATEWAY_BASE_URL", "http://localhost:3001");
    vi.stubEnv("GATEWAY_ADMIN_TOKEN", "t".repeat(32));
    vi.stubEnv("VERCEL", "1");
    expect(await getGatewaySession()).toEqual({ ok: true, data: { state: "ready", phoneNumber: "923000000000" } });
  });
});
