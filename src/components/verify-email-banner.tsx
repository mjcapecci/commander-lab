import { getSession } from "@/lib/session";

import { ResendVerificationButton } from "./resend-verification-button";

export async function VerifyEmailBanner() {
  const session = await getSession();
  if (!session || session.user.emailVerified) return null;
  return (
    <div className="border-b border-border bg-surface text-sm">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-3 px-4 py-2">
        <span>Verify your email address. We sent a link to {session.user.email}.</span>
        <ResendVerificationButton email={session.user.email} />
      </div>
    </div>
  );
}
