import { describe, expect, it } from 'vitest'
import { validateFixtures, type QuestionFixture } from './fixture-validation'

const KNOWN_SKILL_CODES = ['pattern-recognition', 'spatial-reasoning', 'classification', 'word-problem']

function fixture(overrides: Partial<QuestionFixture> = {}): QuestionFixture {
  return {
    seedKey: 'pattern-recognition-g1-d1-001',
    skillCode: 'pattern-recognition',
    gradeBand: 'GRADE_1',
    difficultyLevel: 1,
    prompt: 'Điền số còn thiếu vào dãy: 2, 4, 6, ?, 10',
    imageUrl: null,
    choices: ['8', '9', '10', '7'],
    correctAnswer: '8',
    ...overrides,
  }
}

describe('validateFixtures', () => {
  it('accepts a valid fixture set and returns it typed', () => {
    const input = [
      fixture(),
      fixture({
        seedKey: 'word-problem-g3-d5-002',
        skillCode: 'word-problem',
        gradeBand: 'GRADE_3',
        difficultyLevel: 5,
        prompt: 'An có 24 viên bi, cho bạn 4 viên. Hỏi An còn lại bao nhiêu viên bi?',
        choices: ['20', '28'],
        correctAnswer: '20',
      }),
    ]
    const result = validateFixtures(input, KNOWN_SKILL_CODES)
    expect(result).toHaveLength(2)
    expect(result[0].seedKey).toBe('pattern-recognition-g1-d1-001')
  })

  it('rejects an unknown skillCode', () => {
    const input = [fixture({ seedKey: 'arithmetic-g1-d1-001', skillCode: 'arithmetic' })]
    expect(() => validateFixtures(input, KNOWN_SKILL_CODES)).toThrow(/skillCode/)
  })

  it('rejects a bad gradeBand', () => {
    const input = [fixture({ gradeBand: 'GRADE_4' as QuestionFixture['gradeBand'] })]
    expect(() => validateFixtures(input, KNOWN_SKILL_CODES)).toThrow()
  })

  it.each([0, 6, 1.5])('rejects difficultyLevel %s', (difficultyLevel) => {
    const input = [fixture({ difficultyLevel })]
    expect(() => validateFixtures(input, KNOWN_SKILL_CODES)).toThrow()
  })

  it('rejects an empty prompt', () => {
    const input = [fixture({ prompt: '   ' })]
    expect(() => validateFixtures(input, KNOWN_SKILL_CODES)).toThrow()
  })

  it('rejects a single choice', () => {
    const input = [fixture({ choices: ['8'], correctAnswer: '8' })]
    expect(() => validateFixtures(input, KNOWN_SKILL_CODES)).toThrow()
  })

  it('rejects five choices', () => {
    const input = [fixture({ choices: ['8', '9', '10', '7', '6'] })]
    expect(() => validateFixtures(input, KNOWN_SKILL_CODES)).toThrow()
  })

  it('rejects duplicate choices', () => {
    const input = [fixture({ choices: ['8', '8', '10'] })]
    expect(() => validateFixtures(input, KNOWN_SKILL_CODES)).toThrow()
  })

  it('rejects a correctAnswer that is not a member of choices', () => {
    const input = [fixture({ correctAnswer: '99' })]
    expect(() => validateFixtures(input, KNOWN_SKILL_CODES)).toThrow(/correctAnswer/)
  })

  it('rejects a non-null imageUrl', () => {
    const input = [fixture({ imageUrl: 'https://cdn.example.com/q.png' as unknown as null })]
    expect(() => validateFixtures(input, KNOWN_SKILL_CODES)).toThrow()
  })

  it('rejects a malformed seedKey', () => {
    const input = [fixture({ seedKey: 'pattern-recognition-1-1-1' })]
    expect(() => validateFixtures(input, KNOWN_SKILL_CODES)).toThrow(/seedKey/)
  })

  it('rejects duplicate seedKeys across the set', () => {
    const input = [fixture(), fixture({ prompt: 'Điền số còn thiếu vào dãy: 3, 5, 7, ?, 11', correctAnswer: '9', choices: ['9', '10', '11', '8'] })]
    expect(() => validateFixtures(input, KNOWN_SKILL_CODES)).toThrow(/duplicate seedKey/i)
  })

  it('rejects a seedKey whose grade segment does not match gradeBand', () => {
    const input = [fixture({ seedKey: 'pattern-recognition-g2-d1-001' })]
    expect(() => validateFixtures(input, KNOWN_SKILL_CODES)).toThrow(/gradeBand/)
  })

  it('rejects a seedKey whose difficulty segment does not match difficultyLevel', () => {
    const input = [fixture({ seedKey: 'pattern-recognition-g1-d3-001' })]
    expect(() => validateFixtures(input, KNOWN_SKILL_CODES)).toThrow(/difficulty/)
  })

  it('rejects a seedKey whose skill segment does not match skillCode', () => {
    const input = [fixture({ seedKey: 'classification-g1-d1-001' })]
    expect(() => validateFixtures(input, KNOWN_SKILL_CODES)).toThrow(/skill/)
  })
})
