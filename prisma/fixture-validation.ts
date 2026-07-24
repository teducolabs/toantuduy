// Pure fixture-validation module (Story 7.5, D7) — zero Prisma/Next imports so it
// stays testable and importable from both seed entry points and vitest.
import { z } from 'zod'

const SEED_KEY_PATTERN = /^[a-z-]+-g[1-3]-d[1-5]-\d{3}$/

const GRADE_NUM_BY_BAND = { GRADE_1: 1, GRADE_2: 2, GRADE_3: 3 } as const

export const questionFixtureSchema = z.object({
  seedKey: z.string().regex(SEED_KEY_PATTERN, 'seedKey must match {skillCode}-g{1-3}-d{1-5}-{NNN}'),
  skillCode: z.string().min(1),
  gradeBand: z.enum(['GRADE_1', 'GRADE_2', 'GRADE_3']),
  difficultyLevel: z.number().int().min(1).max(5),
  prompt: z.string().trim().min(1),
  imageUrl: z.null(),
  choices: z
    .array(z.string().trim().min(1))
    .min(2)
    .max(4)
    .refine((choices) => new Set(choices).size === choices.length, 'choices must be distinct'),
  correctAnswer: z.string(),
})

export type QuestionFixture = z.infer<typeof questionFixtureSchema>

/**
 * Validates raw fixture records (D7): per-record schema, correctAnswer membership,
 * skillCode against the known skill list, seedKey uniqueness across the whole set,
 * and seedKey↔field consistency (embedded skill/grade/difficulty segments must
 * match the record). Throws with seedKey/index context on the first violation.
 */
export function validateFixtures(fixtures: unknown[], knownSkillCodes: string[]): QuestionFixture[] {
  const known = new Set(knownSkillCodes)
  const seenSeedKeys = new Set<string>()

  return fixtures.map((raw, index) => {
    const context = () => {
      const seedKey = typeof raw === 'object' && raw !== null ? (raw as { seedKey?: unknown }).seedKey : undefined
      return `fixture #${index}${typeof seedKey === 'string' ? ` (seedKey: ${seedKey})` : ''}`
    }

    const parsed = questionFixtureSchema.safeParse(raw)
    if (!parsed.success) {
      throw new Error(`Invalid ${context()}: ${parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`)
    }
    const fixture = parsed.data

    if (!known.has(fixture.skillCode)) {
      throw new Error(`Invalid ${context()}: unknown skillCode "${fixture.skillCode}"`)
    }
    if (!fixture.choices.includes(fixture.correctAnswer)) {
      throw new Error(`Invalid ${context()}: correctAnswer "${fixture.correctAnswer}" is not one of choices`)
    }
    if (seenSeedKeys.has(fixture.seedKey)) {
      throw new Error(`Invalid ${context()}: duplicate seedKey "${fixture.seedKey}"`)
    }
    seenSeedKeys.add(fixture.seedKey)

    // seedKey↔content consistency — prevents silent mis-cell placement.
    const match = fixture.seedKey.match(/^([a-z-]+)-g([1-3])-d([1-5])-\d{3}$/)
    const [, skill, grade, difficulty] = match!
    if (skill !== fixture.skillCode) {
      throw new Error(`Invalid ${context()}: seedKey skill segment "${skill}" does not match skillCode "${fixture.skillCode}"`)
    }
    if (Number(grade) !== GRADE_NUM_BY_BAND[fixture.gradeBand]) {
      throw new Error(`Invalid ${context()}: seedKey grade segment "g${grade}" does not match gradeBand "${fixture.gradeBand}"`)
    }
    if (Number(difficulty) !== fixture.difficultyLevel) {
      throw new Error(`Invalid ${context()}: seedKey difficulty segment "d${difficulty}" does not match difficultyLevel ${fixture.difficultyLevel}`)
    }

    return fixture
  })
}
