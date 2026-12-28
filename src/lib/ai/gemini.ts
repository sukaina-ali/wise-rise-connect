export class GeminiError extends Error {}

export type GeminiRequest = { model: string; system: string; input: string; schema: object }
type Send = (url: string, init: RequestInit) => Promise<Response>
type Options = { key?: string; send?: Send; timeout?: number }

const BUSY = 'Gemini did not answer properly. Please try again.'
const SLOW = 'Gemini took too long to answer. Please try again.'

/** Sends one request, waits at most 20 seconds, and tries once more if it fails. Errors never contain the key or the text. */
export async function geminiFetch<T>(model: string, action: string, body: object, read: (answer: any) => T, { key = process.env.GEMINI_API_KEY, send = fetch, timeout = 20_000 }: Options = {}): Promise<T> {
  let message = BUSY
  for (let attempt = 1; attempt <= 2; attempt++) {
    const stop = new AbortController()
    const timer = setTimeout(() => stop.abort(), timeout)
    try {
      const response = await send(`https://generativelanguage.googleapis.com/v1beta/models/${model}:${action}`, {
        method: 'POST', signal: stop.signal, headers: { 'content-type': 'application/json', 'x-goog-api-key': key ?? '' }, body: JSON.stringify(body),
      })
      if (response.ok) return read(await response.json())
      console.error(`[gemini] ${model} answered ${response.status}, attempt ${attempt}`)
      message = BUSY
      if (response.status < 500 && response.status !== 429 && response.status !== 408) break
    } catch (error) {
      message = stop.signal.aborted ? SLOW : BUSY
      console.error(`[gemini] ${model} failed, attempt ${attempt}: ${stop.signal.aborted ? 'too slow' : error instanceof SyntaxError ? 'broken answer' : (error as Error).name}`)
    } finally {
      clearTimeout(timer)
    }
  }
  throw new GeminiError(message)
}

/** Asks for an answer in a fixed JSON shape. */
export function askGemini({ model, system, input, schema }: GeminiRequest, options?: Options): Promise<unknown> {
  return geminiFetch(model, 'generateContent', {
    systemInstruction: { parts: [{ text: system }] },
    contents: [{ role: 'user', parts: [{ text: input }] }],
    generationConfig: { responseMimeType: 'application/json', responseJsonSchema: schema, thinkingConfig: { thinkingLevel: 'low' } },
  }, (answer) => {
    const candidate = answer.candidates?.[0]
    const text = candidate?.content?.parts?.filter((p: any) => !p.thought).map((p: any) => p.text ?? '').join('')
    if (candidate?.finishReason !== 'STOP' || !text) throw new SyntaxError('incomplete')
    return JSON.parse(text)
  }, options)
}
