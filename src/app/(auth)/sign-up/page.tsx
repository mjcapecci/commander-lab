import type { Metadata } from "next";
import { Suspense } from "react";

import { AuthForm } from "@/components/auth-form";
import { AuthFormSkeleton } from "@/components/skeletons";
import { enabledSocialProviders } from "@/lib/auth";

export const metadata: Metadata = { title: "Sign up" };

export default function Page() {
  return (
    <Suspense fallback={<AuthFormSkeleton />}>
      <AuthForm mode="sign-up" providers={enabledSocialProviders} />
    </Suspense>
  );
}
