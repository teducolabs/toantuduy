import { describe, it, expect } from 'vitest'
import { filledChoices, validateQuestionForm, type QuestionFormValues } from './question-form-validation'

const valid: QuestionFormValues = {
  prompt: 'Hình nào tiếp theo?',
  choices: ['Tròn', 'Vuông', '', ''],
  correctIndex: 1,
  difficultyLevel: '3',
}

describe('filledChoices', () => {
  it('trims and drops blank slots, preserving order', () => {
    expect(filledChoices([' a ', '', '  ', 'b'])).toEqual(['a', 'b'])
  })
})

describe('validateQuestionForm', () => {
  it('accepts a valid form and returns the normalized payload', () => {
    expect(validateQuestionForm(valid)).toEqual({
      ok: true,
      prompt: 'Hình nào tiếp theo?',
      choices: ['Tròn', 'Vuông'],
      correctAnswer: 'Vuông',
      difficultyLevel: 3,
    })
  })

  it('accepts all 4 slots filled', () => {
    const result = validateQuestionForm({ ...valid, choices: ['a', 'b', 'c', 'd'], correctIndex: 3 })

    expect(result).toMatchObject({ ok: true, choices: ['a', 'b', 'c', 'd'], correctAnswer: 'd' })
  })

  it('rejects a blank prompt first (D11 order)', () => {
    expect(validateQuestionForm({ ...valid, prompt: '   ', choices: ['only', '', '', ''] })).toEqual({
      ok: false,
      errorKey: 'questionPromptRequired',
    })
  })

  const badChoices: [string, string[]][] = [
    ['fewer than 2 filled slots', ['only', '', '', '']],
    ['duplicate choices after trimming', ['a', ' a ', 'b', '']],
    ['all slots blank', ['', '', '', '']],
  ]

  it.each(badChoices)('rejects %s', (_label, choices) => {
    expect(validateQuestionForm({ ...valid, choices })).toEqual({ ok: false, errorKey: 'questionChoicesInvalid' })
  })

  it('rejects when no correct answer is selected', () => {
    expect(validateQuestionForm({ ...valid, correctIndex: null })).toEqual({
      ok: false,
      errorKey: 'questionCorrectAnswerInvalid',
    })
  })

  it('rejects when the correct radio points at a blank slot', () => {
    expect(validateQuestionForm({ ...valid, correctIndex: 2 })).toEqual({
      ok: false,
      errorKey: 'questionCorrectAnswerInvalid',
    })
  })

  const badDifficulty = ['0', '6', '2.5', '', 'abc']

  it.each(badDifficulty)('rejects difficulty %s', (difficultyLevel) => {
    expect(validateQuestionForm({ ...valid, difficultyLevel })).toEqual({
      ok: false,
      errorKey: 'questionDifficultyInvalid',
    })
  })
})
