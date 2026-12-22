import fs from 'fs'
import path from 'path'
import { createClient } from '@supabase/supabase-js'

function getEnvVar(name: string): string | undefined {
  if (process.env[name]) return process.env[name]
  const envPath = path.join(process.cwd(), '.env.local')
  if (!fs.existsSync(envPath)) return undefined
  const content = fs.readFileSync(envPath, 'utf-8')
  const match = content.match(new RegExp(`^${name}=(.+)$`, 'm'))
  return match?.[1]?.trim().replace(/^["']|["']$/g, '')
}

const BUCKET_NAME = 'scansafe-reels-temp'

/**
 * Temporarily uploads the rendered MP4 to Supabase Storage so Meta Graph API can ingest video_url.
 * Returns a cleanup callback that deletes the remote file immediately after publishing.
 */
export async function stageVideoForMetaIngest(localVideoPath: string): Promise<{
  publicUrl: string
  cleanupRemote: () => Promise<void>
}> {
  const supabaseUrl = getEnvVar('NEXT_PUBLIC_SUPABASE_URL')
  const serviceKey = getEnvVar('SUPABASE_SERVICE_ROLE_KEY')

  if (!supabaseUrl || !serviceKey) {
    throw new Error('Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY for Meta video_url staging')
  }

  const supabase = createClient(supabaseUrl, serviceKey)

  // Ensure public bucket exists
  const { data: buckets } = await supabase.storage.listBuckets()
  const exists = (buckets || []).some(b => b.name === BUCKET_NAME)
  if (!exists) {
    const { error: createErr } = await supabase.storage.createBucket(BUCKET_NAME, {
      public: true,
      fileSizeLimit: 104857600, // 100 MB
    })
    if (createErr && !createErr.message.toLowerCase().includes('already exists')) {
      throw new Error(`Failed to create Supabase staging bucket: ${createErr.message}`)
    }
  }

  const fileName = path.basename(localVideoPath)
  const objectKey = `staging/${Date.now()}_${fileName}`
  const buffer = fs.readFileSync(localVideoPath)

  const { error: uploadErr } = await supabase.storage
    .from(BUCKET_NAME)
    .upload(objectKey, buffer, { contentType: 'video/mp4', upsert: true })

  if (uploadErr) {
    throw new Error(`Supabase staging upload failed: ${uploadErr.message}`)
  }

  const { data: pubData } = supabase.storage.from(BUCKET_NAME).getPublicUrl(objectKey)

  return {
    publicUrl: pubData.publicUrl,
    cleanupRemote: async () => {
      await supabase.storage.from(BUCKET_NAME).remove([objectKey]).catch(() => {})
    },
  }
}
