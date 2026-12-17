import { eq } from "drizzle-orm";
import { hashPassword } from "better-auth/crypto";
import { beforeAll, describe, expect, it } from "vitest";

import { db } from "@/db";
import { account, aiUsage, deck, session, user } from "@/db/schema";
import { createTestDb } from "@/test/db";

import { canUnlink, deleteAccount, emailMatches, FRESH_SESSION_MS, isFreshSession } from "../account-settings";
import { getAiUsage } from "../ai-limits";
import { UserError } from "../errors";

const now = new Date("2026-12-17T12:00:00Z");

async function seed(id: string, withPassword: boolean) {
  await db.insert(user).values({ id, name: id, email: `${id}@x.test` });
  if (withPassword) {
    await db
      .insert(account)
      .values({ id: `${id}-pw`, accountId: id, providerId: "credential", userId: id, password: await hashPassword("hunter2hunter2") });
  }
  await db.insert(account).values({ id: `${id}-g`, accountId: `g-${id}`, providerId: "google", userId: id });
  await db.insert(session).values({ id: `${id}-s`, token: `${id}-t`, userId: id, expiresAt: new Date(now.getTime() + 1e6) });
  await db.insert(deck).values({ id: `${id}-d`, userId: id, name: "d" });
  await db.insert(aiUsage).values({ userId: id, day: "2026-12-17", count: 3 });
}

const exists = async (id: string) => (await db.select().from(user).where(eq(user.id, id))).length === 1;

describe("account settings", () => {
  beforeAll(async () => {
    await createTestDb();
    await seed("pw", true);
    await seed("oauth", false);
    await seed("bystander", true);
  });

  it("helpers", () => {
    expect(emailMatches(" A@X.test ", "a@x.test")).toBe(true);
    expect(emailMatches("b@x.test", "a@x.test")).toBe(false);
    expect(canUnlink(1)).toBe(false);
    expect(canUnlink(2)).toBe(true);
    expect(isFreshSession(new Date(now.getTime() - FRESH_SESSION_MS + 1000), now)).toBe(true);
    expect(isFreshSession(new Date(now.getTime() - FRESH_SESSION_MS - 1000), now)).toBe(false);
  });

  it("reports today's AI usage against the limit", async () => {
    const usage = await getAiUsage(db, "pw", now);
    expect(usage.used).toBe(3);
    expect(usage.limit).toBeGreaterThan(0);
    expect((await getAiUsage(db, "nobody", now)).used).toBe(0);
  });

  it("rejects a wrong email, a missing password and a wrong password", async () => {
    const base = { userId: "pw", sessionCreatedAt: now, now };
    await expect(deleteAccount({ ...base, email: "other@x.test", password: "hunter2hunter2" })).rejects.toBeInstanceOf(UserError);
    await expect(deleteAccount({ ...base, email: "pw@x.test" })).rejects.toBeInstanceOf(UserError);
    await expect(deleteAccount({ ...base, email: "pw@x.test", password: "wrong-password" })).rejects.toBeInstanceOf(UserError);
    expect(await exists("pw")).toBe(true);
  });

  it("deletes the user and everything they own, and nobody else's", async () => {
    await deleteAccount({ userId: "pw", email: "PW@x.test", password: "hunter2hunter2", sessionCreatedAt: now, now });
    expect(await exists("pw")).toBe(false);
    expect(await db.select().from(deck).where(eq(deck.userId, "pw"))).toHaveLength(0);
    expect(await db.select().from(session).where(eq(session.userId, "pw"))).toHaveLength(0);
    expect(await db.select().from(account).where(eq(account.userId, "pw"))).toHaveLength(0);
    expect(await db.select().from(aiUsage).where(eq(aiUsage.userId, "pw"))).toHaveLength(0);
    expect(await exists("bystander")).toBe(true);
    expect(await db.select().from(deck).where(eq(deck.userId, "bystander"))).toHaveLength(1);
  });

  it("requires a recent sign-in for users without a password", async () => {
    const old = new Date(now.getTime() - FRESH_SESSION_MS - 60_000);
    await expect(deleteAccount({ userId: "oauth", email: "oauth@x.test", sessionCreatedAt: old, now })).rejects.toBeInstanceOf(UserError);
    expect(await exists("oauth")).toBe(true);
    await deleteAccount({ userId: "oauth", email: "oauth@x.test", sessionCreatedAt: now, now });
    expect(await exists("oauth")).toBe(false);
  });
});
