# Contributing to SakooCloud

This guide is the same in every SakooCloud repository. It is the contract for how code gets from
your laptop to production. Read it once end to end; the rules marked **MUST** are not optional.

> **The one rule above all others: a merge to `main` is a production deploy.**
> There is no staging cluster. Whatever lands on `main` is built and rolled out to real customers
> within minutes. Nobody pushes to `main` directly. Everything reaches `main` through a reviewed
> pull request approved by the tech lead.

---

## 1. Roles and access

| Who | GitHub team | Access | May merge to `main` |
|---|---|---|---|
| Backend engineers | `backend-core-team` | **write** on backend repos, read on infra | No: open a PR, the lead merges |
| Frontend engineers | `front-core-team` | **write** on frontend repos | No: open a PR, the lead merges |
| Tech lead / owner | org owner | admin | **Yes**, after review |

Our GitHub plan does not let us enforce branch protection on private repositories, so `main`,
`staging` and `development` are protected **by this policy, not by a switch**. Your account
technically can push to them. You **MUST NOT**. A direct push to a protected branch is treated as
an incident: it is reverted, and it is discussed in the next review.

## 2. Branch model

Every repository uses one of two models. Which one is fixed per repository:

| Model | Repositories |
|---|---|
| **Three branches** (`development` → `staging` → `main`) | services: `api`, `account`, `operator`, `auth`, `cdn`, `console`, `admin`, `landing`, `docs` |
| **`main` only** | packages and tooling: `ui`, `shared-types`, `sdk`, `auth-js`, `cli`, `ai`, `buildpacks`, `base-images`, `app-templates`, `brand-kit`, `infra`, ... |

### `main`-only repositories

```
main  ◄── PR (lead approves) ── feature/<ticket>-<slug>
```

* These repos have only `main`. Do not create `staging` or `development` in them.
* Branch from the latest `main`. Keep it short-lived (ideally under 3 days).
* Open a PR into `main`. The lead reviews and merges.

### Three-branch repositories (api, account, operator, auth, cdn, console, admin, landing, docs)

```
feature/*  ──PR──►  development  ──PR──►  staging  ──PR──►  main
                    (integration)         (release         (production,
                                           candidate)       lead only)
```

| Branch | Purpose | Who merges into it | Deploys? |
|---|---|---|---|
| `development` | integration of finished features | any engineer on the repo, after 1 peer approval | no |
| `staging` | the next release, frozen for QA | engineer on the repo, after QA sign-off | no (no staging environment yet) |
| `main` | production | **tech lead only** | **yes, on merge** |

* Branch `feature/*` from `development`, PR back into `development`.
* Promote `development → staging` and `staging → main` with a PR titled
  `release: <short summary>`, merged with **"Create a merge commit"** (never squash a promotion,
  or the branches stop sharing history).
* Never commit straight to `development`, `staging` or `main`.

#### Keep the three branches in sync (MUST)

The rule, at all times: **everything in `main` is in `staging`, and everything in `staging` is in
`development`.** `development` may be ahead with work that is not released yet. No branch may ever
be missing something from the branch after it.

```
main  ⊆  staging  ⊆  development
```

Every promotion adds a merge commit to the target, and every hotfix lands on `main` first, so the
other branches fall behind **each time** unless someone syncs them. Whoever moved `main` or
`staging` (release, hotfix, or a push by the lead) syncs straight after:

```bash
git fetch origin
git push origin origin/main:refs/heads/staging          # fast-forward only
git push origin origin/staging:refs/heads/development   # fast-forward only
```

* These two pushes are the only direct pushes allowed on protected branches. They add no new code,
  and git rejects them if they would lose a commit. **Never** add `--force` or a `+`.
* Rejected (`non-fast-forward`)? That branch has work the source does not. Open a PR
  `main → staging` or `staging → development` titled `chore: back-sync <source>`, merge it with
  **"Create a merge commit"**, then continue with the next line.
* Never squash or rebase a promotion or a back-sync: the commits get new ids and the branches look
  different forever, even with the same code.

Check it before you start work and after every merge to `main`:

```bash
git fetch origin
git merge-base --is-ancestor origin/main origin/staging &&
git merge-base --is-ancestor origin/staging origin/development &&
echo "in sync" || echo "OUT OF SYNC: run the back-sync first"
```

Out of sync when you arrive? Fix that first, then start your feature.

### Which branch do I start from?

| I am working on | Branch from | PR into | Afterwards |
|---|---|---|---|
| Feature or normal fix in a three-branch repo | `development` | `development` | nothing, it ships with the next release |
| A bug found in QA on `staging` | `staging` | `staging` | back-sync `staging → development` |
| Production hotfix in a three-branch repo | `main` | `main` | back-sync `main → staging → development` |
| Anything in a `main`-only repo | `main` | `main` | nothing |

### AI agents

Coding agents (Claude Code, Codex, Cursor, ...) follow this guide like everybody else. Before the
first edit in a three-branch repo an agent fetches, runs the sync check above and picks the branch
from the table. After anything reaches `main` or `staging`, it runs the back-sync and reports the
result. The person who started the agent is responsible for what it pushes.

### Protected branches (all repos)

`main` always; `staging` and `development` in three-branch repos. On these branches you **MUST NOT**:
push directly (except the fast-forward back-sync above), force-push, rewrite history, or delete them.

### Branch names

```
feature/<ticket>-<short-slug>     new behaviour             feature/SC-142-bucket-quota
fix/<ticket>-<short-slug>         bug fix                   fix/SC-150-otp-cooldown
hotfix/<short-slug>               urgent production fix     hotfix/payment-callback-500
chore/<short-slug>                deps, tooling, refactor   chore/bump-nest-11
docs/<short-slug>                 documentation only        docs/contributing
```

Lowercase, hyphens, no personal names, no dates.

## 3. Commits

We use [Conventional Commits](https://www.conventionalcommits.org/).

```
<type>(<scope>): <imperative summary, max ~72 chars>

<why this change is needed, what it changes, anything a reviewer must know>

Refs: SC-142
```

Types: `feat`, `fix`, `perf`, `refactor`, `test`, `docs`, `build`, `ci`, `chore`, `revert`.
Breaking change: `feat(api)!: ...` plus a `BREAKING CHANGE:` footer.

* One logical change per commit. Don't mix a refactor with a behaviour change.
* The summary says **what**; the body says **why**.
* Never commit generated files, build output, `.env` files, keys, tokens, kubeconfigs, dumps.
* Do not change `git config user.*` to anything but your own identity.

## 4. Pull requests

### Before you open one

* [ ] Rebased on the latest target branch; no merge commits from the target inside your branch.
* [ ] Builds, lints and type-checks locally with zero new warnings.
* [ ] Tests added or updated for the change, and passing.
* [ ] No secrets, no debug logs, no commented-out code, no stray `TODO` without a ticket.
* [ ] No task-only plans, scratch files, handoffs or review notes left in the diff.
* [ ] Database migration, if any, is backward compatible (see §6).
* [ ] UI change: screenshots or a short recording (desktop and mobile, light and dark).

### Size

Aim for **under ~400 changed lines** (excluding lockfiles and generated code). Bigger changes are
split into a stack of PRs or hidden behind a feature flag. A PR that cannot be reviewed in one
sitting will be sent back.

### Title and description

Title follows the commit format: `fix(billing): stop double charge on retry`.
The description uses the PR template: **what**, **why**, **how it was tested**, **risk and
rollback**, **screenshots**. Link the ticket.

### Drafts

Open early as a **Draft** for design feedback. Mark *Ready for review* only when the checklist
passes.

## 5. Code review

### For authors

* You own getting your PR merged: answer every comment, resolve threads you addressed, re-request
  review after changes.
* Don't argue in circles: after two rounds on one point, talk it through live, then write the
  outcome in the thread.

### For reviewers

* First response within **one working day**. Small PRs faster.
* Review for, in order: **correctness → security → data safety → design → tests → readability**.
  Style nits that a linter could catch are not blocking.
* Prefix comments so intent is clear: `blocking:`, `suggestion:`, `nit:`, `question:`.
* Approve only what you understand. "LGTM" without reading is worse than no review.

### What gets a PR rejected

* Money, auth, permissions or tenant isolation changed without tests.
* A migration that breaks the currently running version.
* Secrets or customer data anywhere in the diff, logs or screenshots.
* Silent error swallowing (`catch {}` with no handling), unbounded queries, N+1 loops on hot paths.
* New dependency without a reason (see §8).

### Merging

**Which merge button?** The PR decides, not taste. Rebase and squash give commits new ids; that is
harmless for a branch you delete, and splits two branches that both live on.

| PR | Button | `gh` |
|---|---|---|
| Your own branch (`feature/*`, `fix/*`, `hotfix/*`, `chore/*`, `docs/*`) into its target | **Rebase and merge** ("Squash and merge" for a noisy branch) | `gh pr merge --rebase` |
| Promotion: `development → staging`, `staging → main` | **Create a merge commit**, always | `gh pr merge --merge` |
| Back-sync PR: `main → staging`, `staging → development` | **Create a merge commit**, always | `gh pr merge --merge` |

Rule of thumb: the source branch is deleted after the merge → rebase. It lives on → merge commit.
Rebased a promotion by mistake? Do not force-push: open the back-sync PRs of §2 with a merge commit.

* PRs into `main`: **merged by the tech lead only**.
* PRs into `development`/`staging` (three-branch repos): merged by the author after the required approval.
* Delete the branch after merge, and any worktree or temporary agent file made for it.
* Three-branch repos: after any merge into `main` or `staging`, run the back-sync (§2). The merge is not
  finished until the branches are in sync.
* Merge to `main` only when someone can watch the rollout (see §7). No merges late on Friday
  or right before a holiday unless it's a hotfix.

## 6. Database and API changes

* **Expand → migrate → contract.** Add columns/tables first; switch code to them in a later
  release; drop the old ones in a release after that. Never rename or drop in the same release
  that stops using a column.
* Migrations run automatically before the new version starts. If a migration fails, the rollout
  stops and the old version keeps serving: fix forward with a new PR.
* Public API: additive changes only. Removing or renaming a field or endpoint needs a versioned
  replacement and a deprecation window.
* Never edit a migration that has already reached `main`. Write a new one.

## 7. From merge to production

```
merge to main → CI builds the image → CI records the new image tag in the infra repo
             → the GitOps controller rolls it out (migrations first, where they exist)
```

After you (or the lead) merge:

1. Watch the CI run for that commit until it is green.
2. Watch the rollout until the service is *Synced* and *Healthy*.
3. Check the service logs for new errors for ~10 minutes.
4. If something is wrong, say so in the team channel **immediately**: don't silently push a fix.

Rollback is a PR that restores the previous image tag in the infra repo (the lead does this).
Clicking "rollback" in a UI is not a rollback: git wins on the next sync.

Environment values, replicas and resources live in the infra repo and change through a PR there,
never by hand in the cluster.

## 8. Security

* **Secrets** never go in git, PRs, issues, chat, screenshots or logs. If one leaks, tell the lead
  at once: the secret is rotated, not just deleted from history.
* **Dependencies**: add one only when the platform or an existing dependency can't do the job.
  Pin exact versions, commit the lockfile, and read the package's install scripts. Malicious
  `postinstall` scripts are a real attack path: new dependencies are reviewed like code.
* **Input** from users, webhooks and other services is untrusted: validate at the boundary.
* **Tenant isolation**: every query on customer data is scoped to the caller's account/project.
  Code that can read across tenants needs an explicit review comment from the lead.
* **Logs** never contain passwords, tokens, full card or national ID numbers, or OTP codes.
* Report vulnerabilities privately to the lead, not in a public issue.

## 9. Hotfixes

For a production-breaking bug only:

1. Branch `hotfix/<slug>` from `main`.
2. Smallest possible fix plus a test. PR to `main`, ping the lead: reviewed and merged right away.
3. Three-branch repos: back-sync `main → staging → development` straight after the merge (§2), so the
   fix isn't lost on the next promotion.
4. Write a short post-incident note (what broke, why, how we'll prevent it) within two days.

## 10. Quality bar

* **Tests**: every bug fix comes with a test that fails without the fix. Business rules (billing,
  quotas, permissions) have unit tests; external integrations are mocked at the boundary.
* **Types**: no `any` / untyped escape hatches without a comment saying why.
* **Errors**: fail loudly and specifically; return useful messages to users, details to logs.
* **Performance**: paginate lists, index what you filter on, no unbounded loops over remote calls.
* **Readability**: clear names over comments; comments explain *why*, not *what*.
* **UI**: shared components and design tokens only; Persian text never in monospace; check RTL,
  mobile, light and dark.

## 11. When GitHub is unreachable

If GitHub is cut off from Iran, the lead switches development to our internal Git server and
announces it. The flow above stays the same (branches, PRs, lead approval); only the remote
changes. On the internal server `main` is technically locked: only the lead can approve and merge.

## 12. Getting help

Stuck for more than an hour? Ask. Unsure whether something is safe to merge? It isn't yet: ask.
Internal runbooks (access, debugging production, deploys) live in the internal docs repository.
