import { db } from '@/lib/db'
import type { Question as PrismaQuestion } from '@prisma/client'
import type { Question } from '@/domain/entities/question'
import type { GradeBand } from '@/domain/entities/child-profile'

function toDomainQuestion(row: PrismaQuestion): Question {
  return {
    id: row.id,
    prompt: row.prompt,
    imageUrl: row.imageUrl,
    choices: row.choices,
    correctAnswer: row.correctAnswer,
    skillId: row.skillId,
    gradeBand: row.gradeBand,
    difficultyLevel: row.difficultyLevel,
  }
}

// Lean teacher-facing shape for the assignment builder's question browser —
// deliberately excludes correctAnswer/choices so they never ship to the teacher client.
export type QuestionLibraryItem = {
  id: string
  prompt: string
  skillCode: string
  skillName: string
  difficultyLevel: number
}

export async function listQuestionsForLibrary({
  gradeBand,
  skillId,
}: {
  gradeBand: GradeBand
  skillId?: string
}): Promise<QuestionLibraryItem[]> {
  const rows = await db.question.findMany({
    where: { gradeBand, ...(skillId ? { skillId } : {}) },
    include: { skill: { select: { id: true, code: true, name: true } } },
    orderBy: [{ skillId: 'asc' }, { difficultyLevel: 'asc' }],
  })
  return rows.map((row) => ({
    id: row.id,
    prompt: row.prompt,
    skillCode: row.skill.code,
    skillName: row.skill.name,
    difficultyLevel: row.difficultyLevel,
  }))
}

export function listSkills(): Promise<{ id: string; code: string; name: string }[]> {
  return db.skill.findMany({
    orderBy: { name: 'asc' },
    select: { id: true, code: true, name: true },
  })
}

// Integrity helper for createAssignmentSetDraftAction: all submitted ids must
// exist AND belong to the submitted grade band (count must equal ids.length).
export function countQuestionsInGradeBand(questionIds: string[], gradeBand: GradeBand): Promise<number> {
  return db.question.count({ where: { id: { in: questionIds }, gradeBand } })
}

// ── Admin question library (7.4) ─────────────────────────────────────────────
// Additive only — the read functions above have live teacher/student consumers.

// Full editable shape + skillName: the admin list rows also feed the edit
// dialog's initial state (unlike the lean teacher-facing QuestionLibraryItem,
// there is no reason to withhold correctAnswer/choices from an admin).
export type AdminQuestionListItem = {
  id: string
  prompt: string
  skillName: string
  gradeBand: GradeBand
  difficultyLevel: number
  imageUrl: string | null
  choices: string[]
  correctAnswer: string
  skillId: string
}

function normalizeChoices(choices: unknown): string[] {
  return Array.isArray(choices) ? choices.filter((c): c is string => typeof c === 'string') : []
}

export async function listQuestionsForAdmin(): Promise<AdminQuestionListItem[]> {
  const rows = await db.question.findMany({
    include: { skill: { select: { name: true } } },
    orderBy: [{ gradeBand: 'asc' }, { skillId: 'asc' }, { difficultyLevel: 'asc' }],
  })
  return rows.map((row) => ({
    id: row.id,
    prompt: row.prompt,
    skillName: row.skill.name,
    gradeBand: row.gradeBand,
    difficultyLevel: row.difficultyLevel,
    imageUrl: row.imageUrl,
    choices: normalizeChoices(row.choices),
    correctAnswer: row.correctAnswer,
    skillId: row.skillId,
  }))
}

export type EditableQuestion = {
  id: string
  prompt: string
  choices: string[]
  correctAnswer: string
  skillId: string
  gradeBand: GradeBand
  difficultyLevel: number
  imageUrl: string | null
}

export async function getQuestionForEdit(id: string): Promise<EditableQuestion | null> {
  const row = await db.question.findUnique({ where: { id } })
  if (!row) return null
  return {
    id: row.id,
    prompt: row.prompt,
    choices: normalizeChoices(row.choices),
    correctAnswer: row.correctAnswer,
    skillId: row.skillId,
    gradeBand: row.gradeBand,
    difficultyLevel: row.difficultyLevel,
    imageUrl: row.imageUrl,
  }
}

export type QuestionWriteInput = Omit<EditableQuestion, 'id'>

export async function createQuestion(input: QuestionWriteInput): Promise<{ id: string }> {
  const row = await db.question.create({ data: input })
  return { id: row.id }
}

export async function updateQuestion(id: string, input: QuestionWriteInput): Promise<void> {
  await db.question.update({ where: { id }, data: input })
}

// Bare delete — the P2003 (Restrict FK) guard lives in the server action (7.4 D2).
export async function deleteQuestion(id: string): Promise<void> {
  await db.question.delete({ where: { id } })
}

export async function getQuestionsForSession({
  gradeBand,
  skillIds,
  difficultyLevel,
}: {
  gradeBand: GradeBand
  skillIds?: string[]
  difficultyLevel?: number
}): Promise<Question[]> {
  const rows = await db.question.findMany({
    where: {
      gradeBand,
      ...(skillIds && skillIds.length > 0 ? { skillId: { in: skillIds } } : {}),
      ...(difficultyLevel !== undefined ? { difficultyLevel } : {}),
    },
  })
  return rows.map(toDomainQuestion)
}
