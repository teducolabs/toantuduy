---
baseline_commit: 53d025d
---

# Story 7.5: Initial Question Corpus Seed

Status: review

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a developer,
I want a structured fixture-based seed that loads a usable question corpus into the database,
So that the practice flow works out-of-the-box in staging and production without manual data entry.

## Acceptance Criteria

1. **Given** `prisma/fixtures/` contains structured JSON fixture files, **when** `prisma db seed` is run, **then** all `Skill` and `Question` records from fixtures are upserted without errors; running seed twice is idempotent (AD-12).
2. **And** the seed contains at least 5 Questions per `GradeBand × Skill × difficultyLevel` combination — 3 Grade Bands × 4 Skills × 5 Difficulty Levels = 60 cells (A-13). *(See D1: ≥5 per cell × 60 cells = ≥300 questions total; the epics line "≥60 seed questions" counts cells, not questions.)*
3. **And** each fixture `Question` has: `prompt` (Vietnamese text), `choices` (JSON array of 2–4 options), `correctAnswer`, `skillCode`, `gradeBand`, `difficultyLevel`; `imageUrl` is `null` for all seed questions.
4. **And** `prisma/seed.ts` upserts `Skill` records by `code` first, then upserts `Question` records; no hard-coded IDs anywhere.
5. **And** seeding runs automatically in the staging deploy pipeline; it is opt-in (not auto-run) in production.

## Design Decisions (resolved during story creation — do not re-litigate)

- **D1 — Corpus size: ≥5 Questions per cell → ≥300 questions total.** The authoritative rule is epics.md line 138 / AC #2: "min 5 Questions per cell". There are 3 GradeBands × 4 Skills × 5 DifficultyLevels = **60 cells**, so ≥5/cell = **≥300 questions**. The epics phrase "= ≥60 seed Questions minimum" is an arithmetic slip (60 is the cell count). Do NOT chase PRD A-13's "≥50 per cell" — that is an explicitly provisional content-lead target for a future content sprint (prd.md lines 505, 524), not this story. Current fixture: exactly **3 per cell (180 questions)** in `prisma/fixtures/questions.json` — keep all 180 (they're validated content), author **≥2 new per cell (≥120 new questions)**.
- **D2 — Idempotency requires a natural upsert key: add `Question.seedKey String? @unique` via migration.** Today `seedQuestions()` is delete-and-recreate — it wipes ALL `SessionAnswer` and `AssignmentSetQuestion` rows on every run (prisma/seed.ts:58-60), which is catastrophic in staging/production and violates AC #1's "upserted". `Question` has no natural business key, and AC #4 bans hard-coded IDs. Resolution: a stable, human-readable **business key** per fixture (exactly the `Skill.code` pattern): `seedKey` like `"pattern-recognition-g1-d1-001"`. Nullable (admin-created questions from 7.4 have `seedKey: null` — the CRUD actions are NOT touched), unique, migration is additive and safe on existing rows. Upsert `where: { seedKey } `. A seedKey is not a hard-coded ID — `Question.id` stays `@default(cuid())` everywhere.
- **D3 — Split the seed: new production-safe `prisma/seed-corpus.ts` + slimmed dev `prisma/seed.ts`.** `seed-corpus.ts` seeds ONLY Skills (upsert by `code`), Questions (upsert by `seedKey`), and GlobalConfig defaults (create-only, D4) — no dev accounts, no `NODE_ENV=production` refusal (it is deliberately production-runnable). `prisma/seed.ts` keeps the dev sample accounts + `NODE_ENV=production` refusal and calls the shared corpus logic — so `prisma db seed` (AC #1) still seeds everything in dev. Shared logic lives in `prisma/corpus-seeder.ts` (exported functions, no side effects at import) so both entry points reuse it. **Delete the destructive `deleteMany` block entirely** — upserts make it unnecessary.
- **D4 — GlobalConfig seeding becomes create-only (`update: {}`).** Current `seedGlobalConfig` overwrites `value` on every run (seed.ts:85-90) — running in staging would clobber admin-tuned `SESSION_QUESTION_COUNT` (Story 7.3's panel) on every deploy. Change to `upsert({ where: { key }, update: {}, create: { key, value } })` for `FREE_TIER_DAILY_ALLOTMENT: '5'` and `SESSION_QUESTION_COUNT: '10'`. Do NOT seed `SESSION_TIME_LIMIT_MINUTES` — `global-config-repository.ts` treats a missing key as "no limit", which is the correct default. This closes the Epic-1 action item "Own GlobalConfig seed/bootstrap step … Story 3.2/7.5".
- **D5 — Staging auto-seed / production opt-in via env var `SEED_CORPUS_ON_DEPLOY`.** `seed-corpus.ts` starts with: if `process.argv` does NOT include `--force` AND `process.env.SEED_CORPUS_ON_DEPLOY !== 'true'` → log "corpus seed skipped (SEED_CORPUS_ON_DEPLOY not set)" and `process.exit(0)`. Build script becomes `"build": "prisma migrate deploy && tsx prisma/seed-corpus.ts && next build"` — on staging (where Toan sets `SEED_CORPUS_ON_DEPLOY=true` in Vercel env) it seeds on every deploy; in production (var unset) it no-ops. Production opt-in = run `pnpm db:seed:corpus` manually (new script: `"db:seed:corpus": "dotenv -e .env.local -- tsx prisma/seed-corpus.ts --force"` — locally against whichever DB `.env.local` points at; for production, run `tsx prisma/seed-corpus.ts --force` with production `DATABASE_URL` exported). Do NOT add `SEED_CORPUS_ON_DEPLOY` to `src/lib/env.ts` — that file is fail-fast-required runtime app env (7.4 D4 lesson: a new required var breaks every environment); the seed script reads `process.env` directly and the var is optional.
- **D6 — Fixture files reorganized per-skill; existing 180 questions kept and back-filled with seedKeys.** Replace the single `questions.json` with four files the existing loader pattern already supports (`readdirSync(...).filter(endsWith('.json'))` flat-maps all files): `pattern-recognition.json`, `spatial-reasoning.json`, `classification.json`, `word-problem.json`. Each existing question keeps its exact `prompt`/`choices`/`correctAnswer` content and gains a `seedKey`. seedKey convention: `{skillCode}-g{1|2|3}-d{1..5}-{001..}` — deterministic, sorted, greppable. New corpus target per file: ≥75 questions (3 grades × 5 difficulties × ≥5).
- **D7 — Fixtures are validated before any DB write; validation is a pure, tested module.** New `prisma/fixture-validation.ts` (pure, zero Prisma/Next imports) exporting a zod schema + `validateFixtures(fixtures, knownSkillCodes)`: `seedKey` non-empty matching `/^[a-z-]+-g[1-3]-d[1-5]-\d{3}$/` and **unique across all files**; `skillCode` ∈ known codes; `gradeBand` ∈ `GRADE_1|GRADE_2|GRADE_3`; `difficultyLevel` int 1–5; `prompt` trimmed non-empty; `choices` 2–4 distinct trimmed non-empty strings; `correctAnswer` a member of `choices`; `imageUrl` strictly `null` (AC #3). Also enforce **seedKey↔content consistency**: the seedKey's embedded grade/difficulty/skill segments must match the record's fields (prevents silent mis-cell placement). The seeder calls this and aborts with file+seedKey context on any violation. zod v4 is already a dependency.
- **D8 — Corpus coverage is enforced by a vitest test, not by trust.** New `prisma/fixtures.test.ts`: loads all fixture JSON files from disk, runs `validateFixtures`, then asserts every one of the 60 `gradeBand × skillCode × difficultyLevel` cells has **≥5** questions, and that no duplicate `prompt` exists within a cell. This makes AC #2 mechanically verifiable and permanently guards the corpus against regression. Vitest's default include picks up `prisma/*.test.ts` (config has no custom include; environment `node`).
- **D9 — Seed-resurrection semantics are intended behavior.** With upsert-by-seedKey, an admin who deletes a seeded question (7.4 delete action) will see it recreated on the next staging deploy. This is correct for v1: fixtures are the source of truth for seeded content; permanent removal = remove from the fixture file. Admin **edits** to a seeded question ARE overwritten by the next seed run too (upsert `update` writes fixture content). Document in the seed-corpus.ts header comment. Ongoing net-new authoring belongs in `/admin/questions` (AD-12) — those rows have `seedKey: null` and are never touched by the seeder.
- **D10 — One-time dev-DB cleanup note (not code).** Existing dev DBs contain the 180 old seed questions with `seedKey = null`; the new seeder cannot distinguish them from admin-authored content, so it must NOT auto-delete null-seedKey rows. After this story lands, dev machines should run `npx prisma migrate reset` once (re-runs migrations + `prisma db seed`) to avoid a duplicated corpus. Staging/production have never been corpus-seeded — no cleanup needed there. Flag for Toan in Task 6.
- **D11 — Content authoring rules for the ≥120 new questions (Vietnamese, data not UI).** Vietnamese text in fixture JSON is question DATA, not UI strings — the locale-file rule does not apply (same as the existing 180). Rules: age-appropriate for the grade band (Lớp 1/2/3); difficulty must visibly progress 1→5 within each grade×skill (bigger numbers, more steps, subtler patterns); every question is answerable from prompt text alone (`imageUrl` is null — no "look at the picture" prompts); 3–4 choices preferred (2 only where binary is natural); plausible distractors (common off-by-one / mis-categorization errors); no duplicate prompts within a cell (D8 test enforces); follow the tone/format of the existing 180 (e.g. "Điền số còn thiếu vào dãy: …"). Skills: `pattern-recognition` (dãy số/hình quy luật), `spatial-reasoning` (hình khối, vị trí, xoay/lật), `classification` (nhóm/loại, "cái nào khác"), `word-problem` (bài toán có lời văn đọc hiểu).
- **D12 — Scope fence.** NO changes to: admin CRUD actions/UI (7.4), `question-repository.ts`, `getQuestionsForSession`/adaptive difficulty, `src/lib/env.ts`, `src/locales/vi/*`, domain layer, any `src/app/` surface. ONE migration (additive `seedKey` column). NO new npm dependencies (tsx, zod, dotenv-cli all present). NO CSV/bulk import (SPINE line 398 defers it). NO seeding of dev sample accounts outside `prisma/seed.ts`. `imageUrl` stays `null` for all fixtures — no Supabase Storage involvement in this story.

## Tasks / Subtasks

- [x] Task 1: Migration — `Question.seedKey` (AC: #1, #4)
  - [x] 1.1 Add `seedKey String? @unique // stable fixture business key (Story 7.5); null for admin-authored questions` to `model Question` in `prisma/schema.prisma` (model at lines 140–157).
  - [x] 1.2 `npx prisma migrate dev --name add_question_seed_key` (uses direct `DATABASE_URL` — dev DB). Verify the generated SQL is additive only (ADD COLUMN + CREATE UNIQUE INDEX). `npx prisma generate` runs via postinstall/migrate.
- [x] Task 2: Fixture corpus — reorganize + author to ≥5 per cell (AC: #2, #3)
  - [x] 2.1 Split `prisma/fixtures/questions.json` into `pattern-recognition.json`, `spatial-reasoning.json`, `classification.json`, `word-problem.json`, preserving all 180 existing questions byte-for-byte in content and adding `seedKey` per D6 convention (`{skillCode}-g{n}-d{n}-001..003` for existing rows, ordered as they appear). Delete `questions.json` after the split.
  - [x] 2.2 Author ≥2 new questions per cell (≥120 new, seedKeys `...-004`, `...-005`, …) following D11 content rules. Every new record: `seedKey`, `skillCode`, `gradeBand`, `difficultyLevel`, `prompt`, `imageUrl: null`, `choices` (2–4 distinct), `correctAnswer` (member of choices).
  - [x] 2.3 Sanity-check totals: ≥300 questions, 60/60 cells at ≥5 (Task 4's test proves it mechanically).
- [x] Task 3: Fixture validation module + corpus tests (AC: #1, #2, #3)
  - [x] 3.1 New `prisma/fixture-validation.ts` (pure; imports zod only): `questionFixtureSchema`, `type QuestionFixture` (move/extend the interface currently inlined in seed.ts:21-29 — add `seedKey: string`), `validateFixtures(fixtures: unknown[], knownSkillCodes: string[]): QuestionFixture[]` implementing every D7 rule (schema per-record + cross-record seedKey uniqueness + seedKey↔field consistency). Throw `Error` with seedKey/index context on first violation set.
  - [x] 3.2 New `prisma/fixture-validation.test.ts`: happy path; each rejection — unknown skillCode, bad gradeBand, difficulty 0/6/1.5, empty prompt, 1 choice, 5 choices, duplicate choices, correctAnswer not in choices, `imageUrl: 'https://…'` (non-null), malformed seedKey, duplicate seedKey, seedKey grade/difficulty/skill mismatch vs record fields.
  - [x] 3.3 New `prisma/fixtures.test.ts` (D8): read all `prisma/fixtures/*.json` from disk (`readdirSync` + `readFileSync`, same pattern as the seeder), run `validateFixtures` against the four known skill codes, assert all 60 cells ≥5 questions and no duplicate prompt within a cell.
- [x] Task 4: Corpus seeder — shared module + production-safe entry (AC: #1, #4, #5)
  - [x] 4.1 New `prisma/corpus-seeder.ts` exporting (takes a `PrismaClient` arg; no top-level side effects): `SKILLS` (move the const from seed.ts:14-19), `loadQuestionFixtures()` (move from seed.ts:41-45; now returns validated fixtures via `validateFixtures`), `seedSkills(db)` (upsert by `code` — unchanged logic), `seedQuestions(db)` (**rewritten**: resolve `skillIdByCode` map, then per fixture `db.question.upsert({ where: { seedKey }, update: { prompt, imageUrl, choices, correctAnswer, skillId, gradeBand, difficultyLevel }, create: { seedKey, ...same } })` — NO deleteMany anywhere), `seedGlobalConfigDefaults(db)` (create-only per D4).
  - [x] 4.2 New `prisma/seed-corpus.ts` (entry): header comment documenting D9 resurrection semantics + D5 gating; skip-unless-enabled guard (D5: `--force` argv OR `SEED_CORPUS_ON_DEPLOY === 'true'`, else log + exit 0); then `seedSkills` → `seedQuestions` → `seedGlobalConfigDefaults`; log counts (`Seeded N skills, M questions upserted`); `main().catch(exit 1).finally($disconnect)` shape copied from seed.ts:167-172.
  - [x] 4.3 Rework `prisma/seed.ts`: keep the `NODE_ENV=production` refusal and all dev sample-account functions unchanged; replace its local `SKILLS`/`loadQuestionFixtures`/`seedSkills`/`seedQuestions`/`seedGlobalConfig` with imports from `corpus-seeder.ts`; update the header comment (corpus is now real content, not dev-only). Running `prisma db seed` twice must produce identical DB state (AC #1).
- [x] Task 5: Pipeline wiring (AC: #5)
  - [x] 5.1 `package.json`: `"build": "prisma migrate deploy && tsx prisma/seed-corpus.ts && next build"`; add `"db:seed:corpus": "dotenv -e .env.local -- tsx prisma/seed-corpus.ts --force"`. `prisma.seed` config stays pointing at `prisma/seed.ts`.
  - [x] 5.2 Verify locally that `pnpm build` with `SEED_CORPUS_ON_DEPLOY` unset no-ops the seed step (log line + exit 0) and still builds.
- [x] Task 6: Full gate + verification & handoff notes (AC: all)
  - [x] 6.1 Full gate OUTSIDE the CLI sandbox (7.1 convention): `npx vitest run` (baseline **494 green** post-7.4 + new fixture/corpus tests, zero regressions), `npx tsc --noEmit`, `npx eslint` on changed files, `npx next build` (needs real env; note the build now runs the gated seed step).
  - [x] 6.2 Idempotency proof (dev DB): run `pnpm db:seed` twice; second run completes without error; `select count(*) from "Question" where "seedKey" is not null` identical after both runs (≥300); no `SessionAnswer` rows deleted (create a session answer first if DB is fresh).
  - [x] 6.3 **One-time steps for Toan (flag, don't fake — flagged in Completion Notes, NOT done by agent):** (a) set `SEED_CORPUS_ON_DEPLOY=true` in the STAGING Vercel environment only — production stays unset (opt-in = `db:seed:corpus` run manually, D5); (b) on dev machines, run `npx prisma migrate reset` once to drop the 180 legacy null-seedKey questions (D10); (c) browser smoke: student session still serves questions; `/admin/questions` lists the new corpus.

## Dev Notes

### CRITICAL — current state of files being modified

- **`prisma/seed.ts`** — dev-only entry (refuses `NODE_ENV=production`, seeds sample accounts with a public password). `seedQuestions()` (lines 47–77) is **destructive**: `deleteMany` on `SessionAnswer`, `AssignmentSetQuestion`, `Question` then re-creates — this MUST be removed (D2/D3); it was an acknowledged dev-only shortcut ("acceptable here per AD-12 — not production content", line 52-57). `seedGlobalConfig()` (79–91) overwrites values — becomes create-only (D4). `seedSkills` (31–39) is already correct upsert-by-code — move as-is. Account seeding functions (93–138) untouched.
- **`prisma/fixtures/questions.json`** — single file, 180 questions, exactly 3 per cell, shape `{ skillCode, gradeBand, difficultyLevel, prompt, imageUrl: null, choices: string[], correctAnswer }` — no `seedKey` yet. Content is good; keep it (D6).
- **`prisma/schema.prisma`** — `Question` (140–157): no seedKey; `@@index([gradeBand, skillId, difficultyLevel])` is the session hot path — do not touch it. `Skill.code` is `@unique` (line 133). `GlobalConfig` (220–225): string `value`, keys documented in comment.
- **`package.json`** — `"build": "prisma migrate deploy && next build"`; `prisma.seed` + `db:seed` both run `dotenv -e .env.local -- tsx prisma/seed.ts`. **Package manager is pnpm** (`pnpm-lock.yaml`; npm install fails with unrelated ERESOLVE — 7.4 Debug Log). tsx, zod v4, dotenv-cli already installed.
- **`vercel.json`** — region + cron only; deploys build via the package.json `build` script, so the seed step rides that script (D5).
- **Consumers that must keep working (verify-only, no edits):** `getQuestionsForSession`/`listQuestionsForLibrary`/`countQuestionsInGradeBand` (`src/infrastructure/repositories/question-repository.ts`) and the 7.4 admin CRUD actions — the `seedKey` column is additive+nullable, so all existing creates/reads are unaffected by construction.

### Architecture compliance

- **AD-12**: initial corpus via `prisma/seed.ts` from structured JSON fixtures in `prisma/fixtures/`; ongoing authoring via `/admin/questions` CRUD; `imageUrl` fully-qualified CDN URL or `null`. [Source: ARCHITECTURE-SPINE.md lines 116–120]
- **DB connection rule**: `prisma migrate` and `prisma db seed` use direct `DATABASE_URL`; runtime uses `DATABASE_URL_POOLED`. The seed scripts instantiate a bare `new PrismaClient()` (default datasource = `DATABASE_URL`) — correct as-is; both vars already exist in Vercel env. [Source: ARCHITECTURE-SPINE.md line 66; project-context.md]
- **v1 Skill Enumeration**: four skills, `code` is the upsert key — `pattern-recognition`, `spatial-reasoning`, `classification`, `word-problem`; `prisma/seed.ts` upserts all four by `code` BEFORE Questions (AC #4). Every Question has exactly one `skillId`. [Source: epics.md lines 129–138; PRD addendum "v1 Skill Enumeration"]
- **No hard-coded IDs** (AC #4): fixtures reference skills by `skillCode`, resolved to `skillId` at seed time via the DB; `seedKey` is a business key like `Skill.code`, not an ID (D2).
- **Data-shape contract**: `choices` MUST be a plain JSON array of strings — the student surface casts `Array.isArray(choices) ? (choices as string[]) : []` (`src/app/(student)/session/[sessionId]/page.tsx:51`) and compares `correctAnswer` by string membership. Fixture validation enforces this (D7).

### Reuse — do NOT reinvent

| Need | Reuse | Where |
|---|---|---|
| Skill upsert-by-code | existing `seedSkills` | `prisma/seed.ts:31-39` (move to corpus-seeder) |
| Fixture dir loader | existing `loadQuestionFixtures` | `prisma/seed.ts:41-45` (move; multi-file already supported) |
| Seed entry shape (`main/catch/finally`) | existing pattern | `prisma/seed.ts:140-172` |
| Fixture record schema idiom | 7.4 `questionSchema` zod shapes (choices 2–4 distinct, correctAnswer member `.refine`) | `src/app/admin/questions/actions.ts` |
| GlobalConfig key names/defaults | repository constants | `src/infrastructure/repositories/global-config-repository.ts:3-4` |
| Existing 180 questions' content & tone | current fixture | `prisma/fixtures/questions.json` |

### Testing

- Vitest 4.x, node environment, co-located `*.test.ts`; default include covers `prisma/*.test.ts` (no custom `include` in `vitest.config.ts`). Baseline: **494 tests green** (post-7.4) — zero regressions allowed.
- New tests are **pure/file-system only** (fixture validation + corpus coverage) — no Prisma mocking needed; do NOT unit-test the seeder's DB calls (repo convention: seed scripts are verified by the Task 6.2 idempotency run, not mocks).
- 7.4 lesson: if any module-level mock is ever needed, use `vi.hoisted()` (hoisting failure bit 7.4 first run).
- Full gate runs OUTSIDE the CLI sandbox (sandboxed runs hang on this machine — 7.1 Debug Log convention).

### Previous story intelligence (7.4, 2026-07-24)

- **pnpm, not npm** — `pnpm add`/`pnpm install`; a stray `package-lock.json` must never be committed.
- Full-gate discipline (vitest + tsc + eslint + next build, outside sandbox) = definition of done; record results in Debug Log. `next build` runs `prisma migrate deploy` — needs real env vars locally (and after Task 5.1 it also runs the gated seed step).
- Manual/browser verifications get an explicit "needs manual pass by Toan" note — never claimed as verified (Epic 2 retro convention).
- 7.4 wrote the admin CRUD this story must not disturb: `createQuestion` writes no `seedKey` (→ null), delete guard returns `QUESTION_IN_USE` on P2003 — seeded questions referenced by sessions can't be admin-deleted, which is compatible with D9.
- Documented deviations are acceptable when the spec has a gap — state them in Completion Notes.

### Project structure notes

- New: `prisma/corpus-seeder.ts`, `prisma/seed-corpus.ts`, `prisma/fixture-validation.ts` (+ `.test.ts`), `prisma/fixtures.test.ts`, `prisma/fixtures/{pattern-recognition,spatial-reasoning,classification,word-problem}.json`, `prisma/migrations/*_add_question_seed_key/`.
- Modified: `prisma/schema.prisma` (+seedKey), `prisma/seed.ts` (slimmed to dev accounts + corpus import), `package.json` (build script + db:seed:corpus).
- Deleted: `prisma/fixtures/questions.json` (content redistributed, not lost).
- All kebab-case; no `src/` changes at all (D12); no new dependencies.

### Known documentation quirks (do not chase)

- epics.md line 1257 says "= ≥ 60 seed questions" — arithmetic slip; the binding rule is ≥5 per cell → ≥300 (D1). Spine line 138 has the same slip.
- Spine AD-12 heading says "Epic 9" — there is no Epic 9; it's Epic 7 (same typo noted in 7.4).
- deferred-work.md line 107 says GlobalConfig seeding "isn't owned anywhere yet" — stale; `seedGlobalConfig` exists in seed.ts since 3.x. This story makes it production-safe (D4) and closes the Epic-1 action item.

### References

- [Source: _bmad-output/planning-artifacts/epics.md#Story 7.5] (lines 1245–1263) — ACs verbatim; Epic 7 preamble (1138–1140); v1 Skill Enumeration + 5-per-cell rule (129–138); Story 3.2's original 3-per-cell dev fixture AC (line 568)
- [Source: _bmad-output/planning-artifacts/architecture/architecture-toantuduy-2026-07-08/ARCHITECTURE-SPINE.md] — AD-12 (116–120), DATABASE_URL seed rule (line 66), seed/fixtures structure (233–234), CSV import deferred (398)
- [Source: _bmad-output/planning-artifacts/prds/prd-toantuduy-2026-07-08/prd.md] — A-13 provisional ≥50/cell floor is future content-sprint scope, not this story (505, 524)
- [Source: _bmad-output/project-context.md] — DATABASE_URL vs POOLED, cuid IDs, questions-never-hard-coded, fixtures location
- [Source: _bmad-output/implementation-artifacts/7-4-question-library-crud-image-upload.md] — admin CRUD file map, choices-as-string[] contract, pnpm/gate/manual-QA conventions
- [Source: _bmad-output/implementation-artifacts/deferred-work.md] — line 107 (GlobalConfig seed ownership → resolved here)
- Existing code: `prisma/seed.ts` (all), `prisma/fixtures/questions.json`, `prisma/schema.prisma` (Question 140–157, Skill 131–138, GlobalConfig 220–225), `src/infrastructure/repositories/global-config-repository.ts:3-4`, `src/app/(student)/session/[sessionId]/page.tsx:51`, `package.json`, `vercel.json`, `vitest.config.ts`

## Dev Agent Record

### Agent Model Used

Claude Fable 5 (claude-fable-5) via Claude Code

### Debug Log References

- `prisma migrate dev` refuses non-interactive terminals on this machine; migration was generated instead via `prisma migrate diff --from-schema-datasource --to-schema-datamodel --script` (verified additive: ADD COLUMN + CREATE UNIQUE INDEX only), written to `prisma/migrations/20260724185612_add_question_seed_key/`, and applied with `prisma migrate deploy`. Same end state as `migrate dev`.
- `tsc` initially failed on named regex capture groups (project targets < ES2018) — switched to positional groups in `fixture-validation.ts`.
- Full gate (all run outside sandbox restrictions, 2026-07-24): `npx vitest run` → **514 passed / 0 failed** (baseline 494 + 20 new); `npx tsc --noEmit` → clean; `npx eslint` on all 6 changed/new TS files → clean; `pnpm build` (with `.env.local`) → succeeds, seed step logs "corpus seed skipped (SEED_CORPUS_ON_DEPLOY not set)" and exits 0 before `next build` proceeds.
- Idempotency proof (dev DB): `pnpm db:seed` run twice → both complete without error; seeded-question count (`seedKey IS NOT NULL`) identical after both runs (**300**); a `SessionAnswer` created between the two runs **survived** the second run (old destructive behavior gone). `pnpm db:seed:corpus` (--force path) and `SEED_CORPUS_ON_DEPLOY=true` path both verified: "Seeded 4 skills, 300 questions upserted, GlobalConfig defaults ensured."

### Completion Notes List

- **Migration (Task 1):** additive `Question.seedKey String? @unique`; hot-path index untouched; existing rows unaffected (null seedKey).
- **Corpus (Task 2):** split `questions.json` into 4 per-skill files preserving all 180 existing questions' content exactly, seedKeys `{skillCode}-g{n}-d{n}-001..003` assigned in original file order; authored 120 new questions (2 per cell, `-004`/`-005`) per D11 — varied styles (backward/skip/multiplicative sequences, shape/position/rotation reasoning, category odd-one-out, add/subtract/multiply/divide word problems), Vietnamese, difficulty progressing within each grade×skill, all answerable from text (`imageUrl: null`), 3–4 plausible distractor choices. Total 300 questions, 60/60 cells at exactly 5.
- **Validation (Task 3):** pure `prisma/fixture-validation.ts` (zod-only) enforcing all D7 rules incl. seedKey↔content consistency; 17 unit tests + `prisma/fixtures.test.ts` corpus guard (≥300 total, all 60 cells ≥5, no dup prompt per cell) = 20 new tests.
- **Seeder (Task 4):** `prisma/corpus-seeder.ts` (no side effects, takes PrismaClient) with `SKILLS`/`loadQuestionFixtures` (now validating)/`seedSkills`/`seedQuestions` (upsert by seedKey, **deleteMany block deleted**)/`seedGlobalConfigDefaults` (create-only per D4 — never clobbers admin-tuned values). `prisma/seed-corpus.ts` production-safe entry with D5 gate (`--force` or `SEED_CORPUS_ON_DEPLOY=true`, else skip+exit 0) and D9 resurrection-semantics header. `prisma/seed.ts` slimmed to dev accounts + `NODE_ENV=production` refusal, importing corpus logic.
- **Pipeline (Task 5):** `build` = `prisma migrate deploy && tsx prisma/seed-corpus.ts && next build`; new `db:seed:corpus` script; `prisma.seed` unchanged.
- **⚠️ One-time manual steps for Toan (Task 6.3 — NOT done, needs you):** (a) set `SEED_CORPUS_ON_DEPLOY=true` in the **staging** Vercel environment only (production stays unset — opt-in there is a manual `tsx prisma/seed-corpus.ts --force` with production `DATABASE_URL`); (b) on dev machines run `npx prisma migrate reset` once to drop the 180 legacy null-seedKey questions (dev DB currently holds 480 questions = 300 seeded + 180 legacy; D10); (c) browser smoke: student session serves questions, `/admin/questions` lists the new corpus — **needs manual pass by Toan**.
- Closes Epic-1 action item "Own GlobalConfig seed/bootstrap step (FREE_TIER_DAILY_ALLOTMENT, SESSION_QUESTION_COUNT) … Story 3.2/7.5".
- Scope fence respected: zero `src/` changes, one additive migration, no new dependencies.

### File List

- `prisma/schema.prisma` (modified — Question.seedKey)
- `prisma/migrations/20260724185612_add_question_seed_key/migration.sql` (new)
- `prisma/fixtures/pattern-recognition.json` (new — 75 questions)
- `prisma/fixtures/spatial-reasoning.json` (new — 75 questions)
- `prisma/fixtures/classification.json` (new — 75 questions)
- `prisma/fixtures/word-problem.json` (new — 75 questions)
- `prisma/fixtures/questions.json` (deleted — content redistributed into the four files above)
- `prisma/fixture-validation.ts` (new)
- `prisma/fixture-validation.test.ts` (new)
- `prisma/fixtures.test.ts` (new)
- `prisma/corpus-seeder.ts` (new)
- `prisma/seed-corpus.ts` (new)
- `prisma/seed.ts` (modified — slimmed to dev accounts, imports corpus-seeder)
- `package.json` (modified — build script + db:seed:corpus)

## Change Log

- 2026-07-24: Implemented (all 6 tasks). Additive seedKey migration; corpus expanded 180→300 (60/60 cells at 5) across 4 per-skill fixture files; pure zod fixture validation + 20 new tests (suite 514 green, zero regressions); destructive deleteMany seeding replaced with upsert-by-seedKey via shared corpus-seeder; production-safe gated seed-corpus.ts entry wired into the build script; GlobalConfig seeding made create-only. Idempotency proven on dev DB (SessionAnswer survives re-seed). Status → review. Manual one-time steps flagged for Toan in Completion Notes.
- 2026-07-24: Story created via create-story workflow (ultimate context engine analysis: epics Story 7.5 + Epic 7 preamble + v1 Skill Enumeration rules + ARCHITECTURE-SPINE AD-12/DB-connection rules + PRD A-13 scoping + project-context + full seed/fixture/schema/package survey + 7.4 story intelligence + deferred-work log). Key findings baked in: corpus math corrected (≥5/cell × 60 cells = ≥300; current fixture is 3/cell = 180); current seed is destructive (wipes SessionAnswers) and dev-only — restructured into a production-safe upsert-by-seedKey corpus seeder (additive `Question.seedKey` migration) + slim dev seed; GlobalConfig seeding made create-only so staging deploys never clobber admin config; staging auto-seed / production opt-in gated by `SEED_CORPUS_ON_DEPLOY` env var riding the existing Vercel build script; fixture validation + 60-cell coverage locked in as vitest tests. Status: ready-for-dev.
