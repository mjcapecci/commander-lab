"use client";

import Link from "next/link";
import { useState } from "react";

import { authClient } from "@/lib/auth-client";

export function ForgotPasswordForm() {
  const [pending, setPending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(form: FormData) {
    setPending(true);
    setError(null);
    const { error } = await authClient.requestPasswordReset({ email: String(form.get("email")) });
    setPending(false);
    if (error) {
      setError("Couldn't send the email. Try again in a few minutes.");
      return;
    }
    setSent(true);
  }

  return (
    <div className="mx-auto mt-16 w-full max-w-sm px-4">
      <h1 className="title-page mb-6">Forgot password</h1>
      {sent ? (
        <p className="card p-5 text-sm" role="status">If that email has an account, we&apos;ve sent a link to reset your password.</p>
      ) : (
        <form action={onSubmit} className="card space-y-4 p-5">
          <div>
            <label className="label" htmlFor="email">Email</label>
            <input id="email" name="email" type="email" required maxLength={320} className="input" autoComplete="email" aria-invalid={!!error} aria-describedby={error ? "form-error" : undefined} />
          </div>
          {error && <p id="form-error" className="text-sm text-danger" role="alert">{error}</p>}
          <button className="btn btn-primary w-full" disabled={pending}>
            {pending ? "…" : "Send reset link"}
          </button>
        </form>
      )}
      <p className="mt-4 text-center text-sm text-muted">
        <Link className="text-accent" href="/sign-in">Back to sign in</Link>
      </p>
    </div>
  );
}
