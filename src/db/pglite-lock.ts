import { linkSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

const SIGNALS = ["SIGINT", "SIGTERM", "SIGHUP"] as const;

/**
 * PGlite has no multi-process locking: two processes opening the same data dir
 * will corrupt it. Take a PID lockfile so a second process (e.g. `db:migrate`
 * while `next dev` is running) fails fast with a clear message instead.
 *
 * The lock is created atomically (`wx`), so two processes starting together
 * can't both win. A lockfile whose process is gone is replaced. The returned
 * `release` is idempotent and also runs on exit, SIGINT, SIGTERM and SIGHUP.
 */
export function lockPgliteDir(dir: string) {
  mkdirSync(dir, { recursive: true });
  const lock = path.join(dir, ".commander-lab.lock");

  for (let attempt = 0; ; attempt++) {
    try {
      writeFileSync(lock, String(process.pid), { flag: "wx" });
      break;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "EEXIST") throw err;
    }
    const pid = readPid(lock);
    if (pid === process.pid) return holdLock(lock, false);
    if (pid && isAlive(pid)) {
      throw new Error(
        `Local database ${dir} is in use by another process (pid ${pid}). Stop it first (e.g. the dev server), then retry.`,
      );
    }
    // Stale (dead owner, or empty/garbled file). Don't just delete it: another
    // process may have replaced it with a live lock since we read it. Move it
    // aside atomically, check what we actually moved, and only then discard it.
    if (attempt >= 5) throw new Error(`Could not take the lock on local database ${dir}.`);
    const aside = `${lock}.${process.pid}.${attempt}.stale`;
    try {
      renameSync(lock, aside);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") continue; // already gone
      throw err;
    }
    const moved = readPid(aside);
    if (moved === pid) {
      rmSync(aside, { force: true });
      continue;
    }
    // We raced and moved someone else's lock. Put it back (link fails if the
    // path was taken again, in which case that newer lock stands) and back off.
    try {
      linkSync(aside, lock);
    } catch {}
    rmSync(aside, { force: true });
    throw new Error(
      `Local database ${dir} is in use by another process (pid ${moved || "unknown"}). Stop it first (e.g. the dev server), then retry.`,
    );
  }
  return holdLock(lock, true);
}

function holdLock(lock: string, owned: boolean) {
  const handlers = new Map<NodeJS.Signals, () => void>();
  let released = false;
  const release = () => {
    if (released) return;
    released = true;
    process.off("exit", release);
    for (const [sig, fn] of handlers) process.off(sig, fn);
    if (owned && readPid(lock) === process.pid) rmSync(lock, { force: true });
  };
  process.once("exit", release);
  if (owned) {
    for (const sig of SIGNALS) {
      const onSignal = () => {
        // If something else also handles this signal, let it decide when to exit
        // (the exit event releases the lock). Otherwise release and die as normal.
        if (process.listenerCount(sig) > 1) return;
        release();
        process.kill(process.pid, sig);
      };
      handlers.set(sig, onSignal);
      process.on(sig, onSignal);
    }
  }
  return release;
}

function readPid(lock: string) {
  try {
    return Number(readFileSync(lock, "utf8")) || 0;
  } catch {
    return 0;
  }
}

function isAlive(pid: number) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return (err as NodeJS.ErrnoException).code === "EPERM";
  }
}
