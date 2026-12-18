"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { authClient } from "@/lib/auth-client";

import { deleteAccountAction } from "./actions";

const PROVIDER_NAMES: Record<string, string> = { google: "Google", discord: "Discord" };
const providerName = (id: string) => PROVIDER_NAMES[id] ?? id;

type Message = { kind: "ok" | "error"; text: string } | null;

function Status({ message }: { message: Message }) {
  if (!message) return null;
  return (
    <p className={`text-sm ${message.kind === "ok" ? "text-muted" : "text-danger"}`} role={message.kind === "ok" ? "status" : "alert"}>
      {message.text}
    </p>
  );
}

export function NameForm({ name }: { name: string }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<Message>(null);

  async function onSubmit(form: FormData) {
    setPending(true);
    setMessage(null);
    const { error } = await authClient.updateUser({ name: String(form.get("name")).trim() });
    setPending(false);
    if (error) return setMessage({ kind: "error", text: "Couldn't change your name." });
    setMessage({ kind: "ok", text: "Name changed." });
    router.refresh();
  }

  return (
    <form action={onSubmit} className="card space-y-3 p-5">
      <h2 className="title-section">Name</h2>
      <input name="name" defaultValue={name} required maxLength={80} className="input" aria-label="Name" autoComplete="name" />
      <Status message={message} />
      <button className="btn btn-primary" disabled={pending}>
        {pending ? "…" : "Save name"}
      </button>
    </form>
  );
}

export function PasswordForm() {
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<Message>(null);

  async function onSubmit(form: FormData) {
    setPending(true);
    setMessage(null);
    const { error } = await authClient.changePassword({
      currentPassword: String(form.get("current")),
      newPassword: String(form.get("next")),
      revokeOtherSessions: form.get("revoke") === "on",
    });
    setPending(false);
    if (error) {
      return setMessage({
        kind: "error",
        text:
          error.code === "INVALID_PASSWORD"
            ? "Your current password isn't right."
            : "Couldn't change your password. Check the length and try again.",
      });
    }
    setMessage({ kind: "ok", text: "Password changed." });
  }

  return (
    <form action={onSubmit} className="card space-y-3 p-5">
      <h2 className="title-section">Password</h2>
      <div>
        <label className="label" htmlFor="current">Current password</label>
        <input id="current" name="current" type="password" required maxLength={128} className="input" autoComplete="current-password" />
      </div>
      <div>
        <label className="label" htmlFor="next">New password</label>
        <input id="next" name="next" type="password" required minLength={8} maxLength={128} className="input" autoComplete="new-password" />
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="revoke" defaultChecked />
        Sign out of other sessions
      </label>
      <Status message={message} />
      <button className="btn btn-primary" disabled={pending}>
        {pending ? "…" : "Change password"}
      </button>
    </form>
  );
}

export function LinkedAccounts({ linked, available, total }: { linked: { id: string; providerId: string }[]; available: string[]; total: number }) {
  const router = useRouter();
  const [pending, setPending] = useState<string | null>(null);
  const [message, setMessage] = useState<Message>(null);
  const providers = [...new Set([...available, ...linked.map((l) => l.providerId)])];

  async function link(provider: "google" | "discord") {
    setPending(provider);
    setMessage(null);
    const { error } = await authClient.linkSocial({ provider, callbackURL: "/settings" });
    if (error) {
      setPending(null);
      setMessage({ kind: "error", text: `Couldn't link ${providerName(provider)}.` });
    }
  }

  async function unlink(accountId: string, providerId: string) {
    setPending(providerId);
    setMessage(null);
    const { error } = await authClient.unlinkAccount({ accountId });
    setPending(null);
    if (error) {
      return setMessage({
        kind: "error",
        text:
          error.code === "SESSION_NOT_FRESH"
            ? "Sign in again, then try unlinking."
            : `Couldn't unlink ${providerName(providerId)}.`,
      });
    }
    setMessage({ kind: "ok", text: `${providerName(providerId)} unlinked.` });
    router.refresh();
  }

  return (
    <section className="card space-y-3 p-5">
      <h2 className="title-section">Linked accounts</h2>
      {providers.length === 0 && <p className="text-sm text-muted">No other sign-in providers are set up.</p>}
      <ul className="space-y-2">
        {providers.map((p) => {
          const entry = linked.find((l) => l.providerId === p);
          const isLinked = !!entry;
          return (
            <li key={p} className="flex items-center justify-between gap-3 text-sm">
              <span>
                {providerName(p)} <span className="text-muted">{isLinked ? "linked" : "not linked"}</span>
              </span>
              {isLinked ? (
                <button
                  className="btn btn-sm"
                  disabled={pending !== null || total <= 1}
                  title={total <= 1 ? "This is your only sign-in method" : undefined}
                  onClick={() => unlink(entry.id, p)}
                >
                  Unlink
                </button>
              ) : (
                <button className="btn btn-sm" disabled={pending !== null} onClick={() => link(p as "google" | "discord")}>
                  Link
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {total <= 1 && linked.length > 0 && (
        <p className="text-xs text-muted">You can&apos;t unlink your only sign-in method.</p>
      )}
      <Status message={message} />
    </section>
  );
}

export function SessionsForm() {
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<Message>(null);

  async function revoke() {
    setPending(true);
    setMessage(null);
    const { error } = await authClient.revokeOtherSessions();
    setPending(false);
    setMessage(
      error
        ? { kind: "error", text: "Couldn't sign out other sessions." }
        : { kind: "ok", text: "Signed out of other sessions." },
    );
  }

  return (
    <section className="card space-y-3 p-5">
      <h2 className="title-section">Sessions</h2>
      <p className="text-sm text-muted">Sign out everywhere except this device.</p>
      <Status message={message} />
      <button className="btn" disabled={pending} onClick={revoke}>
        {pending ? "…" : "Sign out of other sessions"}
      </button>
    </section>
  );
}

export function DeleteAccountForm({
  email,
  hasPassword,
  providers,
}: {
  email: string;
  hasPassword: boolean;
  providers: { id: string; providerId: string }[];
}) {
  const router = useRouter();
  const [typed, setTyped] = useState("");
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<Message>(null);
  const emailOk = typed.trim().toLowerCase() === email.toLowerCase();

  async function onDelete() {
    setPending(true);
    setMessage(null);
    const result = await deleteAccountAction({ email: typed, password: hasPassword ? password : undefined });
    if (!result.ok) {
      setPending(false);
      return setMessage({ kind: "error", text: result.error });
    }
    await authClient.signOut().catch(() => {});
    router.push("/");
    router.refresh();
  }

  async function reauth(provider: "google" | "discord") {
    const { error } = await authClient.signIn.social({ provider, callbackURL: "/settings" });
    if (error) setMessage({ kind: "error", text: `Couldn't sign in with ${providerName(provider)}.` });
  }

  return (
    <section className="card space-y-3 border-danger p-5">
      <h2 className="title-section">Delete account</h2>
      <p id="delete-warning" className="text-sm text-muted">
        This permanently deletes your account, decks, sessions and AI usage. It can&apos;t be undone.
      </p>
      <div>
        <label className="label" htmlFor="confirm-email">Type {email} to confirm</label>
        <input
          id="confirm-email"
          aria-describedby="delete-warning"
          className="input"
          value={typed}
          maxLength={320}
          onChange={(e) => setTyped(e.target.value)}
          autoComplete="off"
        />
      </div>
      {hasPassword ? (
        <div>
          <label className="label" htmlFor="confirm-password">Password</label>
          <input
            id="confirm-password"
            type="password"
            className="input"
            value={password}
            maxLength={128}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
          />
        </div>
      ) : (
        <div className="space-y-2 text-sm">
          <p className="text-muted">You have no password. Sign in again with your provider within 5 minutes of deleting.</p>
          <div className="flex gap-2">
            {providers
              .map((l) => l.providerId)
              .filter((p): p is "google" | "discord" => p === "google" || p === "discord")
              .map((p) => (
                <button key={p} type="button" className="btn btn-sm" onClick={() => reauth(p)}>
                  Sign in with {providerName(p)}
                </button>
              ))}
          </div>
        </div>
      )}
      <Status message={message} />
      <button className="btn" disabled={pending || !emailOk || (hasPassword && !password)} onClick={onDelete}>
        {pending ? "…" : "Delete my account"}
      </button>
    </section>
  );
}
