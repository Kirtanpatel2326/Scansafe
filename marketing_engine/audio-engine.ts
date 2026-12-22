import fs from 'fs'
import path from 'path'
import { execFileSync } from 'child_process'
import { BrandConfig, StoryboardDocument } from './types'

const gTTS = require('gtts')

function getEnvVar(name: string): string | undefined {
  if (process.env[name]) return process.env[name]
  const envPath = path.join(process.cwd(), '.env.local')
  if (!fs.existsSync(envPath)) return undefined
  const content = fs.readFileSync(envPath, 'utf-8')
  const match = content.match(new RegExp(`^${name}=(.+)$`, 'm'))
  return match?.[1]?.trim().replace(/^["']|["']$/g, '')
}

function getAudioDuration(filePath: string): number {
  const out = execFileSync(
    'ffprobe',
    ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', filePath],
    { encoding: 'utf-8' }
  ).trim()
  return Math.max(0.5, parseFloat(out) || 1.0)
}

function pcm16ToWav(pcmBuffer: Buffer, sampleRate = 24000, channels = 1): Buffer {
  const byteRate = sampleRate * channels * 2
  const blockAlign = channels * 2
  const header = Buffer.alloc(44)
  header.write('RIFF', 0)
  header.writeUInt32LE(36 + pcmBuffer.length, 4)
  header.write('WAVE', 8)
  header.write('fmt ', 12)
  header.writeUInt32LE(16, 16)
  header.writeUInt16LE(1, 20)
  header.writeUInt16LE(channels, 22)
  header.writeUInt32LE(sampleRate, 24)
  header.writeUInt32LE(byteRate, 28)
  header.writeUInt16LE(blockAlign, 32)
  header.writeUInt16LE(16, 34)
  header.write('data', 36)
  header.writeUInt32LE(pcmBuffer.length, 40)
  return Buffer.concat([header, pcmBuffer])
}

async function synthesizeSceneSpeech(
  text: string,
  outWavPath: string,
  brand: BrandConfig,
  speaker: 'male' | 'female' = 'female'
): Promise<number> {
  const apiKey = getEnvVar('GEMINI_API_KEY')
  const geminiTtsModels = [
    'gemini-3.1-flash-tts-preview',
    'gemini-3.8-flash-tts',
    'gemini-2.5-flash-preview-tts',
  ]
  const voiceName = speaker === 'male' ? 'Puck' : (brand.voiceStyle.geminiVoice || 'Aoede')

  // 1. Primary: Gemini TTS models (cascading on 429 rate-limits)
  if (apiKey) {
    for (const model of geminiTtsModels) {
      try {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: AbortSignal.timeout(45_000),
            body: JSON.stringify({
              contents: [
                {
                  parts: [
                    {
                      text: `Speak briskly, warmly, and energetically at a snappy Instagram Reel narrator pace with minimal pauses (do not read stage directions): ${text}`,
                    },
                  ],
                },
              ],
              generationConfig: {
                responseModalities: ['AUDIO'],
                speechConfig: {
                  voiceConfig: {
                    prebuiltVoiceConfig: { voiceName },
                  },
                },
              },
            }),
          }
        )

        if (res.status === 429) {
          console.warn(`⚠️ ${model} rate-limited (429), trying next TTS model...`)
          continue
        }
        if (!res.ok) {
          console.warn(`⚠️ ${model} returned ${res.status}, trying next TTS model...`)
          continue
        }

        const data = await res.json()
        const audioPart = data?.candidates?.[0]?.content?.parts?.find((p: any) => p.inlineData?.data)
        if (audioPart) {
          const rawBuf = Buffer.from(audioPart.inlineData.data, 'base64')
          const rawPcmPath = `${outWavPath}.raw.wav`
          fs.writeFileSync(rawPcmPath, pcm16ToWav(rawBuf, 24000, 1))
          execFileSync(
            'ffmpeg',
            [
              '-y',
              '-i',
              rawPcmPath,
              '-af',
              'silenceremove=start_periods=1:start_silence=0.03:start_threshold=-35dB:stop_periods=-1:stop_duration=0.25:stop_threshold=-35dB,areverse,silenceremove=start_periods=1:start_silence=0.04:start_threshold=-35dB,areverse',
              '-ar',
              '48000',
              '-ac',
              '2',
              outWavPath,
            ],
            { stdio: 'ignore' }
          )
          fs.unlinkSync(rawPcmPath)
          return getAudioDuration(outWavPath)
        }
      } catch (err: any) {
        console.warn(`⚠️ ${model} error (${err.message}), trying next TTS option...`)
      }
    }
  }

  // 2. Fallback: gTTS (reliable HTTP TTS with energetic +10% pace)
  try {
    const tmpMp3 = `${outWavPath}.gtts.mp3`
    await new Promise<void>((resolve, reject) => {
      const tts = new gTTS(text, 'en')
      tts.save(tmpMp3, (err: Error | null) => (err ? reject(err) : resolve()))
    })
    execFileSync(
      'ffmpeg',
      ['-y', '-i', tmpMp3, '-af', 'atempo=1.10', '-ar', '48000', '-ac', '2', outWavPath],
      { stdio: 'ignore' }
    )
    fs.unlinkSync(tmpMp3)
    return getAudioDuration(outWavPath)
  } catch (err: any) {
    console.warn(`⚠️ gTTS fallback failed (${err.message}), falling back to macOS say...`)
  }

  // 3. Offline Final Fallback: macOS say
  const tmpAiff = `${outWavPath}.aiff`
  execFileSync('say', ['-v', speaker === 'male' ? 'Rishi' : 'Aman', '-r', '190', '-o', tmpAiff, text])
  execFileSync('ffmpeg', ['-y', '-i', tmpAiff, '-ar', '48000', '-ac', '2', outWavPath], {
    stdio: 'ignore',
  })
  fs.unlinkSync(tmpAiff)
  return getAudioDuration(outWavPath)
}

/**
 * Generates an upbeat energetic 124 BPM pop/electronic groove cleanly with FFmpeg
 */
function generateAmbientMusicBed(durationSec: number, outPath: string) {
  // 124 BPM (2.067 Hz beat): snappy bass pulse + bright uplifting chord progression + crisp hi-hat rhythm
  execFileSync(
    'ffmpeg',
    [
      '-y',
      '-f',
      'lavfi',
      '-i',
      `aevalsrc='0.22*sin(2*PI*110.00*t)*exp(-4*mod(t,0.484))+0.14*sin(2*PI*220.00*t)*(0.5+0.5*sin(2*PI*4.132*t))+0.11*sin(2*PI*277.18*t)*(0.5+0.5*sin(2*PI*2.066*t))+0.10*sin(2*PI*329.63*t)+0.06*(random(0)-0.5)*exp(-25*mod(t+0.242,0.484))':s=48000:d=${durationSec.toFixed(2)}`,
      '-af',
      `lowpass=f=4800,highpass=f=65,afade=t=in:st=0:d=0.25,afade=t=out:st=${Math.max(0.4, durationSec - 0.8).toFixed(2)}:d=0.8,volume=0.32`,
      '-ac',
      '2',
      '-ar',
      '48000',
      outPath,
    ],
    { stdio: 'ignore' }
  )
}

export interface AudioMasterResult {
  masterAudioPath: string
  totalDurationSeconds: number
  sceneTimings: Array<{
    sceneNumber: number
    startTime: number
    endTime: number
    durationSeconds: number
    speechDurationSeconds: number
  }>
}

/**
 * Synthesizes per-scene voiceover, syncs storyboard scene boundaries to exact spoken lengths
 * (clamped <= 29.8s total), ducks background music under speech via sidechaincompress,
 * and normalizes master audio to -14 LUFS broadcast standard.
 */
export async function buildMasterAudio(
  storyboard: StoryboardDocument,
  brand: BrandConfig,
  workDir: string
): Promise<AudioMasterResult> {
  const sceneAudioFiles: string[] = []
  const rawDurations: number[] = []

  for (const scene of storyboard.scenes) {
    const sceneWav = path.join(workDir, `vo_scene_${scene.sceneNumber}.wav`)
    const speechDur = await synthesizeSceneSpeech(scene.voiceoverText, sceneWav, brand, scene.speaker || 'female')
    sceneAudioFiles.push(sceneWav)
    rawDurations.push(speechDur)
    await new Promise(r => setTimeout(r, 400))
  }

  const isCtaIndex = rawDurations.length - 1
  const perSceneTempo = rawDurations.map((d, i) => {
    if (i === isCtaIndex && d > 3.5) {
      return Math.min(1.9, d / 3.0)
    }
    return 1.08
  })

  const adjustedDurations = rawDurations.map((d, i) => d / perSceneTempo[i])
  const paddedDurations = adjustedDurations.map((d, i) =>
    i === isCtaIndex ? Math.max(d + 0.35, 2.5) : d + 0.12
  )
  let totalDur = paddedDurations.reduce((a, b) => a + b, 0)

  const globalSpeedFactor = totalDur > 27.5 ? totalDur / 27.0 : 1.0

  const finalSceneWavs: string[] = []
  const sceneTimings: AudioMasterResult['sceneTimings'] = []
  let cursor = 0

  for (let i = 0; i < storyboard.scenes.length; i++) {
    const srcWav = sceneAudioFiles[i]
    const spedWav = path.join(workDir, `vo_scene_${i + 1}_synced.wav`)
    const padTail = i === isCtaIndex ? 0.35 : 0.12
    const combinedTempo = Math.min(2.0, perSceneTempo[i] * globalSpeedFactor)
    const tempoFilter = `atempo=${combinedTempo.toFixed(3)},`

    execFileSync(
      'ffmpeg',
      [
        '-y',
        '-i',
        srcWav,
        '-af',
        `${tempoFilter}apad=pad_dur=${padTail}`,
        '-ar',
        '48000',
        '-ac',
        '2',
        spedWav,
      ],
      { stdio: 'ignore' }
    )

    const actualDur = getAudioDuration(spedWav)
    finalSceneWavs.push(spedWav)
    sceneTimings.push({
      sceneNumber: storyboard.scenes[i].sceneNumber,
      startTime: Number(cursor.toFixed(3)),
      endTime: Number((cursor + actualDur).toFixed(3)),
      durationSeconds: Number(actualDur.toFixed(3)),
      speechDurationSeconds: Number((actualDur - padTail).toFixed(3)),
    })
    cursor += actualDur
  }

  totalDur = Number(cursor.toFixed(3))

  const concatListPath = path.join(workDir, 'vo_concat.txt')
  fs.writeFileSync(
    concatListPath,
    finalSceneWavs.map(f => `file '${f.replace(/'/g, "'\\''")}'`).join('\n'),
    'utf-8'
  )
  const fullVoPath = path.join(workDir, 'voiceover_full.wav')
  execFileSync(
    'ffmpeg',
    ['-y', '-f', 'concat', '-safe', '0', '-i', concatListPath, '-c', 'copy', fullVoPath],
    { stdio: 'ignore' }
  )

  const musicPath = path.join(workDir, 'music_bed.wav')
  generateAmbientMusicBed(totalDur, musicPath)

  const masterAudioPath = path.join(workDir, 'master_audio.wav')
  execFileSync(
    'ffmpeg',
    [
      '-y',
      '-i',
      fullVoPath,
      '-i',
      musicPath,
      '-filter_complex',
      `[0:a]aresample=48000,highpass=f=85,acompressor=threshold=-18dB:ratio=3:attack=5:release=60[vo];` +
        `[vo]asplit=2[vo_sc][vo_mix];` +
        `[1:a][vo_sc]sidechaincompress=threshold=0.03:ratio=8:attack=15:release=280[ducked_music];` +
        `[vo_mix][ducked_music]amix=inputs=2:duration=first:weights=1 0.55,` +
        `loudnorm=I=-14:TP=-1.0:LRA=7[out]`,
      '-map',
      '[out]',
      '-ar',
      '48000',
      '-ac',
      '2',
      masterAudioPath,
    ],
    { stdio: 'ignore' }
  )

  return {
    masterAudioPath,
    totalDurationSeconds: totalDur,
    sceneTimings,
  }
}
