type Env = Record<string, string | undefined>;

export type EmailMessage = { to: string; subject: string; text: string };

const DEV_BASE_URL = "http://localhost:3000";

/** True when both Resend settings are present; otherwise emails are logged instead of sent. */
export function mailConfigured(env: Env = process.env): boolean {
  return Boolean(env.RESEND_API_KEY?.trim() && env.EMAIL_FROM?.trim());
}

/** Email links always start from BETTER_AUTH_URL, never from the request's Host header. */
export function appBaseUrl(env: Env = process.env): string {
  const configured = env.BETTER_AUTH_URL?.trim();
  if (configured) return configured.replace(/\/+$/, "");
  if (env.NODE_ENV === "production") throw new Error("BETTER_AUTH_URL must be set to send email links.");
  return DEV_BASE_URL;
}

export function resetPasswordLink(token: string, env: Env = process.env): string {
  return `${appBaseUrl(env)}/reset-password?token=${encodeURIComponent(token)}`;
}

export function verifyEmailLink(token: string, env: Env = process.env): string {
  return `${appBaseUrl(env)}/api/auth/verify-email?token=${encodeURIComponent(token)}&callbackURL=${encodeURIComponent("/")}`;
}

export function resetPasswordEmail(to: string, link: string): EmailMessage {
  return {
    to,
    subject: "Reset your password",
    text: `Use this link to choose a new password. It works once and expires in 1 hour.\n\n${link}\n\nIf you didn't ask for this, you can ignore this email.`,
  };
}

export function verifyEmailMessage(to: string, link: string): EmailMessage {
  return {
    to,
    subject: "Verify your email",
    text: `Use this link to verify your email address.\n\n${link}\n\nIf you didn't create an account, you can ignore this email.`,
  };
}

/**
 * Sends through Resend when configured, else logs the message (with its links) to the
 * server console. Never throws: failures are logged and not shown to the user, so a
 * request looks the same whether or not an email went out.
 */
export async function sendEmail(
  message: EmailMessage,
  env: Env = process.env,
  fetchFn: typeof fetch = fetch,
): Promise<void> {
  if (!mailConfigured(env)) {
    console.log(`[email] To: ${message.to}\n[email] Subject: ${message.subject}\n${message.text}`);
    return;
  }
  try {
    const res = await fetchFn("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: env.EMAIL_FROM, to: [message.to], subject: message.subject, text: message.text }),
    });
    if (!res.ok) console.error(`[email] Resend rejected the message (status ${res.status}).`);
  } catch (err) {
    console.error("[email] Sending failed.", err);
  }
}

/** Once a mail provider is set up, AI features need a verified email. */
export function aiBlockedUntilVerified(emailVerified: boolean, env: Env = process.env): boolean {
  return mailConfigured(env) && !emailVerified;
}
