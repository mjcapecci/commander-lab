import { z } from "zod";

type Env = Record<string, string | undefined>;

/** Blank values (as in a copied `.env.example`) count as unset. */
const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? undefined : v), schema.optional());

const url = z.string().max(2048).url();
const secret = z.string().max(512);

const BaseSchema = z.object({
  DATABASE_URL: optional(url),
  PGLITE_DIR: optional(z.string().max(1024)),
  BETTER_AUTH_SECRET: optional(secret),
  BETTER_AUTH_URL: optional(url),
  GOOGLE_CLIENT_ID: optional(secret),
  GOOGLE_CLIENT_SECRET: optional(secret),
  DISCORD_CLIENT_ID: optional(secret),
  DISCORD_CLIENT_SECRET: optional(secret),
  ANTHROPIC_API_KEY: optional(secret),
  SCRYFALL_API_URL: optional(url),
  RESEND_API_KEY: optional(secret),
  EMAIL_FROM: optional(z.string().max(320)),
  REQUIRE_EMAIL_VERIFICATION: optional(z.enum(["true", "false"])),
});

export type AppEnv = z.infer<typeof BaseSchema>;

export class EnvError extends Error {
  constructor(readonly variables: string[]) {
    super(`Missing or invalid environment variables: ${variables.join(", ")}`);
    this.name = "EnvError";
  }
}

/**
 * Validates the environment. The error names every bad variable and never its value.
 * `production` makes BETTER_AUTH_SECRET required and at least 32 characters.
 */
export function parseEnv(env: Env, opts: { production: boolean }): AppEnv {
  const result = BaseSchema.safeParse(env);
  const bad = new Set<string>();
  if (!result.success) {
    for (const issue of result.error.issues) bad.add(String(issue.path[0]));
  }
  const authSecret = env.BETTER_AUTH_SECRET?.trim();
  if (opts.production && (!authSecret || authSecret.length < 32)) bad.add("BETTER_AUTH_SECRET");
  // OAuth credentials are optional, but only as a pair.
  for (const p of ["GOOGLE", "DISCORD"]) {
    const id = env[`${p}_CLIENT_ID`]?.trim();
    const secretValue = env[`${p}_CLIENT_SECRET`]?.trim();
    if (!id !== !secretValue) bad.add(id ? `${p}_CLIENT_SECRET` : `${p}_CLIENT_ID`);
  }
  if (bad.size > 0 || !result.success) throw new EnvError([...bad]);
  return result.data;
}

let cached: AppEnv | undefined;

/**
 * Validated environment, checked on first use. The secret-length rule is skipped
 * during `next build`, which runs with a placeholder secret.
 */
export function getEnv(): AppEnv {
  if (cached) return cached;
  const building = process.env.NEXT_PHASE === "phase-production-build";
  cached = parseEnv(process.env, { production: process.env.NODE_ENV === "production" && !building });
  return cached;
}

/** For tests. */
export function resetEnvCache() {
  cached = undefined;
}
