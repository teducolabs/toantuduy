'use server'

import { z } from 'zod'
import { revalidatePath } from 'next/cache'
import { requireAdmin } from '@/app/admin/actions'
import {
  listQuestionsForAdmin,
  listSkills,
  createQuestion,
  updateQuestion,
  deleteQuestion,
  type AdminQuestionListItem,
} from '@/infrastructure/repositories/question-repository'
import { uploadQuestionImage } from '@/infrastructure/storage/supabase-storage'

type ActionResult<T> = { data: T } | { error: { code: string; message: string } }

const ALLOWED_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp']
const MAX_IMAGE_BYTES = 2 * 1024 * 1024

// Shared create/update schema (7.4 D11). choices are written as a plain JSON
// string[] — the student surface casts them directly (session page line 51).
const questionSchema = z.object({
  prompt: z.string().trim().min(1).max(500),
  choices: z
    .array(z.string().trim().min(1).max(200))
    .min(2)
    .max(4)
    .refine((choices) => new Set(choices).size === choices.length, { message: 'Choices must be distinct' }),
  correctAnswer: z.string().trim().min(1),
  skillId: z.string().min(1),
  gradeBand: z.enum(['GRADE_1', 'GRADE_2', 'GRADE_3']),
  difficultyLevel: z.number().int().min(1).max(5),
  // .url() enforces the fully-qualified CDN URL invariant (AD-13 / AC #3)
  imageUrl: z.string().url().nullable(),
})
const questionWithCorrectAnswerSchema = questionSchema.refine(
  (value) => value.choices.includes(value.correctAnswer),
  { message: 'correctAnswer must be one of choices' }
)

export async function getQuestionLibraryAction(): Promise<
  ActionResult<{ questions: AdminQuestionListItem[]; skills: { id: string; code: string; name: string }[] }>
> {
  const resolved = await requireAdmin()
  if ('error' in resolved) return resolved

  try {
    const [questions, skills] = await Promise.all([listQuestionsForAdmin(), listSkills()])
    return { data: { questions, skills } }
  } catch {
    return { error: { code: 'LOAD_FAILED', message: 'Could not load the question library' } }
  }
}

export async function createQuestionAction(
  input: z.infer<typeof questionSchema>
): Promise<ActionResult<{ id: string }>> {
  const resolved = await requireAdmin()
  if ('error' in resolved) return resolved

  const parsed = questionWithCorrectAnswerSchema.safeParse(input)
  if (!parsed.success) {
    return { error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message ?? 'Invalid input' } }
  }

  try {
    const { id } = await createQuestion(parsed.data)
    revalidatePath('/admin/questions')
    return { data: { id } }
  } catch {
    return { error: { code: 'SAVE_FAILED', message: 'Could not create the question' } }
  }
}

export async function updateQuestionAction(
  input: z.infer<typeof questionSchema> & { id: string }
): Promise<ActionResult<{ id: string }>> {
  const resolved = await requireAdmin()
  if ('error' in resolved) return resolved

  const parsedId = z.object({ id: z.string().min(1) }).safeParse(input)
  const parsed = questionWithCorrectAnswerSchema.safeParse(input)
  if (!parsedId.success || !parsed.success) {
    return { error: { code: 'VALIDATION_ERROR', message: parsed.error?.issues[0]?.message ?? 'Invalid input' } }
  }

  try {
    await updateQuestion(parsedId.data.id, parsed.data)
    revalidatePath('/admin/questions')
    return { data: { id: parsedId.data.id } }
  } catch {
    return { error: { code: 'SAVE_FAILED', message: 'Could not update the question' } }
  }
}

export async function deleteQuestionAction(input: { id: string }): Promise<ActionResult<{ id: string }>> {
  const resolved = await requireAdmin()
  if ('error' in resolved) return resolved

  const parsed = z.object({ id: z.string().min(1) }).safeParse(input)
  if (!parsed.success) {
    return { error: { code: 'VALIDATION_ERROR', message: 'Invalid input' } }
  }

  try {
    await deleteQuestion(parsed.data.id)
  } catch (error) {
    const code = (error as { code?: string })?.code
    // Restrict FK (SessionAnswer / AssignmentSetQuestion) — refuse, preserve history (D2)
    if (code === 'P2003') {
      return { error: { code: 'QUESTION_IN_USE', message: 'Question is referenced by session or assignment history' } }
    }
    // Already gone — idempotent success
    if (code !== 'P2025') {
      return { error: { code: 'DELETE_FAILED', message: 'Could not delete the question' } }
    }
  }

  revalidatePath('/admin/questions')
  return { data: { id: parsed.data.id } }
}

export async function uploadQuestionImageAction(formData: FormData): Promise<ActionResult<{ imageUrl: string }>> {
  const resolved = await requireAdmin()
  if ('error' in resolved) return resolved

  const file = formData.get('file')
  if (!(file instanceof File) || !ALLOWED_IMAGE_TYPES.includes(file.type) || file.size > MAX_IMAGE_BYTES) {
    return { error: { code: 'INVALID_IMAGE', message: 'Image must be PNG, JPEG or WebP, max 2 MB' } }
  }

  try {
    const buffer = Buffer.from(await file.arrayBuffer())
    const imageUrl = await uploadQuestionImage(buffer, file.name, file.type)
    return { data: { imageUrl } }
  } catch {
    return { error: { code: 'UPLOAD_FAILED', message: 'Could not upload the image' } }
  }
}
