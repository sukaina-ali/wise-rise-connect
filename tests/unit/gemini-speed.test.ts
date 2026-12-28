import { describe, expect, it, vi } from 'vitest'
import { askGemini } from '@/lib/ai/gemini'

const request = { model: 'm', system: 's', input: 'i', schema: {} }
const answer = (value: unknown) => new Response(JSON.stringify({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(value) }] } }] }))
const after = (ms: number, value: unknown) => (_url: string, init: RequestInit) => new Promise<Response>((resolve, reject) => {
  const timer = setTimeout(() => resolve(answer(value)), ms)
  init.signal!.addEventListener('abort', () => { clearTimeout(timer); reject(new Error('aborted')) })
})

describe('a slow Gemini', () => {
  it('starts a second try beside the first, uses the faster one, and stops the other', async () => {
    const send = vi.fn().mockImplementationOnce(after(5000, 'slow')).mockImplementationOnce(after(5, 'fast'))
    expect(await askGemini(request, { key: 'k', send, secondAfter: 20 })).toBe('fast')
    expect(send).toHaveBeenCalledTimes(2)
    expect(send.mock.calls[0][1].signal.aborted).toBe(true)
  })
  it('still uses the first answer when that one comes first', async () => {
    const send = vi.fn().mockImplementationOnce(after(60, 'first')).mockImplementationOnce(after(5000, 'second'))
    expect(await askGemini(request, { key: 'k', send, secondAfter: 20 })).toBe('first')
  })
  it('sends only one request when the answer is quick, and never more than two', async () => {
    const quick = vi.fn(after(1, 'ok'))
    await askGemini(request, { key: 'k', send: quick, secondAfter: 40 })
    await new Promise((resolve) => setTimeout(resolve, 60))
    expect(quick).toHaveBeenCalledTimes(1)
    const broken = vi.fn(async () => new Response('busy', { status: 503 }))
    await expect(askGemini(request, { key: 'k', send: broken, secondAfter: 1 })).rejects.toThrow()
    expect(broken).toHaveBeenCalledTimes(2)
  })
})
