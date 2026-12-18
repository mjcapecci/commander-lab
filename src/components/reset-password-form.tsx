"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";

import { authClient } from "@/lib/auth-client";

export function ResetPasswordForm() {
  const token = useSearchParams().get("token");
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(form: FormData) {
    if (!token) return;
    setPending(true);
    setError(null);
    const { error } = await authClient.resetPassword({ newPassword: String(form.get("password")), token });
    setPending(false);
    if (error) {
      setError(
        error.code === "INVALID_TOKEN"
          ? "This link has expired or was already used. Ask for a new one."
          : "Couldn't reset your password. Check the length and try again.",
      );
      return;
    }
    setDone(true);
  }

  return (
    <div className="mx-auto mt-16 w-full max-w-sm px-4">
      <h1 className="title-page mb-6">Choose a new password</h1>
      {!token ? (
        <p className="card p-5 text-sm">
          This link isn&apos;t valid. <Link className="text-accent" href="/forgot-password">Ask for a new one</Link>.
        </p>
      ) : done ? (
        <p className="card p-5 text-sm">
          Your password has been changed and other devices were signed out.{" "}
          <Link className="text-accent" href="/sign-in">Sign in</Link>
        </p>
      ) : (
        <form action={onSubmit} className="card space-y-4 p-5">
          <div>
            <label className="label" htmlFor="password">New password</label>
            <input
              id="password"
              name="password"
              type="password"
              required
              minLength={8}
              maxLength={128}
              className="input"
              autoComplete="new-password"
              aria-invalid={!!error}
              aria-describedby={error ? "form-error" : undefined}
            />
          </div>
          {error && <p id="form-error" className="text-sm text-danger" role="alert">{error}</p>}
          <button className="btn btn-primary w-full" disabled={pending}>
            {pending ? "…" : "Reset password"}
          </button>
        </form>
      )}
    </div>
  );
}
