import "server-only";

import { version } from "../../package.json";

/** Scryfall User-Agent: `SCRYFALL_USER_AGENT` if set, else `CommanderLab/<package version>`. */
export function scryfallUserAgent(env: Record<string, string | undefined> = process.env): string {
  return env.SCRYFALL_USER_AGENT?.trim() || `CommanderLab/${version}`;
}
