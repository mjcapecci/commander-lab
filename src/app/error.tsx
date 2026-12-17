"use client";

import { useEffect } from "react";

export default function Error({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="mx-auto max-w-xl px-4 py-24 text-center">
      <h1 className="title-page">Something went wrong</h1>
      <p className="mt-2 text-muted">An unexpected error occurred. Try again, and if it keeps happening, come back later.</p>
      <button type="button" onClick={() => retry()} className="btn btn-primary mt-8">
        Try again
      </button>
    </div>
  );
}
