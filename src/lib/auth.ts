import "server-only";

import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { after } from "next/server";

import { db, schema } from "@/db";

import { authRateLimitConfig } from "./auth-rate-limits";
import {
  resetPasswordEmail,
  resetPasswordLink,
  sendEmail,
  verifyEmailLink,
  verifyEmailMessage,
} from "./email";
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
  // Links in emails are built from this, never from the request's Host header.
  baseURL: process.env.BETTER_AUTH_URL?.trim() || undefined,
  // Email is sent in the background so a request takes as long whether or not the account exists.
  advanced: {
    backgroundTasks: {
      handler: (task) => {
        try {
          after(task);
        } catch {
          void task.catch(() => {});
        }
      },
    },
  },
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
    requireEmailVerification: process.env.REQUIRE_EMAIL_VERIFICATION === "true",
    resetPasswordTokenExpiresIn: 60 * 60,
    revokeSessionsOnPasswordReset: true,
    sendResetPassword: async ({ user, token }) => {
      await sendEmail(resetPasswordEmail(user.email, resetPasswordLink(token)));
    },
  },
  emailVerification: {
    sendOnSignUp: true,
    sendVerificationEmail: async ({ user, token }) => {
      await sendEmail(verifyEmailMessage(user.email, verifyEmailLink(token)));
    },
  },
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
