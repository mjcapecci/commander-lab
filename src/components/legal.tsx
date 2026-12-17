import { operatorFromEnv } from "@/lib/operator";

export const FAN_CONTENT_NOTICE =
  "Commander Lab is unofficial Fan Content permitted under the Fan Content Policy. Not approved/endorsed by Wizards. Portions of the materials used are property of Wizards of the Coast. ©Wizards of the Coast LLC.";

export function LegalPage({ title, updated, children }: { title: string; updated: string; children: React.ReactNode }) {
  return (
    <article className="mx-auto max-w-2xl px-4 py-12">
      <h1 className="title-page">{title}</h1>
      <p className="mt-1 text-sm text-muted">Last updated {updated}</p>
      <div className="mt-8 space-y-8 text-sm leading-6 [&_h2]:title-section [&_li]:mt-1 [&_p]:mt-2 [&_ul]:mt-2 [&_ul]:list-disc [&_ul]:pl-5">
        {children}
      </div>
    </article>
  );
}

/** "Jane Doe (jane@example.com)", or a neutral phrase when the operator isn't configured. */
export function OperatorContact() {
  const { name, contactEmail } = operatorFromEnv();
  const who = name ?? "the operator of this site";
  if (!contactEmail) return <>{who}</>;
  return (
    <>
      {who} at{" "}
      <a href={`mailto:${contactEmail}`} className="link">
        {contactEmail}
      </a>
    </>
  );
}

export function OperatorName() {
  return <>{operatorFromEnv().name ?? "the operator of this site"}</>;
}
