import { afterEach, describe, expect, it, vi } from "vitest";

import {
  aiBlockedUntilVerified,
  appBaseUrl,
  mailConfigured,
  resetPasswordEmail,
  resetPasswordLink,
  sendEmail,
  verifyEmailLink,
  verifyEmailMessage,
} from "../email";

const msg = { to: "a@x.test", subject: "Hi", text: "Link: http://x/y" };
const configured = { RESEND_API_KEY: "re_test", EMAIL_FROM: "Lab <noreply@x.test>" };

afterEach(() => vi.restoreAllMocks());

describe("sendEmail", () => {
  it("posts to Resend when RESEND_API_KEY and EMAIL_FROM are set", async () => {
    const fetchFn = vi.fn().mockResolvedValue(new Response("{}", { status: 200 }));
    await sendEmail(msg, configured, fetchFn as unknown as typeof fetch);
    expect(fetchFn).toHaveBeenCalledTimes(1);
    const [url, init] = fetchFn.mock.calls[0];
    expect(url).toBe("https://api.resend.com/emails");
    expect(init.headers.Authorization).toBe("Bearer re_test");
    expect(JSON.parse(init.body)).toEqual({
      from: "Lab <noreply@x.test>",
      to: ["a@x.test"],
      subject: "Hi",
      text: "Link: http://x/y",
    });
  });

  it("logs the message with its links when no provider is configured", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const fetchFn = vi.fn();
    await sendEmail(msg, {}, fetchFn as unknown as typeof fetch);
    await sendEmail(msg, { RESEND_API_KEY: "re_test" }, fetchFn as unknown as typeof fetch);
    expect(fetchFn).not.toHaveBeenCalled();
    expect(log).toHaveBeenCalledTimes(2);
    expect(String(log.mock.calls[0][0])).toContain("http://x/y");
  });

  it("logs and does not throw when Resend fails", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const fail = vi.fn().mockRejectedValue(new Error("down"));
    await expect(sendEmail(msg, configured, fail as unknown as typeof fetch)).resolves.toBeUndefined();
    const bad = vi.fn().mockResolvedValue(new Response("no", { status: 422 }));
    await expect(sendEmail(msg, configured, bad as unknown as typeof fetch)).resolves.toBeUndefined();
    expect(error).toHaveBeenCalledTimes(2);
  });
});

describe("links", () => {
  const env = { BETTER_AUTH_URL: "https://lab.example.com/" };

  it("always use BETTER_AUTH_URL", () => {
    expect(resetPasswordLink("tok en", env)).toBe("https://lab.example.com/reset-password?token=tok%20en");
    expect(verifyEmailLink("abc", env)).toBe(
      "https://lab.example.com/api/auth/verify-email?token=abc&callbackURL=%2F",
    );
  });

  it("fall back to localhost in development and refuse in production", () => {
    expect(appBaseUrl({})).toBe("http://localhost:3000");
    expect(() => appBaseUrl({ NODE_ENV: "production" })).toThrow();
  });
});

describe("messages", () => {
  it("are short and say how long the reset link lasts", () => {
    const reset = resetPasswordEmail("a@x.test", "http://l");
    expect(reset.subject).toBe("Reset your password");
    expect(reset.text).toContain("1 hour");
    expect(reset.text).toContain("http://l");
    expect(verifyEmailMessage("a@x.test", "http://v").subject).toBe("Verify your email");
  });
});

describe("aiBlockedUntilVerified", () => {
  it("only blocks unverified users once a provider is configured", () => {
    expect(aiBlockedUntilVerified(false, {})).toBe(false);
    expect(aiBlockedUntilVerified(false, configured)).toBe(true);
    expect(aiBlockedUntilVerified(true, configured)).toBe(false);
    expect(mailConfigured(configured)).toBe(true);
  });
});
