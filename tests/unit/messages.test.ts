import { describe, expect, it } from 'vitest'
import { feeMessage, whatsappLink } from '@/lib/finance/messages'

const facts = { guardian: 'Mr. Imran Raza', student: 'Ali Raza', class: '5', section: 'B', balance: 9000, months: ['2026-12-01'] }

describe('fee messages', () => {
  it('states the amount and month from the records, in English or Urdu', () => {
    const english = feeMessage('reminder', 'en', facts)
    expect(english).toContain('Ali Raza, Class 5-B')
    expect(english).toContain('December 2026')
    expect(english).toContain('PKR 9,000')
    const urdu = feeMessage('reminder', 'ur', facts)
    expect(urdu).toMatch(/[\u0600-\u06FF]/)
    expect(urdu).toContain('9,000')
  })
  it('asks for a receipt without saying the fee is settled', () => {
    expect(feeMessage('receipt', 'en', facts)).toMatch(/do not show a verified payment/)
  })
  it('never offers instalments or a concession', () => {
    for (const kind of ['reminder', 'receipt'] as const) expect(feeMessage(kind, 'en', facts)).not.toMatch(/instal|concession|discount/i)
  })
  it('builds a WhatsApp link with digits only and safe text', () => {
    expect(whatsappLink('+923990000001', 'Fees & more?\nThanks')).toBe('https://wa.me/923990000001?text=Fees%20%26%20more%3F%0AThanks')
  })
})
