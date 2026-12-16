#!/bin/bash
# Tests for guard.sh. Run: .claude/hooks/guard_test.sh
# Builds a throwaway repository with an agent worktree in .claude/worktrees/,
# the way Claude Code lays them out, and checks what the guard allows.

guard=${GUARD:-"$(cd "$(dirname "$0")" && pwd)/guard.sh"}
tmp=$(mktemp -d)
trap 'rm -r "$tmp"' EXIT

main="$tmp/commander-lab"
wt="$main/.claude/worktrees/agent-1"
mkdir -p "$main/src/lib" "$main/.claude/hooks" "$main/.github/workflows"
touch "$main/src/lib/ai.ts" "$main/CLAUDE.md" "$main/AGENTS.md" "$main/.claude/settings.json" "$main/.github/workflows/ci.yml"
git -C "$main" init -q -b dev
git -C "$main" add -A
git -C "$main" -c user.name=t -c user.email=t@t commit -qm init
git -C "$main" worktree add -q -b cl-1-test "$wt"

fails=0

# expect <allow|block> <tool> <file_path or command>
expect() {
  local want=$1 tool=$2 arg=$3 input got
  if [[ "$tool" == Bash ]]; then
    input=$(jq -n --arg c "$arg" --arg d "$wt" '{tool_name:"Bash",cwd:$d,tool_input:{command:$c}}')
  else
    input=$(jq -n --arg t "$tool" --arg p "$arg" --arg d "$wt" '{tool_name:$t,cwd:$d,tool_input:{file_path:$p}}')
  fi
  if "$guard" <<<"$input" >/dev/null 2>&1; then got=allow; else got=block; fi
  if [[ "$got" != "$want" ]]; then
    echo "FAIL: expected $want, got $got: $tool ${arg#"$tmp"/}"
    fails=$((fails + 1))
  fi
}

# Edits inside a worktree are checked relative to the worktree.
expect allow Edit  "$wt/src/lib/ai.ts"
expect allow Write "$wt/src/lib/export.ts"
expect allow Write "$wt/src/new_dir/index.ts"
expect allow Edit  "$main/src/lib/ai.ts"
expect block Edit  "$wt/.claude/settings.json"
expect block Write "$wt/.claude/hooks/new.sh"
expect block Edit  "$wt/.github/workflows/ci.yml"
expect block Edit  "$wt/CLAUDE.md"
expect block Edit  "$main/.claude/settings.json"
expect block Edit  "$main/CLAUDE.md"
expect block Edit  "$wt/AGENTS.md"
expect block Bash "echo x > $wt/AGENTS.md"
expect block Edit  "$wt/src/../.claude/settings.json"
expect block Write "$wt/../../settings.json"
expect block Write "$wt/missing/../../../settings.json"

# Shell writes inside a worktree are checked the same way.
expect allow Bash "cat > $wt/src/lib/export.ts <<'EOF'"
expect allow Bash "cp $wt/src/lib/ai.ts $wt/src/lib/ai_old.ts"
expect allow Bash "sed -i '' 's/a/b/' $wt/src/lib/ai.ts"
expect allow Bash "git -C $wt diff -- src"
expect block Bash "cp x $wt/.claude/settings.json"
expect block Bash "echo x > $wt/CLAUDE.md"
expect block Bash "tee $main/.claude/settings.json"
expect block Bash "echo x > .claude/settings.json"
expect block Bash "cp x $wt/../settings.json"
expect block Bash "cp x $main/.claude/worktrees/../settings.json"

# Unchanged rules still apply.
expect block Bash "git push origin dev"
expect block Bash "git push --force origin cl-1-test"
expect allow Bash "git push -u origin cl-1-test"
expect block Bash "git commit --no-verify -m x"
expect block Bash "rm -rf $wt/src"
expect allow Bash "rm -rf .next"
expect allow Bash "rm -rf node_modules"
expect allow Bash "rm -rf .data"
expect block Bash "rm -rf ."
expect block Bash "rm -rf .next src"
expect block Bash "git push origin main"
expect block Bash "gh pr merge 3 --admin"

# Local secrets.
expect block Read  "$wt/.env.local"
expect block Read  "$main/.env"
expect allow Read  "$wt/.env.example"
expect allow Read  "$wt/src/lib/env.ts"
expect block Bash "cat .env.local"
expect block Bash "cat ../../../.env.local"
expect block Bash "grep KEY $main/.env.local"
expect block Bash "cp $main/.env.local $wt/.env.local"
expect block Bash "source .env"
expect allow Bash "cat .env.example"
expect allow Bash "cp .env.example .env.example.bak"
expect allow Bash "grep -rn process.env src"
expect allow Bash "npm install dotenv"

# Pull requests target dev only.
expect allow Bash "gh pr create --draft --base dev --title x --body-file b.md"
expect block Bash "gh pr create --base main --title x"
expect block Bash "gh pr create -B main --title x"
expect block Bash "gh pr edit 4 --base main"
expect block Bash "gh pr edit 4 --base dev"
expect allow Bash "gh pr edit 4 --body-file b.md"

if ((fails)); then
  echo "$fails failed"
  exit 1
fi
echo "all passed"
