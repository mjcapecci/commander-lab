import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";

import { db } from "@/db";
import { account, session, user } from "@/db/schema";
import { createTestDb } from "@/test/db";

import { secureLinkedAccount } from "../account-security";

async function seed(id: string, emailVerified: boolean) {
  await db.insert(user).values({ id, name: id, email: `${id}@x.test`, emailVerified });
  await db.insert(account).values({ id: `${id}-pw`, accountId: id, providerId: "credential", userId: id, password: "hash" });
  await db.insert(account).values({ id: `${id}-g`, accountId: `g-${id}`, providerId: "google", userId: id });
  for (const n of [1, 2]) {
    await db
      .insert(session)
      .values({ id: `${id}-s${n}`, token: `${id}-t${n}`, userId: id, expiresAt: new Date(Date.now() + 1e6) });
  }
}

const accountsOf = (id: string) => db.select().from(account).where(eq(account.userId, id));
const sessionsOf = (id: string) => db.select().from(session).where(eq(session.userId, id));

describe("secureLinkedAccount", () => {
  beforeAll(async () => {
    await createTestDb();
    await seed("unverified", false);
    await seed("verified", true);
    await seed("other", false);
  });

  it("removes the password and sessions when the local email is unverified", async () => {
    expect(await secureLinkedAccount("unverified", "google")).toBe(true);
    expect((await accountsOf("unverified")).map((a) => a.providerId)).toEqual(["google"]);
    expect(await sessionsOf("unverified")).toHaveLength(0);
  });

  it("leaves other users alone", async () => {
    expect(await accountsOf("other")).toHaveLength(2);
    expect(await sessionsOf("other")).toHaveLength(2);
  });

  it("keeps the password and sessions when the local email is verified", async () => {
    expect(await secureLinkedAccount("verified", "discord")).toBe(false);
    expect(await accountsOf("verified")).toHaveLength(2);
    expect(await sessionsOf("verified")).toHaveLength(2);
  });

  it("ignores credential accounts and unknown users", async () => {
    expect(await secureLinkedAccount("other", "credential")).toBe(false);
    expect(await accountsOf("other")).toHaveLength(2);
    expect(await secureLinkedAccount("nobody", "google")).toBe(false);
  });
});
