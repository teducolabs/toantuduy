// Shared corpus-seeding logic (Story 7.5) — used by both the dev seed entry
// (prisma/seed.ts) and the production-safe entry (prisma/seed-corpus.ts).
// No top-level side effects; every function takes the PrismaClient it should use.
import type { PrismaClient } from '@prisma/client'
import { readFileSync, readdirSync } from 'fs'
import path from 'path'
import { validateFixtures, type QuestionFixture } from './fixture-validation'

// v1 Skill Enumeration — see epics.md; code is the upsert key.
export const SKILLS = [
  { code: 'pattern-recognition', name: 'Nhận diện quy luật' },
  { code: 'spatial-reasoning', name: 'Suy luận không gian' },
  { code: 'classification', name: 'Phân loại' },
  { code: 'word-problem', name: 'Đọc hiểu bài toán' },
]

export function loadQuestionFixtures(): QuestionFixture[] {
  const fixturesDir = path.join(__dirname, 'fixtures')
  const files = readdirSync(fixturesDir).filter((f) => f.endsWith('.json'))
  const raw = files.flatMap((file) => JSON.parse(readFileSync(path.join(fixturesDir, file), 'utf-8')) as unknown[])
  return validateFixtures(
    raw,
    SKILLS.map((s) => s.code),
  )
}

export async function seedSkills(db: PrismaClient): Promise<number> {
  for (const skill of SKILLS) {
    await db.skill.upsert({
      where: { code: skill.code },
      update: { name: skill.name },
      create: skill,
    })
  }
  return SKILLS.length
}

export async function seedQuestions(db: PrismaClient): Promise<number> {
  const fixtures = loadQuestionFixtures()
  const skills = await db.skill.findMany()
  const skillIdByCode = new Map(skills.map((s) => [s.code, s.id]))

  for (const fixture of fixtures) {
    const skillId = skillIdByCode.get(fixture.skillCode)
    if (!skillId) throw new Error(`Unknown skillCode in fixture: ${fixture.skillCode}`)
    const data = {
      prompt: fixture.prompt,
      imageUrl: fixture.imageUrl,
      choices: fixture.choices,
      correctAnswer: fixture.correctAnswer,
      skillId,
      gradeBand: fixture.gradeBand,
      difficultyLevel: fixture.difficultyLevel,
    }
    await db.question.upsert({
      where: { seedKey: fixture.seedKey },
      update: data,
      create: { seedKey: fixture.seedKey, ...data },
    })
  }
  return fixtures.length
}

// Create-only (D4): never overwrites admin-tuned values from the /admin config panel.
export async function seedGlobalConfigDefaults(db: PrismaClient): Promise<void> {
  const defaults = [
    { key: 'FREE_TIER_DAILY_ALLOTMENT', value: '5' },
    { key: 'SESSION_QUESTION_COUNT', value: '10' },
  ]
  for (const { key, value } of defaults) {
    await db.globalConfig.upsert({
      where: { key },
      update: {},
      create: { key, value },
    })
  }
}
