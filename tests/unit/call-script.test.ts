import { describe, expect, it, vi } from 'vitest'
import { askGemini, GeminiError } from '../../src/lib/ai/gemini'
import { reviewScript } from '../../src/lib/calls/safety'
import { REASONS, scriptRequest, scriptText } from '../../src/lib/calls/script'

const facts = { language: 'ur' as const, guardian: 'Mr. Imran Raza', student: 'Ali Raza', class: '5', section: 'B', today: '2026-12-17' }
const good = 'Assalam-o-alaikum Mr. Imran Raza. This is an automated message from Wise and Rise School. Ali’s school fees are overdue. Please check the app. Press 1 if you will pay this week, press 2 for a call back, or press 9 to stop automated calls.'

describe('what Gemini is told', () => {
  it('covers all six reasons and never contains an amount, marks or a phone number', () => {
    expect(Object.keys(REASONS).sort()).toEqual(['absent', 'fee', 'meet', 'ptm', 'result', 'sports'])
    for (const reason of Object.keys(REASONS) as (keyof typeof REASONS)[]) {
      const { input } = scriptRequest(reason, facts)
      expect(input).toContain('Ali')
      expect(input).toContain('Press 9')
      expect(input).not.toMatch(/PKR|\+92|\d,\d{3}|position/i)
    }
  })
  it('gives real dates for events', () => expect(scriptRequest('result', facts).input).toContain('Saturday 16 January 2027'))
  it('joins the parts in order', () => {
    expect(scriptText({ language: 'en', greeting: ' Hello. ', body: 'Body.', options: 'Press 1.' })).toBe('Hello. Body. Press 1.')
  })
})

describe('the two checks', () => {
  it('passes when both pass', async () => {
    expect(await reviewScript(good, 'en', async () => ({ pass: true, reasons: [] }))).toEqual({ ok: true, reasons: [] })
  })
  it('blocks when the tone check fails, with its reasons', async () => {
    expect(await reviewScript(good, 'en', async () => ({ pass: false, reasons: ['It threatens the parent.'] }))).toEqual({ ok: false, reasons: ['It threatens the parent.'] })
  })
  it('blocks when the tone check breaks or answers nonsense', async () => {
    for (const ask of [async () => { throw new Error('down') }, async () => ({}), async () => null, async () => ({ pass: 'yes' })]) {
      const result = await reviewScript(good, 'en', ask)
      expect(result.ok).toBe(false)
      expect(result.reasons.join()).toMatch(/could not be checked/i)
    }
  })
  it('blocks a failed answer that gives no reason', async () => {
    const result = await reviewScript(good, 'en', async () => ({ pass: false, reasons: [] }))
    expect(result.ok).toBe(false)
    expect(result.reasons).toHaveLength(1)
  })
  it('does not spend a Gemini request on a script that already breaks a rule', async () => {
    const ask = vi.fn(async () => ({ pass: true, reasons: [] }))
    expect((await reviewScript(good.replace('are overdue', 'of PKR 9,000 are overdue'), 'en', ask)).ok).toBe(false)
    expect(ask).not.toHaveBeenCalled()
  })
})

describe('talking to Gemini', () => {
  const answer = (value: unknown) => new Response(JSON.stringify({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(value) }] } }] }))
  const request = { model: 'm', system: 's', input: 'i', schema: {} }
  it('returns the JSON answer, and sends the key in a header only', async () => {
    const send = vi.fn(async (_url: string, _init: RequestInit) => answer({ a: 1 }))
    expect(await askGemini(request, { key: 'secret-key', send })).toEqual({ a: 1 })
    expect(send.mock.calls[0][0]).not.toContain('secret-key')
    expect(send).toHaveBeenCalledTimes(1)
  })
  it('tries once more after a failure, then gives up with a plain message', async () => {
    const once = vi.fn().mockResolvedValueOnce(new Response('busy', { status: 503 })).mockResolvedValueOnce(answer({ a: 2 }))
    expect(await askGemini(request, { key: 'k', send: once })).toEqual({ a: 2 })
    const never = vi.fn(async () => new Response('busy secret-key', { status: 503 }))
    await expect(askGemini(request, { key: 'secret-key', send: never })).rejects.toThrow(GeminiError)
    expect(never).toHaveBeenCalledTimes(2)
    await askGemini(request, { key: 'secret-key', send: never }).catch((e) => expect(String(e)).not.toContain('secret-key'))
  })
  it('does not retry a request Gemini calls wrong', async () => {
    const send = vi.fn(async () => new Response('bad', { status: 400 }))
    await expect(askGemini(request, { key: 'k', send })).rejects.toThrow(GeminiError)
    expect(send).toHaveBeenCalledTimes(1)
  })
  it('stops waiting when Gemini is too slow', async () => {
    const send = vi.fn((_url: string, init: RequestInit) => new Promise<Response>((_, reject) => init.signal!.addEventListener('abort', () => reject(new Error('aborted')))))
    await expect(askGemini(request, { key: 'k', send, timeout: 20 })).rejects.toThrow(/too long/i)
    expect(send).toHaveBeenCalledTimes(2)
  })
  it('treats an empty, cut-off or broken answer as a failure', async () => {
    for (const body of [{}, { candidates: [{ finishReason: 'MAX_TOKENS', content: { parts: [{ text: '{"a":1}' }] } }] }, { candidates: [{ finishReason: 'STOP', content: { parts: [{ text: 'not json' }] } }] }])
      await expect(askGemini(request, { key: 'k', send: async () => new Response(JSON.stringify(body)) })).rejects.toThrow(GeminiError)
  })
})
