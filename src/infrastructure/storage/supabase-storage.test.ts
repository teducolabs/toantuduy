import { describe, it, expect, vi, beforeEach } from 'vitest'

const { uploadMock, getPublicUrlMock, fromMock, createClientMock } = vi.hoisted(() => {
  const uploadMock = vi.fn()
  const getPublicUrlMock = vi.fn()
  const fromMock = vi.fn(() => ({ upload: uploadMock, getPublicUrl: getPublicUrlMock }))
  const createClientMock = vi.fn((..._args: unknown[]) => ({ storage: { from: fromMock } }))
  return { uploadMock, getPublicUrlMock, fromMock, createClientMock }
})

vi.mock('@supabase/supabase-js', () => ({
  createClient: (...args: unknown[]) => createClientMock(...args),
}))
// Must be mocked BEFORE import — the adapter constructs its client at module level.
vi.mock('@/lib/env', () => ({
  env: { SUPABASE_URL: 'https://test.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'k' },
}))

import { uploadQuestionImage, QUESTION_IMAGES_BUCKET } from './supabase-storage'

beforeEach(() => {
  uploadMock.mockReset()
  getPublicUrlMock.mockReset()
  fromMock.mockClear()

  uploadMock.mockResolvedValue({ data: { path: 'x' }, error: null })
  getPublicUrlMock.mockReturnValue({
    data: { publicUrl: 'https://test.supabase.co/storage/v1/object/public/question-images/x.png' },
  })
})

describe('module-level client', () => {
  it('creates a server-side client from validated env with no session persistence', () => {
    expect(createClientMock).toHaveBeenCalledWith('https://test.supabase.co', 'k', {
      auth: { persistSession: false },
    })
  })
})

describe('QUESTION_IMAGES_BUCKET', () => {
  it('is the fixed code constant (D4 — not an env var)', () => {
    expect(QUESTION_IMAGES_BUCKET).toBe('question-images')
  })
})

describe('uploadQuestionImage', () => {
  const buffer = Buffer.from('image-bytes')

  it('uploads to the question-images bucket and returns the public CDN URL', async () => {
    const url = await uploadQuestionImage(buffer, 'photo.png', 'image/png')

    expect(fromMock).toHaveBeenCalledWith(QUESTION_IMAGES_BUCKET)
    expect(url).toBe('https://test.supabase.co/storage/v1/object/public/question-images/x.png')
  })

  const extensionCases: [string, string][] = [
    ['image/png', 'png'],
    ['image/jpeg', 'jpg'],
    ['image/webp', 'webp'],
  ]

  it.each(extensionCases)('derives the path extension from contentType %s (never the filename)', async (contentType, ext) => {
    await uploadQuestionImage(buffer, '../evil name.exe', contentType)

    const [path, file, options] = uploadMock.mock.calls[0]
    expect(path).toMatch(new RegExp(`^[0-9a-f-]{36}\\.${ext}$`))
    expect(file).toBe(buffer)
    expect(options).toEqual({ contentType })
  })

  it('passes the same path to upload and getPublicUrl', async () => {
    await uploadQuestionImage(buffer, 'photo.jpg', 'image/jpeg')

    expect(getPublicUrlMock).toHaveBeenCalledWith(uploadMock.mock.calls[0][0])
  })

  it('throws on an unsupported content type without uploading', async () => {
    await expect(uploadQuestionImage(buffer, 'doc.gif', 'image/gif')).rejects.toThrow(
      'Unsupported image content type'
    )
    expect(uploadMock).not.toHaveBeenCalled()
  })

  it('throws when the upload returns an error', async () => {
    uploadMock.mockResolvedValueOnce({ data: null, error: { message: 'bucket missing' } })

    await expect(uploadQuestionImage(buffer, 'photo.png', 'image/png')).rejects.toThrow(
      'Question image upload failed: bucket missing'
    )
    expect(getPublicUrlMock).not.toHaveBeenCalled()
  })
})
