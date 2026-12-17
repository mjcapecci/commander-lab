import { describe, expect, it } from "vitest";

import { oauthErrorMessage } from "../auth-errors";
import { enabledProviders, socialProviderConfigs } from "../oauth-providers";

describe("enabledProviders", () => {
  it("enables nothing without env vars", () => {
    expect(enabledProviders({})).toEqual([]);
  });

  it("needs both the client id and the secret", () => {
    expect(enabledProviders({ GOOGLE_CLIENT_ID: "id" })).toEqual([]);
    expect(enabledProviders({ DISCORD_CLIENT_SECRET: "s" })).toEqual([]);
    expect(enabledProviders({ GOOGLE_CLIENT_ID: "id", GOOGLE_CLIENT_SECRET: "" })).toEqual([]);
    expect(enabledProviders({ GOOGLE_CLIENT_ID: "  ", GOOGLE_CLIENT_SECRET: "s" })).toEqual([]);
  });

  it("enables each provider independently", () => {
    expect(enabledProviders({ GOOGLE_CLIENT_ID: "g", GOOGLE_CLIENT_SECRET: "gs" })).toEqual(["google"]);
    expect(enabledProviders({ DISCORD_CLIENT_ID: "d", DISCORD_CLIENT_SECRET: "ds" })).toEqual(["discord"]);
    expect(
      enabledProviders({
        GOOGLE_CLIENT_ID: "g",
        GOOGLE_CLIENT_SECRET: "gs",
        DISCORD_CLIENT_ID: "d",
        DISCORD_CLIENT_SECRET: "ds",
      }),
    ).toEqual(["google", "discord"]);
  });

  it("returns the credentials for enabled providers only", () => {
    expect(
      socialProviderConfigs({ DISCORD_CLIENT_ID: "d", DISCORD_CLIENT_SECRET: "ds", GOOGLE_CLIENT_ID: "g" }),
    ).toEqual({ discord: { clientId: "d", clientSecret: "ds" } });
  });
});

describe("oauthErrorMessage", () => {
  it("returns null without an error", () => {
    expect(oauthErrorMessage(null)).toBeNull();
    expect(oauthErrorMessage("")).toBeNull();
  });

  it("explains an unlinked account", () => {
    expect(oauthErrorMessage("account_not_linked")).toMatch(/already exists/);
  });

  it("uses a generic message for unknown codes and never echoes them", () => {
    const msg = oauthErrorMessage("<script>x</script>");
    expect(msg).toMatch(/didn't work/);
    expect(msg).not.toContain("script");
    expect(oauthErrorMessage("constructor")).toMatch(/didn't work/);
  });
});
