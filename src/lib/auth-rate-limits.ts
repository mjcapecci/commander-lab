type Rule = { window: number; max: number };

// Better Auth keys limits by client IP and request path, never by email or user, so a
// limited response is identical whether or not the email has an account.
const SIGN_IN_UP: Rule = { window: 60, max: 10 };
const PASSWORD: Rule = { window: 300, max: 5 };

/** Stricter limits for credential endpoints; everything else uses the 100 per 10 seconds default. */
export const authRateLimitRules: Record<string, Rule> = {
  "/sign-in/*": SIGN_IN_UP,
  "/sign-up/*": SIGN_IN_UP,
  "/change-password": PASSWORD,
  "/change-email": PASSWORD,
  "/set-password": PASSWORD,
  "/reset-password": PASSWORD,
  "/reset-password/*": PASSWORD,
  "/request-password-reset": PASSWORD,
  "/forget-password": PASSWORD,
  "/send-verification-email": PASSWORD,
};

/** On in production only (Better Auth's default), unless RATE_LIMIT_ENABLED overrides it. */
export function authRateLimitConfig(env: Record<string, string | undefined>) {
  const override = env.RATE_LIMIT_ENABLED;
  return {
    enabled: override ? override === "true" : env.NODE_ENV === "production",
    storage: "database" as const,
    window: 10,
    max: 100,
    customRules: authRateLimitRules,
  };
}
