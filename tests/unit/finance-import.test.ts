import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { normalisePhone, readFeeList } from '@/lib/finance/import'

const header = 'family_code,guardian_name,phone,language,student_name,class,section,month,amount_due,amount_paid,due_date'
const row = 'WR-F-1042,Mr. Imran Raza,0399 0000001,ur,Ali Raza,5,B,2026-12,8500,0,2026-12-05'
const change = (from: string, to: string) => readFeeList(`${header}\n${row.replace(from, to)}`)

describe('phone numbers', () => {
  it.each(['0399 0000001', '0399-0000001', '+92 399 0000001', '0092 399 0000001', '923990000001', '3990000001'])('reads %s', (text) => {
    expect(normalisePhone(text)).toBe('+923990000001')
  })
  it.each(['', '12345', '021 34567890', '+44 7700 900123', '0399 000000', '0399 00000012'])('refuses "%s"', (text) => {
    expect(normalisePhone(text)).toBeNull()
  })
})

describe('a fee list', () => {
  it('reads a good row', () => {
    expect(readFeeList(`\uFEFF${header}\r\n${row}\r\n\r\n`)).toEqual({ skipped: [], rows: [{
      line: 2, family_code: 'WR-F-1042', guardian_name: 'Mr. Imran Raza', phone: '+923990000001', language: 'ur', student_name: 'Ali Raza',
      class: '5', section: 'B', month: '2026-12-01', amount_due: 8500, amount_paid: 0, due_date: '2026-12-05' }] })
  })
  it('reads quoted cells, commas in amounts, and columns in another order', () => {
    const names = header.split(',').reverse(), cells = row.replace('8500', '"8,500"').match(/("[^"]*"|[^,]+)/g)!.reverse()
    expect(readFeeList(`${names.join(',')}\n${cells.join(',')}`).rows[0]).toMatchObject({ student_name: 'Ali Raza', amount_due: 8500 })
  })
  it.each([
    ['0399 0000001', '12345', 'phone'], [',ur,', ',fr,', 'language'], ['2026-12-05', '2026-13-05', 'due_date'], ['2026-12-05', '2026-02-30', 'due_date'],
    [',2026-12,', ',December,', 'month'], ['8500', 'eight', 'amount_due'], ['8500', '0', 'amount_due'], [',0,2026', ',-5,2026', 'amount_paid'],
    [',0,2026', ',99999,2026', 'amount_paid'], [',5,B', ',9,B', 'class'], [',5,B', ',5,Z', 'section'], ['Ali Raza', '', 'student_name'], ['WR-F-1042', '', 'family_code'],
  ])('skips a row where %s becomes "%s" and names the column', (from, to, column) => {
    const { rows, skipped } = change(from, to)
    expect(rows).toEqual([])
    expect(skipped).toHaveLength(1)
    expect(skipped[0].line).toBe(2)
    expect(skipped[0].reasons.join(' ')).toContain(column)
  })
  it('skips the same student and month the second time', () => {
    const { rows, skipped } = readFeeList(`${header}\n${row}\n${row}`)
    expect(rows).toHaveLength(1)
    expect(skipped[0]).toMatchObject({ line: 3, reasons: [expect.stringContaining('line 2')] })
  })
  it('explains a missing column or an empty file', () => {
    expect(() => readFeeList(row)).toThrow('family_code')
    expect(() => readFeeList(header.replace('phone,', ''))).toThrow('phone')
    expect(() => readFeeList('')).toThrow('empty')
    expect(() => readFeeList(header)).toThrow('no rows')
  })
  it('reads the two sample files as the spec describes', () => {
    const good = readFeeList(readFileSync('sample-data/students.csv', 'utf8'))
    expect([good.rows.length, good.skipped.length]).toEqual([40, 0])
    expect(good.rows.every((r) => r.phone.startsWith('+92399'))).toBe(true)
    expect(good.rows.find((r) => r.student_name === 'Ali Raza')).toMatchObject({ class: '5', section: 'B', family_code: 'WR-F-1042', amount_paid: 0 })
    const bad = readFeeList(readFileSync('sample-data/students-with-errors.csv', 'utf8'))
    expect([bad.rows.length, bad.skipped.length]).toEqual([6, 4])
  })
})
