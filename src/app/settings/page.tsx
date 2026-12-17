import type { Metadata } from "next";
import { Suspense } from "react";

import { AiUsageNote } from "@/components/ai-usage-note";
import { listSignInMethods } from "@/lib/account-settings";
import { enabledSocialProviders } from "@/lib/auth";
import { requireUser } from "@/lib/session";

import { DeleteAccountForm, LinkedAccounts, NameForm, PasswordForm, SessionsForm } from "./forms";

export const metadata: Metadata = { title: "Settings" };

export default function Page() {
  return (
    <div className="mx-auto max-w-2xl space-y-6 px-4 py-8">
      <h1 className="title-page">Settings</h1>
      <Suspense>
        <Settings />
      </Suspense>
    </div>
  );
}

async function Settings() {
  const user = await requireUser();
  const methods = await listSignInMethods(user.id);
  return (
    <>
      <NameForm name={user.name} />
      {methods.hasPassword && <PasswordForm />}
      <LinkedAccounts linked={methods.providers} available={enabledSocialProviders} total={methods.total} />
      <section className="card p-5">
        <h2 className="title-section">AI usage</h2>
        <AiUsageNote className="mt-1 text-sm" />
      </section>
      <SessionsForm />
      <DeleteAccountForm email={user.email} hasPassword={methods.hasPassword} providers={methods.providers} />
    </>
  );
}
