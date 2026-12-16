import "server-only";

import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";

import { db, schema } from "@/db";

function oauth(id?: string, secret?: string) {
  return id && secret ? { clientId: id, clientSecret: secret } : undefined;
}

const google = oauth(process.env.GOOGLE_CLIENT_ID, process.env.GOOGLE_CLIENT_SECRET);
const discord = oauth(process.env.DISCORD_CLIENT_ID, process.env.DISCORD_CLIENT_SECRET);

export const auth = betterAuth({
  database: drizzleAdapter(db, {
    provider: "pg",
    schema: {
      user: schema.user,
      session: schema.session,
      account: schema.account,
      verification: schema.verification,
    },
  }),
  emailAndPassword: { enabled: true, minPasswordLength: 8 },
  socialProviders: {
    ...(google && { google }),
    ...(discord && { discord }),
  },
  // Must be last: lets server actions set auth cookies.
  plugins: [nextCookies()],
});

/** Which OAuth buttons to show on the sign-in page. */
export const enabledSocialProviders = [
  ...(google ? (["google"] as const) : []),
  ...(discord ? (["discord"] as const) : []),
];
