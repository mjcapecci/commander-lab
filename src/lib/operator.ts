import { z } from "zod";

type Env = Record<string, string | undefined>;

export type Operator = {
  /** Who runs this instance, e.g. "Jane Doe". Null when not configured. */
  name: string | null;
  /** Where to send privacy requests and questions. Null when not configured or not an email. */
  contactEmail: string | null;
};

const Email = z.email().max(254);

/** The operator named on the legal pages, from `NEXT_PUBLIC_OPERATOR_NAME` and `NEXT_PUBLIC_CONTACT_EMAIL`. */
export function operatorFromEnv(env: Env = process.env): Operator {
  const name = env.NEXT_PUBLIC_OPERATOR_NAME?.trim().slice(0, 200) || null;
  const email = Email.safeParse(env.NEXT_PUBLIC_CONTACT_EMAIL?.trim());
  return { name, contactEmail: email.success ? email.data : null };
}
