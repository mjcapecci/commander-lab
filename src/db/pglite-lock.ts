import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

/**
 * PGlite has no multi-process locking: two processes opening the same data dir
 * will corrupt it. Take a PID lockfile so a second process (e.g. `db:migrate`
 * while `next dev` is running) fails fast with a clear message instead.
 */
export function lockPgliteDir(dir: string) {
  mkdirSync(dir, { recursive: true });
  const lock = path.join(dir, ".commander-lab.lock");
  if (existsSync(lock)) {
    const pid = Number(readFileSync(lock, "utf8"));
    if (pid && pid !== process.pid && isAlive(pid)) {
      throw new Error(
        `Local database ${dir} is in use by another process (pid ${pid}). Stop it first (e.g. the dev server), then retry.`,
      );
    }
  }
  writeFileSync(lock, String(process.pid));
  const release = () => {
    try {
      if (Number(readFileSync(lock, "utf8")) === process.pid) rmSync(lock);
    } catch {}
  };
  process.once("exit", release);
  return release;
}

function isAlive(pid: number) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return (err as NodeJS.ErrnoException).code === "EPERM";
  }
}
