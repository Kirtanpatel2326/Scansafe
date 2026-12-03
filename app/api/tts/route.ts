import { NextRequest, NextResponse } from 'next/server'
import { UniversalEdgeTTS } from 'edge-tts-universal'
import axios from 'axios'

export const maxDuration = 30 // Prevent API gateway timeouts

function pcmToWav(pcmBuffer: Buffer, sampleRate = 24000, channels = 1, bitDepth = 16): Buffer {
  const byteRate = (sampleRate * channels * bitDepth) / 8
  const blockAlign = (channels * bitDepth) / 8
  const wavHeader = Buffer.alloc(44)
  wavHeader.write('RIFF', 0)
  wavHeader.writeUInt32LE(36 + pcmBuffer.length, 4)
  wavHeader.write('WAVE', 8)
  wavHeader.write('fmt ', 12)
  wavHeader.writeUInt32LE(16, 16)
  wavHeader.writeUInt16LE(1, 20) // PCM
  wavHeader.writeUInt16LE(channels, 22)
  wavHeader.writeUInt32LE(sampleRate, 24)
  wavHeader.writeUInt32LE(byteRate, 28)
  wavHeader.writeUInt16LE(blockAlign, 32)
  wavHeader.writeUInt16LE(bitDepth, 34)
  wavHeader.write('data', 36)
  wavHeader.writeUInt32LE(pcmBuffer.length, 40)
  return Buffer.concat([wavHeader, pcmBuffer])
}

// Premium native female voice models for all 18 languages
const VOICE_MAPPINGS: Record<string, string> = {
  hi: 'hi-IN-SwaraNeural', // Hindi (Female)
  gu: 'gu-IN-DhwaniNeural', // Gujarati (Female)
  ta: 'ta-IN-PallaviNeural', // Tamil (Female)
  te: 'te-IN-ShrutiNeural', // Telugu (Female)
  kn: 'kn-IN-SapnaNeural', // Kannada (Female)
  mr: 'mr-IN-AarohiNeural', // Marathi (Female)
  bn: 'bn-IN-TanishaNeural', // Bengali (Female)
  es: 'es-ES-ElviraNeural', // Spanish (Female)
  fr: 'fr-FR-DeniseNeural', // French (Female)
  ar: 'ar-AE-FatimaNeural', // Arabic (Female)
  de: 'de-DE-KatjaNeural', // German (Female)
  it: 'it-IT-ElsaNeural', // Italian (Female)
  pt: 'pt-BR-FranciscaNeural', // Portuguese (Female)
  ru: 'ru-RU-SvetlanaNeural', // Russian (Female)
  ja: 'ja-JP-NanamiNeural', // Japanese (Female)
  ko: 'ko-KR-SunHiNeural', // Korean (Female)
  zh: 'zh-CN-XiaoxiaoNeural', // Chinese (Female)
  en: 'en-US-AvaMultilingualNeural' // English (Top Studio Female - Multilingual)
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url)
  const text = searchParams.get('text')
  const rawLang = searchParams.get('lang') || 'en'
  const langKey = rawLang.startsWith('zh') ? 'zh' : rawLang

  if (!text) {
    return new NextResponse('Missing text parameter', { status: 400 })
  }

  // Cap text length to avoid voice engine errors
  const cleanText = text.slice(0, 1000)
  
  // Choose voice model
  const voice = VOICE_MAPPINGS[langKey] || VOICE_MAPPINGS.en

  try {
    const tts = new UniversalEdgeTTS(cleanText)
    tts.voice = voice
    const result = await tts.synthesize()
    
    // Convert Web Response stream or Blob back to arrayBuffer/buffer
    const arrayBuffer = await result.audio.arrayBuffer()
    const buffer = Buffer.from(arrayBuffer)
    if (buffer.byteLength < 100) {
      throw new Error('Edge TTS returned empty audio buffer')
    }

    return new NextResponse(buffer, {
      headers: {
        'Content-Type': 'audio/mpeg',
        'Cache-Control': 'public, max-age=31536000, immutable',
      }
    })
  } catch (error: any) {
    console.warn('Edge TTS failed, attempting Gemini Studio Female fallback:', error?.message || error)

    // High-quality Gemini Studio AI Female Voice (Aoede) fallback before legacy gTTS
    const geminiApiKey = process.env.GEMINI_API_KEY
    if (geminiApiKey) {
      try {
        const geminiRes = await axios.post(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-tts:generateContent?key=${geminiApiKey}`,
          {
            contents: [{ parts: [{ text: cleanText }] }],
            generationConfig: {
              responseModalities: ['AUDIO'],
              speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Aoede' } } },
            },
          },
          { timeout: 15000 }
        )
        const b64Audio = geminiRes.data?.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data
        if (b64Audio) {
          const wavBuffer = pcmToWav(Buffer.from(b64Audio, 'base64'), 24000, 1, 16)
          return new NextResponse(new Uint8Array(wavBuffer), {
            headers: {
              'Content-Type': 'audio/wav',
              'Cache-Control': 'public, max-age=31536000, immutable',
            }
          })
        }
      } catch (geminiTtsErr: any) {
        console.warn('Gemini Studio TTS fallback failed:', geminiTtsErr?.message || geminiTtsErr)
      }
    }

    // Legacy fallback using public translate wrapper if both Edge TTS and Gemini TTS fail
    try {
      const { default: gTTS } = await import('gtts')
      const legacyGtts = new gTTS(cleanText, langKey.startsWith('zh') ? 'zh' : langKey)
      const nodeStream = legacyGtts.stream()
      
      const webStream = new ReadableStream({
        start(controller) {
          nodeStream.on('data', (chunk) => controller.enqueue(chunk))
          nodeStream.on('end', () => controller.close())
          nodeStream.on('error', (err) => controller.error(err))
        }
      })
      
      return new NextResponse(webStream, {
        headers: {
          'Content-Type': 'audio/mpeg',
          'Cache-Control': 'public, max-age=31536000, immutable',
        }
      })
    } catch (fallbackError) {
      console.error('All TTS paths failed:', fallbackError)
      return new NextResponse('Text-to-speech generation failed', { status: 500 })
    }
  }
}
