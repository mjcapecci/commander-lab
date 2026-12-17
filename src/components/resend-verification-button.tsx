"use client";

import { useState } from "react";

import { authClient } from "@/lib/auth-client";

export function ResendVerificationButton({ email }: { email: string }) {
  const [state, setState] = useState<"idle" | "pending" | "sent" | "error">("idle");

  async function resend() {
    setState("pending");
    const { error } = await authClient.sendVerificationEmail({ email, callbackURL: "/" });
    setState(error ? "error" : "sent");
  }

  if (state === "sent") return <span>Email sent.</span>;
  return (
    <>
      <button type="button" className="btn btn-sm" onClick={resend} disabled={state === "pending"}>
        Resend email
      </button>
      {state === "error" && <span className="text-danger">Couldn&apos;t send. Try again later.</span>}
    </>
  );
}
