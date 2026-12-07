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
5. **Findings:** under the headings **🔴 Must fix**, **🟡 Should improve**, **🟢 Nice to have**, every finding as **its own separate copy block** in the format below.
6. **Migrations and data notes** (only if any), and **Security notes** (only if any). Each real problem found here is also a finding under item 5 with the matching severity; this item is only the short context.
7. **What is done well** (short, specific).
8. **Whole review as one comment:** one copy block with the full review (format at the end of this section).

### Format of every finding (one issue = one block)

Every finding is **one separate fenced code block** that I can copy as it is and paste into the PR (a line comment in "Files changed", or a general comment). The block is the whole comment: nothing outside it is needed to understand it, and nothing inside it is meant for me only.

Every block has these four fields, **all mandatory, in this order, with exactly these labels**: **Severity**, **Location**, **Issue**, **Suggested fix**. A block with a missing field is not allowed; if I cannot fill one, I do not report the finding.

Template. The block is fenced with **four backticks** so the inner fence (the optional `suggestion`) survives copying:

````
**🔴 #N · short title (max ~10 words)**

**Severity:** 🔴 Must fix (blocks merge)
**Location:** `src/features/orders/routes.ts:42`
**Requirement:** `REQ-ID` _(only when a requirement or acceptance criterion is broken; otherwise leave this whole line out)_

**Issue:** what is wrong and why it matters (bug, security risk, rule from CLAUDE.md or a skill, failing test). Two or three sentences, concrete, naming the function, route, column or rule.

**Suggested fix:** the exact change to make, in plain words, specific to this code.

```suggestion
the replacement for the commented line(s)
```
````

Severity field, exactly one of:

- `🔴 Must fix (blocks merge)`: bugs, security problems, broken requirements, broken non-negotiables, failing checks, unsafe migrations.
- `🟡 Should improve (fix before merge if cheap, otherwise soon after)`: maintainability, missing tests for failure paths, layer or naming problems without a bug.
- `🟢 Nice to have (optional)`: small polish, readability, minor docs.

The first line of the block repeats the same marker (🔴 / 🟡 / 🟢) so the severity is visible in the PR even at a glance.

Rules:

- **One finding = one block.** Never merge two problems into one block. Between two blocks there is only a blank line; no explanations in between.
- **Number findings continuously** (#1, #2, #3...) across all severities, so I can answer "fix #1 and #4".
- **Location is real and verified:** a repo-relative path and the line number checked in the code, never a guess. A range is `file.ts:LINE-LINE`. More than one place: list each on its own line under Location. For a missing file, test or migration, give the file where it should exist (`path/to/new-file.ts (missing)`). For a commit message, give the short hash. For a problem with no single place, write `General` and say what it covers.
- **Issue and Suggested fix are specific to this code:** name the function, route, column or rule. No generic advice, no "consider", no "might".
- **`suggestion` block (GitHub "Apply suggestion" button) is optional.** Use it **only** when the fix replaces exactly the line(s) the comment is attached to, and the replacement is complete, valid code with the same indentation. If the fix is bigger, spans other files, or is only a description, use a normal fenced snippet (` ```ts `) or no snippet at all. Never use a `suggestion` block for a guess.
- Order inside each severity: highest impact first. If a severity has no findings, write "None." under its heading, with no empty block.
- Do not add anything to a block that is only for me (questions, "I think", process notes). Those go outside the blocks.

### The whole review as one comment (item 8)

After the finding blocks, give **one** four-backtick block with the whole review, ready to paste as a single general PR comment:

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

One bullet per finding, with the same number as its own block, so the summary and the line comments match. Leave out a heading that has nothing under it.

## 6. Then ask, and wait

"Do you want me to fix the Must fix items, draft the PR description with `/pr`, or post this as PR comments?" Do only what I choose. Fix only the items I name (by number, for example "fix #1 and #4"), explain each change, and re-run the checks afterwards. If I choose PR comments, post each finding block as its own line comment on the file and line given in its Location field (or as a general comment when the Location is `General`), plus the whole-review block as one general comment, and only after I say an explicit yes. Never push, never merge, and never post comments to GitHub without my explicit yes.
