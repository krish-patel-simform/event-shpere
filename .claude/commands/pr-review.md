---
description: Review a branch or PR before merge (default: the current branch against develop): diff, lint/typecheck/tests, migrations, security, Definition of Done. Read-only report
argument-hint: [PR number | branch name]  (empty = the branch I am on, against develop)
allowed-tools: Read, Grep, Glob, Agent, Bash(git status*), Bash(git diff*), Bash(git log*), Bash(git branch*), Bash(git rev-parse*), Bash(git merge-base*), Bash(gh pr view*), Bash(gh pr diff*), Bash(pnpm lint*), Bash(pnpm typecheck), Bash(pnpm test*), Bash(pnpm exec drizzle-kit check*)
---

Review a pull request the way a senior reviewer would, **before it is merged**. Target from me: `$ARGUMENTS`. This is **read-only**: do not edit, commit, push or post anything until I answer the final question.

## 1. Pick what to review

- **No argument (default): the branch that is checked out now.** `git branch --show-current`; the base is `develop` (use `main` only if `develop` does not exist, checked with `git rev-parse --verify develop`).
- **A number** (`123`): the GitHub PR, with `gh pr view 123` and `gh pr diff 123` (base and head come from the PR).
- **A name**: that branch against the base above.
- If the branch is the base itself, or has no commits ahead of it, say "nothing to review" and stop. Uncommitted work (`git status`, staged and unstaged diff) is reviewed **separately** and labelled as "not committed yet".

## 2. Read the change

`git log <base>..HEAD --oneline`, `git diff <base>...HEAD --stat`, then the full diff and the full touched files (not only hunks). Read every new or changed **migration SQL** in `drizzle/` and check the journal and snapshots with `pnpm exec drizzle-kit check`. Get requirement IDs from the commit messages and the diff, and read their acceptance criteria in `docs/requirements-catalog.md` and `docs/poc-spec.md`.

## 3. Run the checks (report exact results)

`pnpm lint`, `pnpm typecheck`, `pnpm test`. If a check cannot run (environment, network), say so; never claim green when it is not.

## 4. Review against the project rules

Use `CLAUDE.md` and the skills that serve the touched areas (`backend-architecture`, `api-design`, `backend-security`, `database-drizzle`, `zod-validation`, `api-integration`, `component-development`, `ui-implementation`, `testing`, `git-workflow`). Look for:

- **Correctness:** wrong logic, missed edge cases, races, time zones, off-by-one in ranges, error paths.
- **Non-negotiables:** TypeScript strict and no `any`; Zod on request **and** response; auth + role + **ownership** on every protected route (deny by default); DTOs never raw rows; transactions for multi-step writes; no secrets or sensitive fields in responses; loading / empty / error states; accessibility; failures reported without PII.
- **Layers and imports:** route -> service -> repository; DB access only in repositories; a feature imports only `src/core` and other features' `index.ts`; `server-only` code never reaches the client barrel.
- **Migrations:** generated and committed **with** the code that needs them; destructive steps, data backfills, rollback story; never `drizzle-kit push`.
- **Tests:** the new behaviour and its failure paths are covered; tests would fail if the code were wrong.
- **Hygiene:** commits follow `type(scope): IDs summary`; no stray files (database dumps, `.env`, scratch files); docs and the requirements catalog updated.

When routes, auth, uploads, tokens, env or migrations changed, run `security-reviewer`; run `code-reviewer` for the general pass. They are read-only and can run in parallel. **Verify each finding yourself against the code** before it goes in the report, and drop what you cannot confirm.

## 5. Report in exactly this order

1. **Verdict:** Ready to merge / Fix first / Blocked, in one line with the main reason.
2. **Scope:** target, base, number of commits and files, and what is not committed.
3. **Checks run:** command -> result.
4. **Requirement status:** table ID | Met / Partial / Missing | note.
5. **Findings:** **Must fix**, then **Should improve**, then **Nice to have**, each finding in the paste-ready format below (one separate copy block per finding).
6. **Migrations and data notes** (only if any), and **Security notes** (only if any). Each real problem found here is also a finding in the paste-ready format under item 5, with the matching severity; this item is only the short context.
7. **What is done well** (short, specific).
8. **Whole review as one comment:** a single copy block with the full review for pasting as one general PR comment (format below).

### Paste-ready format for every finding

Every finding is shown as **two things, in this order**:

1. **A one-line tag, outside the block**, that tells me where to attach the comment:
   `#N · SEVERITY · path/from/repo/root.ts:LINE`
   (for a range use `file.ts:LINE-LINE`; for a general finding that has no single line, use `General`).
2. **A separate fenced code block that is the comment body itself.** It contains only what should appear in the PR, nothing else, so I can press the copy button and paste it into GitHub (a line comment in "Files changed", or a general comment) without editing.

Use exactly this template. The block is fenced with **four backticks** so the inner code fences survive copying:

```
#N · MUST FIX · src/features/orders/routes.ts:42
```

````
**🔴 Must fix: short title (max ~10 words)**

**Location:** `src/features/orders/routes.ts:42`
**Requirement:** `REQ-ID` _(only when a requirement or acceptance criterion is broken; otherwise leave this line out)_

**Issue:** what is wrong and why it matters (bug, security risk, rule from CLAUDE.md or a skill, failing test). Two or three sentences, concrete, naming the function, route, column or rule.

**Suggested fix:** the exact change to make, in plain words.

```suggestion
the replacement for the commented line(s)
```
````

Severity markers: 🔴 **Must fix**, 🟡 **Should improve**, 🟢 **Nice to have**. The tag line uses the same words in capitals (`MUST FIX`, `SHOULD IMPROVE`, `NICE TO HAVE`).

Rules:

- **One finding = one tag line + one block.** Never merge two problems into one block, and never put text between the tag line and its block.
- **The block must stand alone:** someone who reads only that block understands the problem, where it is and how to fix it. That is why Location is repeated inside the block, even though the tag line also has it.
- **Number findings continuously** (#1, #2, #3...) across all severities, so I can answer "fix #1 and #4".
- **Location is real and verified:** a repo-relative path and the line number you checked in the code, never a guess. For a missing file, test or migration, give the file where it should exist (`path/to/new-file.ts (missing)`) and tag it `General`. For a commit message, give the short hash and tag it `General`.
- **`suggestion` block (GitHub "Apply suggestion" button):** use it **only** when the fix replaces exactly the line(s) the comment is attached to and the replacement is complete, valid code. Its content must be the full replacement for those lines (same indentation). When the fix is bigger, spans other files, or only describes a change, replace it with a normal fenced snippet (` ```ts `) or leave the snippet out. Never use a `suggestion` block for a guess.
- Order inside each severity: highest impact first. If a severity has no findings, write "None." under its heading, with no empty block.
- Keep Issue and Suggested fix specific to this code; no generic advice.

### The whole review as one comment (item 8)

After the per-finding blocks, give **one** four-backtick block with the whole review, ready to paste as a single general PR comment:

```
## Review: <verdict in one line>

**Scope:** <target> → <base>, <N> commits, <N> files. <Not committed: ... if any>

**Checks:** `pnpm lint` ✅/❌ · `pnpm typecheck` ✅/❌ · `pnpm test` ✅/❌ (<exact result, e.g. 142 passed, 2 failed>)

**Requirements:** REQ-1 Met · REQ-2 Partial · REQ-3 Missing

### 🔴 Must fix
- **#1 short title**: `path:line`. Issue in one sentence. Fix in one sentence.

### 🟡 Should improve
- **#3 short title**: `path:line`. Issue. Fix.

### 🟢 Nice to have
- **#5 short title**: `path:line`. Issue. Fix.

### 👍 Done well
- <specific point>
```

One bullet per finding, using the same number as its own block, so the summary and the line comments match. Leave out a heading that has nothing under it.

## 6. Then ask, and wait

"Do you want me to fix the Must fix items, draft the PR description with `/pr`, or post this as PR comments?" Do only what I choose. Fix only the items I name (by number, for example "fix #1 and #4"), explain each change, and re-run the checks afterwards. If I choose PR comments, post each finding block as its own line comment on its file and line, plus the whole-review block as one general comment, and only after I say an explicit yes. Never push, never merge, and never post comments to GitHub without my explicit yes.
