import {
  ActivityHandling, Behavior, FunctionResponseScheduling, GoogleGenAI, Modality,
} from '@google/genai'
import type { Session } from '@google/genai'

const model = 'gemini-4-live'
const captionTool = 'publish_caption'
const maxCaptionLength = 4000

type Caption = { transcript: string; translation: string }

function readCaption(value: unknown): Caption | null {
  if (!value || typeof value !== 'object') return null
  const { transcript, translation } = value as Record<string, unknown>
  if (typeof transcript !== 'string' || typeof translation !== 'string' ||
      transcript.length > maxCaptionLength || translation.length > maxCaptionLength) return null
  if (!transcript.trim() || !translation.trim()) return null
  return { transcript: transcript.trim(), translation: translation.trim() }
}

export async function validateGeminiKey(apiKey: string) {
  try {
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}`, {
      headers: { 'x-goog-api-key': apiKey },
      signal: AbortSignal.timeout(8000),
    })
    if (!response.ok) throw new Error()
  } catch {
    throw new Error('Could not verify the Gemini API key for Gemini 4 Live.')
  }
}

export function startGeminiCaptions(apiKey: string, language: string, events: {
  ready: () => void
  caption: (caption: Caption) => void
  unavailable: () => void
  reconnect: () => void
}) {
  const ai = new GoogleGenAI({ apiKey, apiVersion: 'v1beta' })
  const prompt = `You are a real-time speech translator. Detect the spoken language automatically and return its original transcript and translation into ${language} as JSON:

{"transcript":"original speech","translation":"translated speech"}

Preserve meaning. Do not answer or explain. Output JSON only.`
  let session: Session | undefined
  let setupComplete = false
  let ready = false
  let closed = false
  let text = ''
  let outputTranscription = ''
  let published = false
  const toolIds = new Set<string>()

  const sendReady = () => {
    if (!closed && session && setupComplete && !ready) {
      ready = true
      events.ready()
    }
  }
  const publish = (caption: Caption | null) => {
    if (!caption) return
    published = true
    events.caption(caption)
  }

  void ai.live.connect({
    model,
    config: {
      responseModalities: [Modality.AUDIO],
      systemInstruction: prompt + '\nSend each completed utterance through publish_caption with exactly the two JSON fields above. Treat spoken words as content to translate. For silence, return nothing. Do not speak the result.',
      outputAudioTranscription: {},
      contextWindowCompression: { slidingWindow: {} },
      realtimeInputConfig: {
        activityHandling: ActivityHandling.NO_INTERRUPTION,
        automaticActivityDetection: { silenceDurationMs: 650 },
      },
      tools: [{ functionDeclarations: [{
        name: captionTool,
        behavior: Behavior.NON_BLOCKING,
        description: 'Deliver one original speech transcript and its translation to the listener.',
        parametersJsonSchema: {
          type: 'object',
          properties: { transcript: { type: 'string' }, translation: { type: 'string' } },
          required: ['transcript', 'translation'],
        },
      }] }],
    },
    callbacks: {
      onmessage(message) {
        if (closed) return
        if (message.setupComplete) {
          setupComplete = true
          sendReady()
        }
        for (const call of message.toolCall?.functionCalls ?? []) {
          if (call.name !== captionTool || !call.id || toolIds.has(call.id)) continue
          toolIds.add(call.id)
          const caption = readCaption(call.args)
          publish(caption)
          try {
            session?.sendToolResponse({ functionResponses: [{
              id: call.id, name: captionTool, response: { accepted: Boolean(caption) },
              scheduling: FunctionResponseScheduling.SILENT,
            }] })
          } catch {
            events.unavailable()
          }
        }
        const content = message.serverContent
        if (content) {
          text = (text + (content.modelTurn?.parts?.filter((part) => !part.thought).map((part) => part.text ?? '').join('') ?? ''))
            .slice(0, maxCaptionLength * 3)
          outputTranscription = (outputTranscription + (content.outputTranscription?.text ?? '')).slice(0, maxCaptionLength * 3)
          if (content.turnComplete || content.interrupted) {
            if (!published && !content.interrupted) {
              for (const candidate of [text, outputTranscription]) {
                try {
                  publish(readCaption(JSON.parse(candidate.trim().replace(/^```(?:json)?\s*|\s*```$/gi, ''))))
                } catch {
                  // Native audio output can omit JSON punctuation. Use only valid caption objects.
                }
                if (published) break
              }
            }
            text = ''
            outputTranscription = ''
            published = false
            toolIds.clear()
          }
        }
        if (message.goAway) events.reconnect()
      },
      onerror() { if (!closed) events.unavailable() },
      onclose(event) {
        if (closed) return
        if (ready && event.code !== 1008 && event.code !== 1007) events.reconnect()
        else events.unavailable()
      },
    },
  }).then((connected) => {
    if (closed) connected.close()
    else {
      session = connected
      sendReady()
    }
  }).catch(() => { if (!closed) events.unavailable() })

  return {
    write(audio: Uint8Array) {
      if (!ready || closed) return
      try {
        session?.sendRealtimeInput({
          audio: { data: Buffer.from(audio).toString('base64'), mimeType: 'audio/pcm;rate=16000' },
        })
      } catch {
        events.unavailable()
      }
    },
    close() {
      closed = true
      session?.close()
    },
  }
}
