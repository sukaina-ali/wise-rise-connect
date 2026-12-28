import { describe, expect, it, vi } from 'vitest'
import { answerQuestion, forParent, UNCHECKED } from '@/lib/assistant/answer'
import { checkScript } from '@/lib/calls/rules'
import { numbersIn } from '@/lib/numbers'

// Gaps found by the independent review on 29 December 2026.
const EN = (body: string) => `Assalam-o-alaikum. This is an automated message from Wise and Rise School. ${body} Press 1 if you will pay, press 2 for a call back, or press 9 to stop automated calls.`
const UR = (body: string) => `السلام علیکم۔ یہ وائز اینڈ رائز اسکول کا خودکار پیغام ہے۔ ${body} ادائیگی کے لیے 1، کال بیک کے لیے 2، اور خودکار کالز بند کرنے کے لیے 9 دبائیے۔`

describe('amounts that look like a year', () => {
  it.each(['Please pay 2000.', 'Please pay Rs2000.', 'Please pay PKR2050.', 'Please pay Rs.2000.', 'Your fee is 2026.', 'Pay in January, 2050 is due.'])('blocks "%s"', (body) => expect(checkScript(EN(body), 'en').join()).toContain('amount'))
  it('blocks them in Urdu', () => { for (const body of ['فیس ۲۰۰۰ ہے۔', 'فیس 2050 ہے۔']) expect(checkScript(UR(body), 'ur').join()).toContain('amount') })
  it('still allows a real date', () => {
    expect(checkScript(EN('Please come on Saturday 16 January 2027 at 10 am.'), 'en')).toEqual([])
    for (const body of ['ہفتہ 16 جنوری 2027 کو آئیے۔', 'ہفتہ ۱۶ جنوری ۲۰۲۷ کو آئیے۔', 'جمعہ 29 جنوری، 2027 کو آئیے۔']) expect(checkScript(UR(body), 'ur')).toEqual([])
  })
})

describe('numbers in any digits', () => {
  it('reads Urdu, Arabic and English digits, with or without commas', () => expect(numbersIn('۹۹۹، ٥٠٠, 8,500 and ۸٬۵۰۰')).toEqual([999, 500, 8500, 8500]))
  const answer = (text: string) => answerQuestion('لیٹ فیس کتنی ہے؟', {
    ask: vi.fn().mockResolvedValueOnce({ sensitive: 'no' }).mockResolvedValueOnce({ found: true, answer: text, sources: [1] }), search: async () => [{ title: 'Fee policy', chunk: 'A flat late fee of PKR 500.' }],
  })
  it('never shows a made-up amount written in Urdu digits', async () => {
    expect((await answer('لیٹ فیس ۹۹۹ روپے ہے۔')).outcome).toBe('not_found')
    expect((await answer('لیٹ فیس ۵۰۰ روپے ہے۔')).outcome).toBe('answered')
  })
})

describe('when the assistant fails', () => {
  it('gives the question to the office as sensitive, because nobody checked it', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(await forParent(() => Promise.reject(new Error('limit')))).toEqual({ outcome: 'sensitive', answer: UNCHECKED, sources: [] })
    expect(UNCHECKED).toMatch(/office/)
    expect(UNCHECKED).toMatch(/emergency/)
    log.mockRestore()
  })
  it('changes nothing when the assistant answers', async () => {
    const good = { outcome: 'answered' as const, answer: 'PKR 500.', sources: ['Fee policy'] }
    expect(await forParent(async () => good)).toBe(good)
  })
})
