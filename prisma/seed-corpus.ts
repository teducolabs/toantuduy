// Production-safe corpus seed entry (Story 7.5). Seeds Skills (upsert by code),
// Questions (upsert by seedKey), and GlobalConfig defaults (create-only) — no dev
// accounts, deliberately runnable against production.
//
// Gating (D5): runs only when `--force` is passed OR SEED_CORPUS_ON_DEPLOY=true.
// The build script invokes this on every deploy — staging sets the env var so it
// seeds automatically; production leaves it unset, making the step a no-op there.
// Production opt-in: run manually with --force (e.g. `pnpm db:seed:corpus`).
//
// Resurrection semantics (D9): fixtures are the source of truth for seeded rows.
// An admin-deleted seeded question is recreated on the next run, and admin edits
// to a seeded question are overwritten with fixture content. Permanent removal or
// edits belong in the fixture files; net-new authoring belongs in /admin/questions
// (those rows have seedKey = null and are never touched by this seeder).
import { PrismaClient } from '@prisma/client'
import { seedGlobalConfigDefaults, seedQuestions, seedSkills } from './corpus-seeder'

const db = new PrismaClient()

async function main() {
  if (!process.argv.includes('--force') && process.env.SEED_CORPUS_ON_DEPLOY !== 'true') {
    console.log('corpus seed skipped (SEED_CORPUS_ON_DEPLOY not set)')
    process.exit(0)
  }

  const skillCount = await seedSkills(db)
  const questionCount = await seedQuestions(db)
  await seedGlobalConfigDefaults(db)

  console.log(`Seeded ${skillCount} skills, ${questionCount} questions upserted, GlobalConfig defaults ensured.`)
}

main()
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
  .finally(() => db.$disconnect())
