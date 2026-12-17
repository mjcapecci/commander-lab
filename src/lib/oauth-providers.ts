export type SocialProvider = "google" | "discord";

export const SOCIAL_PROVIDERS: readonly SocialProvider[] = ["google", "discord"];

type Env = Record<string, string | undefined>;

export type SocialProviderConfig = { clientId: string; clientSecret: string };

/** A provider is enabled only when both its client id and secret are set. */
export function socialProviderConfigs(env: Env): Partial<Record<SocialProvider, SocialProviderConfig>> {
  const out: Partial<Record<SocialProvider, SocialProviderConfig>> = {};
  for (const p of SOCIAL_PROVIDERS) {
    const clientId = env[`${p.toUpperCase()}_CLIENT_ID`]?.trim();
    const clientSecret = env[`${p.toUpperCase()}_CLIENT_SECRET`]?.trim();
    if (clientId && clientSecret) out[p] = { clientId, clientSecret };
  }
  return out;
}

export function enabledProviders(env: Env): SocialProvider[] {
  const configs = socialProviderConfigs(env);
  return SOCIAL_PROVIDERS.filter((p) => configs[p]);
}
