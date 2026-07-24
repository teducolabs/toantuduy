import { createClient } from '@supabase/supabase-js'
import { env } from '@/lib/env'

// AD-13: the ONLY file that may import the Supabase SDK. Server-side only —
// service-role key, no session persistence, no browser client.
const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
})

// Bucket is a code constant, not an env var (7.4 D4). Created once manually
// in the Supabase dashboard as a PUBLIC bucket.
export const QUESTION_IMAGES_BUCKET = 'question-images'

const EXTENSION_BY_CONTENT_TYPE: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
}

// Question images use fully-qualified CDN URLs; never relative paths or blob URLs.
// Storage path is derived from a random UUID + MIME type — never the user filename.
export async function uploadQuestionImage(
  file: Buffer,
  _filename: string,
  contentType: string
): Promise<string> {
  const ext = EXTENSION_BY_CONTENT_TYPE[contentType]
  if (!ext) {
    throw new Error(`Unsupported image content type: ${contentType}`)
  }

  const path = `${crypto.randomUUID()}.${ext}`
  const { error } = await supabase.storage.from(QUESTION_IMAGES_BUCKET).upload(path, file, { contentType })
  if (error) {
    throw new Error(`Question image upload failed: ${error.message}`)
  }

  return supabase.storage.from(QUESTION_IMAGES_BUCKET).getPublicUrl(path).data.publicUrl
}
