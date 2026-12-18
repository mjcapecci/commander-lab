"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";

import { authClient } from "@/lib/auth-client";
import { oauthErrorMessage } from "@/lib/auth-errors";
import type { SocialProvider } from "@/lib/oauth-providers";
import { safeRedirectPath } from "@/lib/safe-redirect";

import { ProviderIcon } from "./provider-icons";

type Provider = SocialProvider;
const PROVIDER_LABEL: Record<Provider, string> = { google: "Google", discord: "Discord" };

export function AuthForm({ mode, providers }: { mode: "sign-in" | "sign-up"; providers: readonly Provider[] }) {
  const router = useRouter();
  const params = useSearchParams();
  const next = safeRedirectPath(params.get("next"));
  const [error, setError] = useState<string | null>(oauthErrorMessage(params.get("error")));
  const [pending, setPending] = useState(false);

  async function onSubmit(form: FormData) {
    setPending(true);
    setError(null);
    const email = String(form.get("email"));
    const password = String(form.get("password"));
    const { error } =
      mode === "sign-in"
        ? await authClient.signIn.email({ email, password })
        : await authClient.signUp.email({ email, password, name: String(form.get("name")) });
    setPending(false);
    if (error) {
      setError(error.message ?? "Something went wrong.");
      return;
    }
    router.push(next);
    router.refresh();
  }

  return (
    <div className="mx-auto mt-16 w-full max-w-sm px-4">
      <h1 className="title-page mb-6">{mode === "sign-in" ? "Sign in" : "Create an account"}</h1>
      <form action={onSubmit} className="card space-y-4 p-5">
        {mode === "sign-up" && (
          <div>
            <label className="label" htmlFor="name">Name</label>
            <input id="name" name="name" required className="input" autoComplete="name" />
          </div>
        )}
        <div>
          <label className="label" htmlFor="email">Email</label>
          <input id="email" name="email" type="email" required className="input" autoComplete="email" aria-invalid={!!error} aria-describedby={error ? "form-error" : undefined} />
        </div>
        <div>
          <label className="label" htmlFor="password">Password</label>
          <input
            id="password"
            name="password"
            type="password"
            required
            minLength={8}
            className="input"
            autoComplete={mode === "sign-in" ? "current-password" : "new-password"}
            aria-invalid={!!error}
            aria-describedby={error ? "form-error" : undefined}
          />
        </div>
        {mode === "sign-in" && (
          <p className="text-sm">
            <Link className="text-accent" href="/forgot-password">Forgot password?</Link>
          </p>
        )}
        {error && <p id="form-error" className="text-sm text-danger" role="alert">{error}</p>}
        <button className="btn btn-primary w-full" disabled={pending}>
          {pending ? "…" : mode === "sign-in" ? "Sign in" : "Create account"}
        </button>
        {providers.length > 0 && (
          <div className="space-y-2 border-t border-border pt-4">
            {providers.map((p) => (
              <button
                key={p}
                type="button"
                className="btn w-full gap-2"
                onClick={() =>
                  authClient.signIn.social({
                    provider: p,
                    callbackURL: next,
                    errorCallbackURL: `/sign-in?next=${encodeURIComponent(next)}`,
                  })
                }
              >
                <ProviderIcon provider={p} />
                Continue with {PROVIDER_LABEL[p]}
              </button>
            ))}
          </div>
        )}
      </form>
      <p className="mt-4 text-center text-sm text-muted">
        {mode === "sign-in" ? (
          <>No account? <Link className="text-accent" href={`/sign-up?next=${encodeURIComponent(next)}`}>Sign up</Link></>
        ) : (
          <>Already have an account? <Link className="text-accent" href={`/sign-in?next=${encodeURIComponent(next)}`}>Sign in</Link></>
        )}
      </p>
    </div>
  );
}
