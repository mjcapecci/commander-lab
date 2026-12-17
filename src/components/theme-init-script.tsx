import { headers } from "next/headers";

import { THEME_INIT_SCRIPT } from "@/lib/theme";

/** The inline theme script, carrying the per-request CSP nonce set in src/proxy.ts. */
export async function ThemeInitScript() {
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  return <script nonce={nonce} dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />;
}
