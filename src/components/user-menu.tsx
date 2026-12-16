import Link from "next/link";

import { getSession } from "@/lib/session";

import { SignOutButton } from "./sign-out-button";

export async function UserMenu() {
  const session = await getSession();
  if (!session) {
    return (
      <div className="flex gap-2">
        <Link href="/sign-in" className="btn btn-sm">
          Sign in
        </Link>
        <Link href="/sign-up" className="btn btn-sm btn-primary">
          Sign up
        </Link>
      </div>
    );
  }
  return (
    <div className="flex items-center gap-3 text-sm">
      <span className="hidden text-muted sm:inline">{session.user.name}</span>
      <SignOutButton />
    </div>
  );
}
