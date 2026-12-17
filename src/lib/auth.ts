import "server-only";

import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";

import { db, schema } from "@/db";

import { authRateLimitConfig } from "./auth-rate-limits";
import { getEnv } from "./env";
import { secureLinkedAccount } from "./account-security";
import { enabledProviders, socialProviderConfigs } from "./oauth-providers";

getEnv(); // fail with a readable message when configuration is missing or invalid

export const auth = betterAuth({
  database: drizzleAdapter(db, {
    provider: "pg",
    schema: {
      user: schema.user,
      session: schema.session,
      account: schema.account,
      verification: schema.verification,
      rateLimit: schema.rateLimit,
    },
  }),
  rateLimit: authRateLimitConfig(process.env),
  emailAndPassword: { enabled: true, minPasswordLength: 8 },
  socialProviders: socialProviderConfigs(process.env),
  account: {
    accountLinking: {
      enabled: true,
      // No trusted providers: linking needs the provider to report a verified email.
      trustedProviders: [],
      // Sign-up doesn't verify email, so local accounts are usually unverified. Linking is
      // allowed anyway; secureLinkedAccount then removes the password and other sessions.
      requireLocalEmailVerified: false,
    },
  },
  databaseHooks: {
    account: {
      create: {
        after: async (acct) => {
          await secureLinkedAccount(acct.userId, acct.providerId);
        },
      },
    },
  },
  // Must be last: lets server actions set auth cookies.
  plugins: [nextCookies()],
});

/** Which OAuth buttons to show on the sign-in page. */
export const enabledSocialProviders = enabledProviders(process.env);
