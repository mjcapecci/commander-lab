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
    <div className="flex items-center gap-2 text-sm sm:gap-3">
      {session.user.image && (
        // eslint-disable-next-line @next/next/no-img-element -- provider avatars come from arbitrary CDNs
        <img
          src={session.user.image}
          alt=""
          width={28}
          height={28}
          referrerPolicy="no-referrer"
          className="h-7 w-7 rounded-full border border-border object-cover"
        />
      )}
      <Link href="/settings" className="hidden text-muted hover:text-foreground sm:inline">
        {session.user.name}
      </Link>
      <Link href="/settings" className="btn btn-sm sm:hidden">
        Settings
      </Link>
      <SignOutButton />
    </div>
  );
}
