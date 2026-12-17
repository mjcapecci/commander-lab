const NOT_LINKED =
  "An account with this email already exists, and the provider hasn't confirmed that you own the email. Sign in with your password instead.";

const MESSAGES: Record<string, string> = {
  account_not_linked: NOT_LINKED,
  unable_to_link_account: NOT_LINKED,
  email_not_verified: "Your email isn't verified with that provider. Verify it there, then try again.",
  email_not_found: "That provider didn't share an email address, so we couldn't sign you in.",
  access_denied: "Sign-in was cancelled.",
};

const FALLBACK = "Sign-in with that provider didn't work. Try again, or use your email and password.";

/** Turns an OAuth `?error=` code into a message that's safe to show. Unknown codes get a generic one. */
export function oauthErrorMessage(code: string | null | undefined): string | null {
  if (!code) return null;
  return Object.hasOwn(MESSAGES, code) ? MESSAGES[code] : FALLBACK;
}
