import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/auth', () => ({
  auth: vi.fn(),
}))
vi.mock('@/infrastructure/repositories/question-repository', () => ({
  listQuestionsForAdmin: vi.fn(),
  listSkills: vi.fn(),
  createQuestion: vi.fn(),
  updateQuestion: vi.fn(),
  deleteQuestion: vi.fn(),
}))
vi.mock('@/infrastructure/storage/supabase-storage', () => ({
  uploadQuestionImage: vi.fn(),
}))
vi.mock('next/cache', () => ({
  revalidatePath: vi.fn(),
}))

import { auth } from '@/lib/auth'
import {
  listQuestionsForAdmin,
  listSkills,
  createQuestion,
  updateQuestion,
  deleteQuestion,
} from '@/infrastructure/repositories/question-repository'
import { uploadQuestionImage } from '@/infrastructure/storage/supabase-storage'
import { revalidatePath } from 'next/cache'
import {
  getQuestionLibraryAction,
  createQuestionAction,
  updateQuestionAction,
  deleteQuestionAction,
  uploadQuestionImageAction,
} from './actions'

const authMock = auth as unknown as ReturnType<typeof vi.fn>
const listAdminMock = listQuestionsForAdmin as unknown as ReturnType<typeof vi.fn>
const listSkillsMock = listSkills as unknown as ReturnType<typeof vi.fn>
const createMock = createQuestion as unknown as ReturnType<typeof vi.fn>
const updateMock = updateQuestion as unknown as ReturnType<typeof vi.fn>
const deleteMock = deleteQuestion as unknown as ReturnType<typeof vi.fn>
const uploadMock = uploadQuestionImage as unknown as ReturnType<typeof vi.fn>
const revalidatePathMock = revalidatePath as unknown as ReturnType<typeof vi.fn>

const validInput = {
  prompt: 'Hình nào tiếp theo trong dãy?',
  choices: ['Hình tròn', 'Hình vuông', 'Hình tam giác'],
  correctAnswer: 'Hình vuông',
  skillId: 'skill-1',
  gradeBand: 'GRADE_1' as const,
  difficultyLevel: 3,
  imageUrl: null as string | null,
}

function makeFile(bytes: number, type: string, name = 'photo.png'): File {
  return new File([new Uint8Array(bytes)], name, { type })
}

beforeEach(() => {
  authMock.mockReset()
  listAdminMock.mockReset()
  listSkillsMock.mockReset()
  createMock.mockReset()
  updateMock.mockReset()
  deleteMock.mockReset()
  uploadMock.mockReset()
  revalidatePathMock.mockReset()

  authMock.mockResolvedValue({ user: { id: 'admin-1', role: 'ADMIN' } })
  listAdminMock.mockResolvedValue([])
  listSkillsMock.mockResolvedValue([])
  createMock.mockResolvedValue({ id: 'q-new' })
  updateMock.mockResolvedValue(undefined)
  deleteMock.mockResolvedValue(undefined)
  uploadMock.mockResolvedValue('https://test.supabase.co/storage/v1/object/public/question-images/x.png')
})

const unauthorizedMatrix: [string, () => void][] = [
  ['no session', () => authMock.mockResolvedValue(null)],
  ['PARENT role', () => authMock.mockResolvedValue({ user: { id: 'user-1', role: 'PARENT' } })],
  ['TEACHER role', () => authMock.mockResolvedValue({ user: { id: 'user-1', role: 'TEACHER' } })],
]

describe('AD-10 gate — all five actions', () => {
  const actions: [string, () => Promise<{ data?: unknown } | { error: { code: string; message: string } }>][] = [
    ['getQuestionLibraryAction', () => getQuestionLibraryAction()],
    ['createQuestionAction', () => createQuestionAction(validInput)],
    ['updateQuestionAction', () => updateQuestionAction({ ...validInput, id: 'q1' })],
    ['deleteQuestionAction', () => deleteQuestionAction({ id: 'q1' })],
    [
      'uploadQuestionImageAction',
      () => {
        const formData = new FormData()
        formData.set('file', makeFile(10, 'image/png'))
        return uploadQuestionImageAction(formData)
      },
    ],
  ]

  for (const [label, run] of actions) {
    it.each(unauthorizedMatrix)(`${label} rejects with UNAUTHORIZED when %s`, async (_who, arrange) => {
      arrange()

      const result = await run()

      expect('error' in result && result.error.code).toBe('UNAUTHORIZED')
      expect(listAdminMock).not.toHaveBeenCalled()
      expect(createMock).not.toHaveBeenCalled()
      expect(updateMock).not.toHaveBeenCalled()
      expect(deleteMock).not.toHaveBeenCalled()
      expect(uploadMock).not.toHaveBeenCalled()
    })
  }
})

describe('getQuestionLibraryAction', () => {
  it('returns questions and skills together', async () => {
    listAdminMock.mockResolvedValueOnce([{ id: 'q1' }])
    listSkillsMock.mockResolvedValueOnce([{ id: 's1', code: 'c', name: 'n' }])

    const result = await getQuestionLibraryAction()

    expect('data' in result && result.data).toEqual({
      questions: [{ id: 'q1' }],
      skills: [{ id: 's1', code: 'c', name: 'n' }],
    })
  })

  it('returns LOAD_FAILED when the repository throws', async () => {
    listAdminMock.mockRejectedValueOnce(new Error('db down'))

    const result = await getQuestionLibraryAction()

    expect('error' in result && result.error.code).toBe('LOAD_FAILED')
  })
})

describe('createQuestionAction', () => {
  it('creates the question with parsed input and revalidates', async () => {
    const result = await createQuestionAction(validInput)

    expect('data' in result && result.data).toEqual({ id: 'q-new' })
    expect(createMock).toHaveBeenCalledWith(validInput)
    expect(revalidatePathMock).toHaveBeenCalledWith('/admin/questions')
  })

  it('accepts a fully-qualified imageUrl', async () => {
    const result = await createQuestionAction({
      ...validInput,
      imageUrl: 'https://test.supabase.co/storage/v1/object/public/question-images/x.png',
    })

    expect('data' in result).toBe(true)
  })

  it('trims prompt and choices before writing', async () => {
    await createQuestionAction({
      ...validInput,
      prompt: '  padded  ',
      choices: [' a ', 'b'],
      correctAnswer: 'a',
    })

    expect(createMock).toHaveBeenCalledWith(
      expect.objectContaining({ prompt: 'padded', choices: ['a', 'b'], correctAnswer: 'a' })
    )
  })

  const invalidInputs: [string, Partial<typeof validInput>][] = [
    ['a single choice', { choices: ['only'], correctAnswer: 'only' }],
    ['five choices', { choices: ['a', 'b', 'c', 'd', 'e'], correctAnswer: 'a' }],
    ['duplicate choices', { choices: ['a', 'a', 'b'], correctAnswer: 'a' }],
    ['correctAnswer not among choices', { correctAnswer: 'Hình thoi' }],
    ['difficulty 0', { difficultyLevel: 0 }],
    ['difficulty 6', { difficultyLevel: 6 }],
    ['non-integer difficulty (2.5)', { difficultyLevel: 2.5 }],
    ['a relative imageUrl', { imageUrl: 'relative/path.png' }],
    ['an empty prompt', { prompt: '   ' }],
    ['an empty skillId', { skillId: '' }],
  ]

  it.each(invalidInputs)('returns VALIDATION_ERROR for %s — no write, no revalidate', async (_label, patch) => {
    const result = await createQuestionAction({ ...validInput, ...patch })

    expect('error' in result && result.error.code).toBe('VALIDATION_ERROR')
    expect(createMock).not.toHaveBeenCalled()
    expect(revalidatePathMock).not.toHaveBeenCalled()
  })

  it('returns SAVE_FAILED when the repository throws — no revalidate', async () => {
    createMock.mockRejectedValueOnce(new Error('db down'))

    const result = await createQuestionAction(validInput)

    expect('error' in result && result.error.code).toBe('SAVE_FAILED')
    expect(revalidatePathMock).not.toHaveBeenCalled()
  })
})

describe('updateQuestionAction', () => {
  it('updates by id with parsed input and revalidates', async () => {
    const result = await updateQuestionAction({ ...validInput, id: 'q1' })

    expect('data' in result && result.data).toEqual({ id: 'q1' })
    expect(updateMock).toHaveBeenCalledWith('q1', validInput)
    expect(revalidatePathMock).toHaveBeenCalledWith('/admin/questions')
  })

  it('returns VALIDATION_ERROR for a missing id', async () => {
    const result = await updateQuestionAction({ ...validInput, id: '' })

    expect('error' in result && result.error.code).toBe('VALIDATION_ERROR')
    expect(updateMock).not.toHaveBeenCalled()
  })

  it('returns VALIDATION_ERROR for invalid fields — no write', async () => {
    const result = await updateQuestionAction({ ...validInput, id: 'q1', difficultyLevel: 9 })

    expect('error' in result && result.error.code).toBe('VALIDATION_ERROR')
    expect(updateMock).not.toHaveBeenCalled()
    expect(revalidatePathMock).not.toHaveBeenCalled()
  })

  it('returns SAVE_FAILED when the repository throws', async () => {
    updateMock.mockRejectedValueOnce(new Error('db down'))

    const result = await updateQuestionAction({ ...validInput, id: 'q1' })

    expect('error' in result && result.error.code).toBe('SAVE_FAILED')
    expect(revalidatePathMock).not.toHaveBeenCalled()
  })
})

describe('deleteQuestionAction', () => {
  it('deletes and revalidates on success', async () => {
    const result = await deleteQuestionAction({ id: 'q1' })

    expect('data' in result && result.data).toEqual({ id: 'q1' })
    expect(deleteMock).toHaveBeenCalledWith('q1')
    expect(revalidatePathMock).toHaveBeenCalledWith('/admin/questions')
  })

  it('returns QUESTION_IN_USE on a Restrict FK violation (P2003) — history preserved (D2)', async () => {
    deleteMock.mockRejectedValueOnce(Object.assign(new Error('fk violation'), { code: 'P2003' }))

    const result = await deleteQuestionAction({ id: 'q1' })

    expect('error' in result && result.error.code).toBe('QUESTION_IN_USE')
    expect(revalidatePathMock).not.toHaveBeenCalled()
  })

  it('treats an already-deleted question (P2025) as success — idempotent', async () => {
    deleteMock.mockRejectedValueOnce(Object.assign(new Error('not found'), { code: 'P2025' }))

    const result = await deleteQuestionAction({ id: 'q1' })

    expect('data' in result && result.data).toEqual({ id: 'q1' })
    expect(revalidatePathMock).toHaveBeenCalledWith('/admin/questions')
  })

  it('returns DELETE_FAILED on any other throw', async () => {
    deleteMock.mockRejectedValueOnce(new Error('db down'))

    const result = await deleteQuestionAction({ id: 'q1' })

    expect('error' in result && result.error.code).toBe('DELETE_FAILED')
    expect(revalidatePathMock).not.toHaveBeenCalled()
  })

  it('returns VALIDATION_ERROR for an empty id — no delete attempted', async () => {
    const result = await deleteQuestionAction({ id: '' })

    expect('error' in result && result.error.code).toBe('VALIDATION_ERROR')
    expect(deleteMock).not.toHaveBeenCalled()
  })
})

describe('uploadQuestionImageAction', () => {
  it('uploads a valid image as a Buffer with name and type, returning the CDN URL', async () => {
    const formData = new FormData()
    formData.set('file', makeFile(1024, 'image/webp', 'shape.webp'))

    const result = await uploadQuestionImageAction(formData)

    expect('data' in result && result.data).toEqual({
      imageUrl: 'https://test.supabase.co/storage/v1/object/public/question-images/x.png',
    })
    const [buffer, name, type] = uploadMock.mock.calls[0]
    expect(Buffer.isBuffer(buffer)).toBe(true)
    expect(buffer.length).toBe(1024)
    expect(name).toBe('shape.webp')
    expect(type).toBe('image/webp')
    expect(revalidatePathMock).not.toHaveBeenCalled()
  })

  it('returns INVALID_IMAGE when no File is provided', async () => {
    const formData = new FormData()
    formData.set('file', 'not-a-file')

    const result = await uploadQuestionImageAction(formData)

    expect('error' in result && result.error.code).toBe('INVALID_IMAGE')
    expect(uploadMock).not.toHaveBeenCalled()
  })

  it('returns INVALID_IMAGE for a disallowed content type', async () => {
    const formData = new FormData()
    formData.set('file', makeFile(10, 'image/gif', 'anim.gif'))

    const result = await uploadQuestionImageAction(formData)

    expect('error' in result && result.error.code).toBe('INVALID_IMAGE')
    expect(uploadMock).not.toHaveBeenCalled()
  })

  it('returns INVALID_IMAGE for a file over 2 MB', async () => {
    const formData = new FormData()
    formData.set('file', makeFile(2 * 1024 * 1024 + 1, 'image/png'))

    const result = await uploadQuestionImageAction(formData)

    expect('error' in result && result.error.code).toBe('INVALID_IMAGE')
    expect(uploadMock).not.toHaveBeenCalled()
  })

  it('accepts a file of exactly 2 MB', async () => {
    const formData = new FormData()
    formData.set('file', makeFile(2 * 1024 * 1024, 'image/png'))

    const result = await uploadQuestionImageAction(formData)

    expect('data' in result).toBe(true)
  })

  it('returns UPLOAD_FAILED when the storage adapter throws', async () => {
    uploadMock.mockRejectedValueOnce(new Error('bucket missing'))
    const formData = new FormData()
    formData.set('file', makeFile(10, 'image/png'))

    const result = await uploadQuestionImageAction(formData)

    expect('error' in result && result.error.code).toBe('UPLOAD_FAILED')
  })
})
