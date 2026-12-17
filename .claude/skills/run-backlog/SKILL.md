---
name: run-backlog
description: Works through BACKLOG.md items one at a time with no one watching. For each item an implementer agent opens a PR into dev, CI and a separate reviewer agent check it, and it merges automatically. Pass item IDs (e.g. "CL-4 CL-5") or nothing for every "To do" item in table order.
disable-model-invocation: true
---

# Run the backlog

You're the orchestrator. You don't write feature code. You start agents,
pass context between them, enforce the gates below and keep a log. Keep your
own context small: read agent reports, not their transcripts, and don't read
source files unless you have to make a decision.

Arguments: `$ARGUMENTS` (item IDs, or empty for every `To do` item).

## Preflight

Stop and tell the user if any of these fail:

1. `"$CLAUDE_PROJECT_DIR"/.claude/hooks/guard.sh` exists, so the guardrails
   are active. If it's missing, the session isn't running from a checkout
   that has them.
2. `gh auth status` succeeds.
3. `git fetch origin` works, and `origin/dev` has `.github/workflows/ci.yml`
   (`git show origin/dev:.github/workflows/ci.yml`).
4. `node -v` prints v24 or later and `npm -v` works, so agents can run the
   checks. If not, tell the user to run `nvm alias default 24`.
5. Build the queue from `git show origin/dev:BACKLOG.md`: the requested IDs,
   or every `To do` item in table order. Skip items that are `In progress`,
   `Blocked` or `Done`, and say so. Note each item's **Depends on:** IDs.

Then print the queue and start. Don't ask for confirmation.

## For each item

Before starting an item, check its **Depends on:** IDs against
`git show origin/dev:BACKLOG.md` (after the latest fetch). If any isn't
`Done`, mark the item **waiting** with the missing IDs, don't start it, and
move on. It doesn't count toward the stop rule below.

Keep counters: `fix_rounds` (max **2** per item; each round fixes CI and/or
review findings together).

### 1. Implement

Start an `implementer` agent with `isolation: "worktree"`. Its prompt must
contain:
- The item ID and its full `BACKLOG.md` section, copied from `origin/dev`.
- The previous item's handoff (or "First item in this run"), plus one line
  per item already merged in this run: `CL-<n> — <title> — PR #<n>`.
- "Today is <YYYY-MM-DD>."

If it reports `BLOCKED`, log the reason, mark the item **blocked** and move on.

### 2. CI

Get the PR's head SHA (`gh pr view <pr> --json headRefOid,headRefName`) and
find the CI run for that SHA:
`gh run list --branch <branch> --json databaseId,headSha,status -q '.[] | select(.headSha=="<sha>")'`
(poll every 15s, up to 2 minutes). Runs for older SHAs don't count. Wait
with `gh run watch <run-id> --exit-status` (timeout 600000; run it again if
it times out), then check the head SHA hasn't changed. If the run fails, get
the log with `gh run view <run-id> --log-failed | tail -150`. If you have rounds left,
`SendMessage` the same implementer with the failure; otherwise go to
**Give up**.

### 3. Review

Start a fresh `reviewer` agent (no worktree) with the PR number, the item's
`BACKLOG.md` section and, on re-reviews, the previous findings to verify.
Never reuse a reviewer.

- `APPROVE`: go to step 4. Keep any `minor` findings for the run summary.
- `REQUEST_CHANGES`: if you have rounds left, `SendMessage` the implementer
  with the unmet criteria and the `blocker`/`major` findings, then go back to
  step 2. Otherwise go to **Give up**.
- If the implementer disagrees with a finding, give its reasoning to the next
  reviewer, which settles it.

### 4. Merge

1. Check `gh pr view <pr> --json baseRefName -q .baseRefName` is `dev`, and
   `gh pr diff <pr> --name-only` doesn't include `.github/`, `.claude/`,
   `CLAUDE.md` or `AGENTS.md`. If either fails, go to **Give up**.
2. `gh pr merge <pr> --squash --auto --delete-branch`.
3. Wait for `gh pr view <pr> --json state -q .state` to be `MERGED`. If the
   merge is refused because the branch is behind `dev`, `SendMessage` the
   implementer to rebase onto `origin/dev` (regenerating its migration if
   `drizzle/` conflicts, as `CLAUDE.md` says), re-run checks and push. That
   doesn't use up a fix round.
4. Remove the item's worktree (`git worktree remove <path>`) and
   `git fetch origin`.
5. Save the implementer's `HANDOFF` for the next item.

### Give up

Leave the PR open. Comment on it (`gh pr comment`) with why it stopped and
the outstanding findings or failing check. Mark the item **needs attention**
and move on. Later items branch from `dev`, which doesn't include it.

Stop the whole run if two items in a row end in Give up or blocked, or if
something outside an item fails (auth, the network, a guard hook that keeps
blocking the same action). Don't work around a guard hook. A block means a
person has to decide.

## Finish

Report a table to the user: item, result (merged / needs attention /
blocked / waiting / skipped), PR link, fix rounds used. Under it, list the minor
review findings and follow-ups from the handoffs, everything from the
PRs' "Needs a person" sections (UI to look at, credentials to configure),
and every new dependency from the PRs' "New dependencies" sections. If a
`PushNotification` tool is available, send a
one-line summary.
