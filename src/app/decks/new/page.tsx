import type { Metadata } from "next";

import { ImportForm } from "./import-form";

export const metadata: Metadata = { title: "Import deck" };

export default function NewDeckPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <h1 className="mb-6 text-2xl font-semibold">Import a deck</h1>
      <ImportForm />
    </div>
  );
}
