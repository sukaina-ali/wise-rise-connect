import { describe, expect, it } from 'vitest'
import { callingRules, checkScript, countWords } from '../../src/lib/calls/rules'
import { schoolEvents } from '../../src/lib/calls/events'

const EN = 'Assalam-o-alaikum Mr. Imran Raza. This is an automated message from Wise and Rise School. Ali’s school fees are overdue. Please check the Wise and Rise app. Press 1 if you will pay this week, press 2 for a call back, or press 9 to stop automated calls.'
const UR = 'السلام علیکم، محترم عمران رضا صاحب۔ یہ وائز اینڈ رائز اسکول کا خودکار پیغام ہے۔ علی کی اسکول فیس واجب الادا ہے۔ اس ہفتے ادائیگی کے لیے 1، کال بیک کے لیے 2، اور خودکار کالز بند کرنے کے لیے 9 دبائیے۔'
const has = (reasons: string[], text: RegExp) => expect(reasons.join(' | ')).toMatch(text)

describe('script rules', () => {
  it('passes a good script in either language', () => {
    expect(checkScript(EN, 'en')).toEqual([])
    expect(checkScript(UR, 'ur')).toEqual([])
  })
  it('counts words, not punctuation', () => {
    expect(countWords('One, two – three. ۔')).toBe(3)
    expect(countWords('')).toBe(0)
  })
  it('allows 60 words and refuses 61', () => {
    const pad = (n: number) => `${EN} ${Array(n - countWords(EN)).fill('please').join(' ')}`
    expect(checkScript(pad(60), 'en')).toEqual([])
    has(checkScript(pad(61), 'en'), /61 words.*60/)
  })
  it('must open by saying it is an automated message from the school', () => {
    has(checkScript(EN.replace('an automated message', 'a message'), 'en'), /automated message/i)
    has(checkScript(EN.replace('from Wise and Rise School', 'from the school'), 'en'), /automated message/i)
    has(checkScript(UR.replace('خودکار پیغام', 'پیغام'), 'ur'), /automated message/i)
  })
  it('must offer 1, 2 and 9', () => {
    has(checkScript(EN.replace('press 2 for a call back, ', ''), 'en'), /press 2/i)
    has(checkScript(UR.replace('9 دبائیے', 'بٹن دبائیے'), 'ur'), /press 9/i)
    expect(checkScript(UR.replace('1،', '۱،').replace('2،', '۲،').replace('9 د', '۹ د'), 'ur')).toEqual([])
  })
  it('blocks any fee amount, however it is written', () => {
    for (const amount of ['PKR 9,000', 'Rs. 9000', '9,000', '9000 rupees', 'nine thousand', '500/-', 'five hundred', '9k'])
      has(checkScript(EN.replace('are overdue', `of ${amount} are overdue`), 'en'), /amount/i)
    for (const amount of ['9,000 روپے', '۹۰۰۰', 'نو ہزار', '٩٬٠٠٠', 'پانچ سو'])
      has(checkScript(UR.replace('فیس واجب', `فیس ${amount} واجب`), 'ur'), /amount/i)
  })
  it('does not mistake a class, date, year or time for an amount', () => {
    expect(checkScript(EN.replace('Ali’s school fees are overdue.', 'Ali, Class 5-B, is invited on Saturday 16 January 2027 at 10 am, or 10:30.'), 'en')).toEqual([])
    expect(checkScript(UR.replace('علی کی اسکول فیس واجب الادا ہے۔', 'علی، جماعت 5-B، ہفتہ 16 جنوری 2027 صبح 10 بجے۔'), 'ur')).toEqual([])
  })
  it('blocks an empty script', () => expect(checkScript('  ', 'ur').length).toBeGreaterThan(0))
})

describe('calling rules, with a fake clock', () => {
  const at = (time: string) => new Date(`2026-12-17T${time}+05:00`)
  const ok = { now: at('11:00:00'), optedOut: false, rangAt: [] as string[], hoursOverride: false }
  const daysAgo = (n: number) => new Date(ok.now.getTime() - n * 86_400_000).toISOString()

  it('allows an ordinary call', () => expect(callingRules(ok)).toEqual([]))
  it('allows 09:00 up to 21:00 in Karachi only', () => {
    expect(callingRules({ ...ok, now: at('08:59:59') })).toHaveLength(1)
    expect(callingRules({ ...ok, now: at('09:00:00') })).toEqual([])
    expect(callingRules({ ...ok, now: at('20:59:59') })).toEqual([])
    has(callingRules({ ...ok, now: at('21:00:00') }), /9 am.*9 pm/)
  })
  it('never calls a guardian who opted out', () => has(callingRules({ ...ok, optedOut: true }), /opted out/i))
  it('allows at most 2 calls in 7 days', () => {
    expect(callingRules({ ...ok, rangAt: [daysAgo(1)] })).toEqual([])
    has(callingRules({ ...ok, rangAt: [daysAgo(1), daysAgo(6)] }), /2 calls.*7 days/)
    expect(callingRules({ ...ok, rangAt: [daysAgo(1), daysAgo(7.01)] })).toEqual([])
  })
  it('the override lifts the hours rule and nothing else', () => {
    const late = { ...ok, now: at('23:30:00'), hoursOverride: true }
    expect(callingRules(late)).toEqual([])
    expect(callingRules({ ...late, optedOut: true, rangAt: [daysAgo(1), daysAgo(2)] })).toHaveLength(2)
  })
})

describe('school events', () => {
  it('match the design in December and stay in the future', () => {
    expect(schoolEvents('2026-12-17')).toEqual({ result: '2027-01-16', ptm: '2027-01-23', sports: '2027-01-29' })
    for (const today of ['2026-01-31', '2027-02-28', '2028-02-29', '2026-11-30'])
      for (const day of Object.values(schoolEvents(today))) expect(day > today).toBe(true)
  })
})
