export class GeminiError extends Error {}

export type GeminiRequest = { model: string; system: string; input: string; schema: object }
type Send = (url: string, init: RequestInit) => Promise<Response>
type Options = { key?: string; send?: Send; timeout?: number; secondAfter?: number }

const BUSY = 'Gemini did not answer properly. Please try again.'
const SLOW = 'Gemini took too long to answer. Please try again.'

/**
 * Sends a request, and one more if the first fails or has no answer after `secondAfter`. The first good answer wins and the other is stopped.
 * Each waits at most `timeout`. Errors never contain the key or the text.
 */
export function geminiFetch<T>(model: string, action: string, body: object, read: (answer: any) => T,
  { key = process.env.GEMINI_API_KEY, send = fetch, timeout = 20_000, secondAfter = timeout }: Options = {}): Promise<T> {
  return new Promise((resolve, reject) => {
    const stops: AbortController[] = []
    let failed = 0, done = false
    const finish = (settle: () => void) => {
      if (done) return
      done = true
      clearTimeout(second)
      settle()
      stops.forEach((stop) => stop.abort())
    }
    const fail = (message: string, final = false) => {
      if (final || ++failed === 2) finish(() => reject(new GeminiError(message)))
      else void attempt()
    }
    async function attempt() {
      if (done || stops.length === 2) return
      const stop = new AbortController(), number = stops.push(stop), timer = setTimeout(() => stop.abort(), timeout)
      try {
        const response = await send(`https://generativelanguage.googleapis.com/v1beta/models/${model}:${action}`, {
          method: 'POST', signal: stop.signal, headers: { 'content-type': 'application/json', 'x-goog-api-key': key ?? '' }, body: JSON.stringify(body),
        })
        if (response.ok) {
          const value = read(await response.json())
          return finish(() => resolve(value))
        }
        if (done) return
        console.error(`[gemini] ${model} answered ${response.status}, attempt ${number}`)
        fail(BUSY, response.status < 500 && response.status !== 429 && response.status !== 408)
      } catch (error) {
        if (done) return
        const slow = stop.signal.aborted
        console.error(`[gemini] ${model} failed, attempt ${number}: ${slow ? 'too slow' : error instanceof SyntaxError ? 'broken answer' : (error as Error).name}`)
        fail(slow ? SLOW : BUSY)
      } finally {
        clearTimeout(timer)
      }
    }
    const second = setTimeout(attempt, secondAfter)
    void attempt()
  })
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
  }, { secondAfter: 7_000, ...options }) // Most answers take 2 to 8 seconds, and some get stuck.
}
