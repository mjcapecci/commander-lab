import { mkdtempSync, existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { spawn } from "node:child_process";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { lockPgliteDir } from "@/db/pglite-lock";

let dir: string;
let lock: string;
const releases: Array<() => void> = [];

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "pglite-lock-"));
  lock = path.join(dir, ".commander-lab.lock");
});
afterEach(() => {
  while (releases.length) releases.pop()!();
  rmSync(dir, { recursive: true, force: true });
});

const take = () => {
  const release = lockPgliteDir(dir);
  releases.push(release);
  return release;
};

describe("lockPgliteDir", () => {
  it("creates the lock with our pid when there is none", () => {
    take();
    expect(readFileSync(lock, "utf8")).toBe(String(process.pid));
  });

  it("creates the directory if missing", () => {
    const nested = path.join(dir, "nested", "pg");
    releases.push(lockPgliteDir(nested));
    expect(existsSync(path.join(nested, ".commander-lab.lock"))).toBe(true);
  });

  it("accepts a lock we already own", () => {
    take();
    expect(() => take()).not.toThrow();
    expect(readFileSync(lock, "utf8")).toBe(String(process.pid));
  });

  it("removes the lock on release, and release is idempotent", () => {
    const release = take();
    release();
    expect(existsSync(lock)).toBe(false);
    release();
  });

  it("refuses when another live process holds the lock", () => {
    writeFileSync(lock, String(process.ppid));
    expect(() => lockPgliteDir(dir)).toThrow(/in use by another process/);
    expect(readFileSync(lock, "utf8")).toBe(String(process.ppid));
  });

  it("replaces a lock left by a process that no longer exists", async () => {
    const child = spawn(process.execPath, ["-e", ""]);
    const pid = child.pid!;
    await new Promise((r) => child.on("exit", r));
    writeFileSync(lock, String(pid));
    take();
    expect(readFileSync(lock, "utf8")).toBe(String(process.pid));
  });

  it("leaves no stale files behind after replacing a stale lock", () => {
    writeFileSync(lock, "999999999");
    take();
    expect(readdirSync(dir).filter((f) => f.endsWith(".stale"))).toEqual([]);
  });

  it("replaces an empty or garbled lock", () => {
    writeFileSync(lock, "not a pid");
    take();
    expect(readFileSync(lock, "utf8")).toBe(String(process.pid));
  });

  it.each(["SIGINT", "SIGTERM", "SIGHUP"] as const)(
    "releases the lock on %s",
    async (sig) => {
      const child = spawn(
        process.execPath,
        [
          "--import",
          "tsx",
          "-e",
          `import { lockPgliteDir } from ${JSON.stringify(path.resolve("src/db/pglite-lock.ts"))};
         lockPgliteDir(${JSON.stringify(dir)}); console.log("ready"); setInterval(() => {}, 1000);`,
        ],
        { stdio: ["ignore", "pipe", "inherit"] },
      );
      try {
        await new Promise<void>((r) => child.stdout.once("data", () => r()));
        expect(readFileSync(lock, "utf8")).toBe(String(child.pid));
        const exited = new Promise((r) => child.on("exit", r));
        child.kill(sig);
        await exited;
        expect(existsSync(lock)).toBe(false);
      } finally {
        child.kill("SIGKILL");
      }
    },
    15_000,
  );
});
