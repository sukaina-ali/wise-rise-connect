export const COLUMNS = ['family_code', 'guardian_name', 'phone', 'language', 'student_name', 'class', 'section', 'month', 'amount_due', 'amount_paid', 'due_date'] as const
export type FeeRow = {
  line: number; family_code: string; guardian_name: string; phone: string; language: 'ur' | 'en'; student_name: string
  class: string; section: string; month: string; amount_due: number; amount_paid: number; due_date: string
}
export type SkippedRow = { line: number; reasons: string[] }
export const LATE_FEE = 500
export const MAX_ROWS = 2000

/** Pakistani mobile numbers in any common form become +92XXXXXXXXXX. */
export function normalisePhone(text: string) {
  const match = text.replace(/[\s()-]/g, '').match(/^(?:\+92|0092|92|0)?(3\d{9})$/)
  return match ? `+92${match[1]}` : null
}

/** Reads CSV cells, including quoted ones, and remembers the line each row starts on. */
function readCsv(text: string) {
  const rows: { line: number; cells: string[] }[] = []
  let cells: string[] = [], cell = '', quoted = false, line = 1, start = 1
  const endRow = () => {
    cells.push(cell.trim())
    if (cells.some(Boolean)) rows.push({ line: start, cells })
    cells = []; cell = ''
  }
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (c === '\n') line++
    if (quoted) {
      if (c !== '"') cell += c
      else if (text[i + 1] === '"') { cell += '"'; i++ } else quoted = false
    } else if (c === '"') quoted = true
    else if (c === ',') { cells.push(cell.trim()); cell = '' }
    else if (c === '\n') { endRow(); start = line }
    else if (c !== '\r') cell += c
  }
  endRow()
  return rows
}

function realDate(text: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false
  const date = new Date(`${text}T00:00:00Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(text)
}
const wholeNumber = (text: string) => (/^(\d+|\d{1,3}(,\d{3})+)$/.test(text) ? Number(text.replaceAll(',', '')) : null)

/** Checks every row. Good rows come back clean; the rest come back with their line number and reasons. */
export function readFeeList(text: string): { rows: FeeRow[]; skipped: SkippedRow[] } {
  const [header, ...lines] = readCsv(text.replace(/^\uFEFF/, ''))
  if (!header) throw new Error('This file is empty.')
  const names = header.cells.map((c) => c.toLowerCase())
  const missing = COLUMNS.filter((c) => !names.includes(c))
  if (missing.length) throw new Error(`This file is missing these columns: ${missing.join(', ')}.`)
  if (!lines.length) throw new Error('This file has no rows under the headings.')
  if (lines.length > MAX_ROWS) throw new Error(`This file has more than ${MAX_ROWS} rows. Please split it.`)

  const rows: FeeRow[] = [], skipped: SkippedRow[] = [], seen = new Map<string, number>()
  for (const { line, cells } of lines) {
    const get = (column: (typeof COLUMNS)[number]) => cells[names.indexOf(column)] ?? ''
    const reasons: string[] = []
    for (const column of ['family_code', 'guardian_name', 'student_name'] as const) if (!get(column)) reasons.push(`${column} is empty`)
    const phone = normalisePhone(get('phone'))
    if (!phone) reasons.push(`phone "${get('phone')}" is not a Pakistani mobile number`)
    const language = get('language').toLowerCase()
    if (language !== 'ur' && language !== 'en') reasons.push(`language "${get('language')}" must be ur or en`)
    if (!/^[3-8]$/.test(get('class'))) reasons.push(`class "${get('class')}" must be 3 to 8`)
    const section = get('section').toUpperCase()
    if (!/^[ABC]$/.test(section)) reasons.push(`section "${get('section')}" must be A, B or C`)
    const month = `${get('month').slice(0, 7)}-01`
    if (!/^\d{4}-\d{2}(-01)?$/.test(get('month')) || !realDate(month)) reasons.push(`month "${get('month')}" must look like 2026-12`)
    const due = wholeNumber(get('amount_due')), paid = wholeNumber(get('amount_paid'))
    if (!due || due > 1_000_000) reasons.push(`amount_due "${get('amount_due')}" is not a valid amount`)
    if (paid === null) reasons.push(`amount_paid "${get('amount_paid')}" is not a valid amount`)
    else if (due && paid > due + LATE_FEE) reasons.push(`amount_paid ${paid} is more than the fee and late fee`)
    if (!realDate(get('due_date'))) reasons.push(`due_date "${get('due_date')}" is not a real date like 2026-12-05`)

    const key = [get('family_code'), get('student_name').toLowerCase(), month].join('|')
    if (!reasons.length && seen.has(key)) reasons.push(`the same student and month is already on line ${seen.get(key)}`)
    if (reasons.length) {
      skipped.push({ line, reasons })
      continue
    }
    seen.set(key, line)
    rows.push({
      line, family_code: get('family_code'), guardian_name: get('guardian_name'), phone: phone!, language: language as 'ur' | 'en',
      student_name: get('student_name'), class: get('class'), section, month, amount_due: due!, amount_paid: paid!, due_date: get('due_date'),
    })
  }
  return { rows, skipped }
}
