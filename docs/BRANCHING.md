# Branching and release policy

Three long-lived branches:

| Branch | Role |
| --- | --- |
| `main` | The last version that was released and verified. Feature branches are cut from here. |
| `staging` | Integration. Feature branches are merged here first, by pull request. |
| `release` | Release candidate. Receives `staging` by pull request and is tested here. |

## Flow

1. Cut a feature branch from `main`: `git switch -c feature/<short-name> main`
2. Open a pull request from the feature branch into `staging`.
3. When `staging` is ready, open a pull request from `staging` into `release`.
4. Test `release`.
5. Only after `release` is tested and working, update `main` from `release` by pull request.

## Rules

- No direct commits to `main`, `staging` or `release`. Every change arrives by pull request.
- `main` is never ahead of `release`: nothing reaches `main` that was not tested on `release` first.
- Unit tests (`npm test`) must pass on a feature branch before its pull request is opened.
  The `Tests` workflow (`.github/workflows/test.yml`) runs them on every pull request into a long-lived branch.
- Because features are cut from `main` but merged into `staging`, a feature branch can lag behind work already
  on `staging`. Resolve conflicts in the feature branch's pull request, never by committing to `staging` directly.
