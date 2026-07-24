// D8 corpus coverage guard (Story 7.5): validates every fixture file on disk and
// asserts all 60 GradeBand × Skill × difficultyLevel cells hold ≥5 questions.
import { readdirSync, readFileSync } from 'fs'
import path from 'path'
import { describe, expect, it } from 'vitest'
import { validateFixtures, type QuestionFixture } from './fixture-validation'

const KNOWN_SKILL_CODES = ['pattern-recognition', 'spatial-reasoning', 'classification', 'word-problem']
const GRADE_BANDS = ['GRADE_1', 'GRADE_2', 'GRADE_3'] as const
const DIFFICULTY_LEVELS = [1, 2, 3, 4, 5]
const MIN_QUESTIONS_PER_CELL = 5

function loadAllFixtures(): unknown[] {
  const fixturesDir = path.join(__dirname, 'fixtures')
  const files = readdirSync(fixturesDir).filter((f) => f.endsWith('.json'))
  return files.flatMap((file) => JSON.parse(readFileSync(path.join(fixturesDir, file), 'utf-8')) as unknown[])
}

describe('question fixture corpus', () => {
  const fixtures = validateFixtures(loadAllFixtures(), KNOWN_SKILL_CODES)

  it('passes full validation', () => {
    expect(fixtures.length).toBeGreaterThanOrEqual(300)
  })

  it(`has at least ${MIN_QUESTIONS_PER_CELL} questions in every gradeBand × skill × difficulty cell`, () => {
    const byCell = new Map<string, QuestionFixture[]>()
    for (const q of fixtures) {
      const cell = `${q.skillCode}|${q.gradeBand}|${q.difficultyLevel}`
      byCell.set(cell, [...(byCell.get(cell) ?? []), q])
    }
    const underfilled: string[] = []
    for (const skill of KNOWN_SKILL_CODES) {
      for (const grade of GRADE_BANDS) {
        for (const difficulty of DIFFICULTY_LEVELS) {
          const cell = `${skill}|${grade}|${difficulty}`
          const count = byCell.get(cell)?.length ?? 0
          if (count < MIN_QUESTIONS_PER_CELL) underfilled.push(`${cell} has ${count}`)
        }
      }
    }
    expect(underfilled).toEqual([])
  })

  it('has no duplicate prompt within a cell', () => {
    const seen = new Map<string, string>()
    const duplicates: string[] = []
    for (const q of fixtures) {
      const key = `${q.skillCode}|${q.gradeBand}|${q.difficultyLevel}|${q.prompt}`
      const prior = seen.get(key)
      if (prior) duplicates.push(`${q.seedKey} duplicates prompt of ${prior}`)
      else seen.set(key, q.seedKey)
    }
    expect(duplicates).toEqual([])
  })
})
