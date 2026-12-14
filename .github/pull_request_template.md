<!-- Title: <type>(<scope>): <summary>   e.g. fix(billing): stop double charge on retry -->

## What

<!-- One or two sentences. Link the ticket: Refs SC-123 -->

## Why

<!-- The problem this solves. -->

## How it was tested

<!-- Commands run, cases covered, screenshots for UI (desktop + mobile, light + dark). -->

## Risk and rollback

<!-- What could break in production? Migration? How do we roll back? -->

## Checklist

- [ ] Target branch is right (`main` for backend; `development` for frontend features)
- [ ] Rebased on the target branch; builds, lints, type-checks, tests pass
- [ ] Tests added/updated
- [ ] No secrets, customer data, debug logs or commented-out code
- [ ] Migration (if any) is backward compatible with the running version
- [ ] Frontend repo and target is `main` or `staging`: I will run the back-sync after merge (CONTRIBUTING §2)
- [ ] I will watch the rollout after merge (merge to `main` = production deploy)
