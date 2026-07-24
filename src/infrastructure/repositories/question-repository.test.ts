import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/db', () => ({
  db: {
    question: {
      findMany: vi.fn(),
      count: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
    skill: { findMany: vi.fn() },
  },
}))

import { db } from '@/lib/db'
import {
  listQuestionsForLibrary,
  listSkills,
  countQuestionsInGradeBand,
  listQuestionsForAdmin,
  getQuestionForEdit,
  createQuestion,
  updateQuestion,
  deleteQuestion,
} from './question-repository'

const questionFindMany = db.question.findMany as unknown as ReturnType<typeof vi.fn>
const questionCount = db.question.count as unknown as ReturnType<typeof vi.fn>
const questionFindUnique = db.question.findUnique as unknown as ReturnType<typeof vi.fn>
const questionCreate = db.question.create as unknown as ReturnType<typeof vi.fn>
const questionUpdate = db.question.update as unknown as ReturnType<typeof vi.fn>
const questionDelete = db.question.delete as unknown as ReturnType<typeof vi.fn>
const skillFindMany = db.skill.findMany as unknown as ReturnType<typeof vi.fn>

beforeEach(() => {
  questionFindMany.mockReset()
  questionCount.mockReset()
  questionFindUnique.mockReset()
  questionCreate.mockReset()
  questionUpdate.mockReset()
  questionDelete.mockReset()
  skillFindMany.mockReset()
})

describe('listQuestionsForLibrary', () => {
  it('filters by gradeBand only when no skillId is given', async () => {
    questionFindMany.mockResolvedValueOnce([])

    await listQuestionsForLibrary({ gradeBand: 'GRADE_1' })

    const callArg = questionFindMany.mock.calls[0][0]
    expect(callArg.where).toEqual({ gradeBand: 'GRADE_1' })
    expect(callArg.orderBy).toEqual([{ skillId: 'asc' }, { difficultyLevel: 'asc' }])
  })

  it('adds the skillId filter when given', async () => {
    questionFindMany.mockResolvedValueOnce([])

    await listQuestionsForLibrary({ gradeBand: 'GRADE_2', skillId: 'skill-1' })

    expect(questionFindMany.mock.calls[0][0].where).toEqual({ gradeBand: 'GRADE_2', skillId: 'skill-1' })
  })

  it('returns lean items without correctAnswer or choices', async () => {
    questionFindMany.mockResolvedValueOnce([
      {
        id: 'q1',
        prompt: 'Hình nào tiếp theo?',
        imageUrl: null,
        choices: ['a', 'b'],
        correctAnswer: 'a',
        skillId: 'skill-1',
        gradeBand: 'GRADE_1',
        difficultyLevel: 3,
        skill: { id: 'skill-1', code: 'pattern-recognition', name: 'Nhận diện quy luật' },
      },
    ])

    const items = await listQuestionsForLibrary({ gradeBand: 'GRADE_1' })

    expect(items).toEqual([
      {
        id: 'q1',
        prompt: 'Hình nào tiếp theo?',
        skillCode: 'pattern-recognition',
        skillName: 'Nhận diện quy luật',
        difficultyLevel: 3,
      },
    ])
    expect(items[0]).not.toHaveProperty('correctAnswer')
    expect(items[0]).not.toHaveProperty('choices')
  })
})

describe('listSkills', () => {
  it('lists skills ordered by name with a lean select', async () => {
    skillFindMany.mockResolvedValueOnce([])

    await listSkills()

    expect(skillFindMany).toHaveBeenCalledWith({
      orderBy: { name: 'asc' },
      select: { id: true, code: true, name: true },
    })
  })
})

describe('countQuestionsInGradeBand', () => {
  it('counts only questions with the given ids AND grade band', async () => {
    questionCount.mockResolvedValueOnce(2)

    const count = await countQuestionsInGradeBand(['q1', 'q2'], 'GRADE_3')

    expect(count).toBe(2)
    expect(questionCount).toHaveBeenCalledWith({ where: { id: { in: ['q1', 'q2'] }, gradeBand: 'GRADE_3' } })
  })
})

describe('listQuestionsForAdmin', () => {
  it('lists ALL questions with the admin ordering and skill name include', async () => {
    questionFindMany.mockResolvedValueOnce([])

    await listQuestionsForAdmin()

    expect(questionFindMany).toHaveBeenCalledWith({
      include: { skill: { select: { name: true } } },
      orderBy: [{ gradeBand: 'asc' }, { skillId: 'asc' }, { difficultyLevel: 'asc' }],
    })
  })

  it('maps rows to the admin list shape including editable fields', async () => {
    questionFindMany.mockResolvedValueOnce([
      {
        id: 'q1',
        prompt: 'Hình nào tiếp theo?',
        imageUrl: 'https://cdn.example/img.png',
        choices: ['a', 'b'],
        correctAnswer: 'a',
        skillId: 'skill-1',
        gradeBand: 'GRADE_2',
        difficultyLevel: 4,
        skill: { name: 'Nhận diện quy luật' },
      },
    ])

    const items = await listQuestionsForAdmin()

    expect(items).toEqual([
      {
        id: 'q1',
        prompt: 'Hình nào tiếp theo?',
        skillName: 'Nhận diện quy luật',
        gradeBand: 'GRADE_2',
        difficultyLevel: 4,
        imageUrl: 'https://cdn.example/img.png',
        choices: ['a', 'b'],
        correctAnswer: 'a',
        skillId: 'skill-1',
      },
    ])
  })

  it('normalizes non-string choices JSON in list rows', async () => {
    questionFindMany.mockResolvedValueOnce([
      {
        id: 'q1',
        prompt: 'p',
        imageUrl: null,
        choices: { bad: 'shape' },
        correctAnswer: 'x',
        skillId: 'skill-1',
        gradeBand: 'GRADE_1',
        difficultyLevel: 1,
        skill: { name: 'n' },
      },
    ])

    const items = await listQuestionsForAdmin()

    expect(items[0].choices).toEqual([])
  })
})

describe('getQuestionForEdit', () => {
  it('returns null when the question does not exist', async () => {
    questionFindUnique.mockResolvedValueOnce(null)

    expect(await getQuestionForEdit('missing')).toBeNull()
    expect(questionFindUnique).toHaveBeenCalledWith({ where: { id: 'missing' } })
  })

  it('returns the full editable shape with string[] choices', async () => {
    questionFindUnique.mockResolvedValueOnce({
      id: 'q1',
      prompt: '2 + 2 = ?',
      imageUrl: null,
      choices: ['3', '4'],
      correctAnswer: '4',
      skillId: 'skill-1',
      gradeBand: 'GRADE_1',
      difficultyLevel: 1,
    })

    expect(await getQuestionForEdit('q1')).toEqual({
      id: 'q1',
      prompt: '2 + 2 = ?',
      choices: ['3', '4'],
      correctAnswer: '4',
      skillId: 'skill-1',
      gradeBand: 'GRADE_1',
      difficultyLevel: 1,
      imageUrl: null,
    })
  })

  it('normalizes non-array choices JSON to an empty array', async () => {
    questionFindUnique.mockResolvedValueOnce({
      id: 'q1',
      prompt: 'p',
      imageUrl: null,
      choices: { bad: 'shape' },
      correctAnswer: 'x',
      skillId: 'skill-1',
      gradeBand: 'GRADE_1',
      difficultyLevel: 1,
    })

    const question = await getQuestionForEdit('q1')

    expect(question?.choices).toEqual([])
  })

  it('filters non-string members out of a mixed-type choices array', async () => {
    questionFindUnique.mockResolvedValueOnce({
      id: 'q1',
      prompt: 'p',
      imageUrl: null,
      choices: ['a', 1, null, 'b', { x: 1 }],
      correctAnswer: 'a',
      skillId: 'skill-1',
      gradeBand: 'GRADE_1',
      difficultyLevel: 1,
    })

    const question = await getQuestionForEdit('q1')

    expect(question?.choices).toEqual(['a', 'b'])
  })
})

const validWriteInput = {
  prompt: 'Chọn hình đúng',
  choices: ['a', 'b', 'c'],
  correctAnswer: 'b',
  skillId: 'skill-1',
  gradeBand: 'GRADE_1' as const,
  difficultyLevel: 2,
  imageUrl: null,
}

describe('createQuestion', () => {
  it('creates the question and returns its id', async () => {
    questionCreate.mockResolvedValueOnce({ id: 'new-id' })

    const result = await createQuestion(validWriteInput)

    expect(result).toEqual({ id: 'new-id' })
    expect(questionCreate).toHaveBeenCalledWith({ data: validWriteInput })
  })
})

describe('updateQuestion', () => {
  it('updates by id with the full write input', async () => {
    questionUpdate.mockResolvedValueOnce({})

    await updateQuestion('q1', validWriteInput)

    expect(questionUpdate).toHaveBeenCalledWith({ where: { id: 'q1' }, data: validWriteInput })
  })
})

describe('deleteQuestion', () => {
  it('issues a bare delete by id (P2003 handling is the action layer, D2)', async () => {
    questionDelete.mockResolvedValueOnce({})

    await deleteQuestion('q1')

    expect(questionDelete).toHaveBeenCalledWith({ where: { id: 'q1' } })
  })

  it('propagates delete errors untouched', async () => {
    const fk = Object.assign(new Error('fk violation'), { code: 'P2003' })
    questionDelete.mockRejectedValueOnce(fk)

    await expect(deleteQuestion('q1')).rejects.toBe(fk)
  })
})
