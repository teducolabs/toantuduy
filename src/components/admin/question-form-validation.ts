// Pure client-side validation for the question form (7.4 D11 order) —
// extracted so the decision logic is unit-testable (node env, no DOM).

export const CHOICE_SLOT_COUNT = 4

export type QuestionFormValues = {
  prompt: string
  // 4 fixed slots — blanks are unused
  choices: string[]
  correctIndex: number | null
  difficultyLevel: string
}

export type QuestionFormValidation =
  | { ok: true; prompt: string; choices: string[]; correctAnswer: string; difficultyLevel: number }
  | { ok: false; errorKey: 'questionPromptRequired' | 'questionChoicesInvalid' | 'questionCorrectAnswerInvalid' | 'questionDifficultyInvalid' }

export function filledChoices(choices: string[]): string[] {
  return choices.map((choice) => choice.trim()).filter((choice) => choice.length > 0)
}

export function validateQuestionForm(values: QuestionFormValues): QuestionFormValidation {
  const prompt = values.prompt.trim()
  if (!prompt) {
    return { ok: false, errorKey: 'questionPromptRequired' }
  }

  const choices = filledChoices(values.choices)
  if (choices.length < 2 || choices.length > 4 || new Set(choices).size !== choices.length) {
    return { ok: false, errorKey: 'questionChoicesInvalid' }
  }

  const correctSlot = values.correctIndex === null ? '' : (values.choices[values.correctIndex] ?? '').trim()
  if (!correctSlot) {
    return { ok: false, errorKey: 'questionCorrectAnswerInvalid' }
  }

  const difficultyLevel = Number(values.difficultyLevel)
  if (!Number.isInteger(difficultyLevel) || difficultyLevel < 1 || difficultyLevel > 5) {
    return { ok: false, errorKey: 'questionDifficultyInvalid' }
  }

  return { ok: true, prompt, choices, correctAnswer: correctSlot, difficultyLevel }
}
