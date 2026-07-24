---
title: 'Fix logout redirecting to hard-coded localhost:3000'
type: 'bugfix'
created: '2026-07-24'
status: 'done'
route: 'one-shot'
---

# Fix logout redirecting to hard-coded localhost:3000

## Intent

**Problem:** Logging out redirected to `http://localhost:3000/login` regardless of where the app was running — the dev server runs on port 4200 and deployed environments run on their own domains, so the redirect landed on a dead host. Root cause: NextAuth v5 builds the absolute `signOut({ redirectTo })` URL from `NEXTAUTH_URL`, which was set to `http://localhost:3000` in `.env.local` (nothing was hard-coded in source).

**Approach:** Correct `NEXTAUTH_URL` to `http://localhost:4200` locally; harden the zod env schema to strip trailing slashes (all consumers concatenate paths directly); document in `.env.example` and the README that `NEXTAUTH_URL` must match the URL users actually visit per environment, including the Google OAuth redirect-URI implication. Each deployed environment (staging/prod) must set its own correct `NEXTAUTH_URL` — that is an ops step outside this repo.

## Suggested Review Order

1. [.env.example](../../.env.example) — the per-environment contract: `NEXTAUTH_URL` guidance, Google redirect-URI note, missing `CRON_SECRET` added.
2. [src/lib/env.ts](../../src/lib/env.ts) — trailing-slash normalization on `NEXTAUTH_URL`.
3. [README.md](../../README.md) — env-var table: `NEXTAUTH_URL` warning + `CRON_SECRET` row.
4. `.env.local` (gitignored, not in diff) — `NEXTAUTH_URL` now `http://localhost:4200`.
