import type { Ask } from '../calls/safety'

export const SUBJECTS = ['English', 'Maths', 'Science', 'Urdu'] as const
export const TERM = 'Mid-term 2026', LAST_TERM = 'Annual 2026'
export type ChildMark = { id: string; name: string; before: number | null; now: number | null }
export type SubjectMark = { subject: string; before: number | null; now: number }

export const change = (before: number | null, now: number | null) => (before === null || now === null ? null : now - before)
export const signed = (n: number) => (n > 0 ? `+${n}` : String(n))
export const goodMark = (text: string) => /^\d{1,3}$/.test(text.trim()) && Number(text) <= 100
const firstName = (name: string) => name.split(' ')[0]
const plain = (text: unknown) => (typeof text === 'string' ? text.replace(/\s+/g, ' ').trim() : '')

/** Reads a small CSV with the headings student_name and marks. Nothing is saved here: the teacher sees the marks first. */
export function readMarks(text: string, students: { id: string; name: string }[]) {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).map((l) => l.split(',').map((c) => c.trim().replace(/^"(.*)"$/, '$1')))
  const head = lines[0].map((h) => h.toLowerCase()), nameAt = head.indexOf('student_name'), markAt = head.indexOf('marks')
  if (nameAt < 0 || markAt < 0) throw new Error('This file needs these headings in its first line: student_name, marks.')
  const same = (a: string, b: string) => a.replace(/\s+/g, ' ').toLowerCase() === b.toLowerCase()
  const marks: Record<string, string> = {}, skipped: string[] = []
  lines.slice(1).forEach((cells, i) => {
    if (!cells.some(Boolean)) return
    const name = cells[nameAt] ?? '', mark = cells[markAt] ?? '', found = students.filter((s) => same(name, s.name)), line = `Line ${i + 2}`
    if (!found.length) skipped.push(`${line}: ${name || 'No name'} is not in this class.`)
    else if (found.length > 1) skipped.push(`${line}: Two children are called ${name}. Type their marks yourself.`)
    else if (found[0].id in marks) skipped.push(`${line}: ${name} is in the file twice.`)
    else if (!goodMark(mark)) skipped.push(`${line}: Marks must be a whole number from 0 to 100.`)
    else marks[found[0].id] = mark
  })
  return { marks, skipped }
}

const UP = /\b((?<!be )improved|rose|risen|increased|gained|climbed|went up|up from|better than last)\b/i
const DOWN = /\b(dropped|fell|fallen|declined|decreased|slipped|went down|down from|lower than last)\b/i
const UNKIND = /\b(lazy|stupid|dull|careless|useless|hopeless|terrible|bad student|failure|worst|disappoint\w*)\b/i
const HE_SHE = /\b(he|she|him|her|hers|his|himself|herself|son|daughter|boy|girl)\b/i
const MAX_WORDS = 45
const numbers = (text: string) => (text.match(/\d+/g) ?? []).map(Number)

function basics(text: string, marks: { before: number | null; now: number | null }[]) {
  const words = text.split(/\s+/).filter(Boolean).length, reasons: string[] = []
  if (!words) return ['It is empty.']
  if (words > MAX_WORDS) reasons.push(`It has ${words} words. The most allowed is ${MAX_WORDS}.`)
  if (UNKIND.test(text)) reasons.push('It uses an unkind word.')
  if (HE_SHE.test(text)) reasons.push('It guesses he or she. Use the child’s name or “your child”.')
  const known = new Set(marks.flatMap(({ before, now }) => [before, now, Math.abs(change(before, now) ?? now ?? 0)]))
  const invented = numbers(text).filter((n) => !known.has(n))
  if (invented.length) reasons.push(`It says ${invented.join(', ')}, which is not one of this child’s marks.`)
  return reasons
}
function direction(text: string, { before, now }: { before: number | null; now: number | null }, what: string) {
  const d = change(before, now), up = UP.test(text), down = DOWN.test(text)
  if (d === null) return up || down ? [`${what} has no mark from last term, so it can’t be compared.`] : []
  return [...(up && d <= 0 ? [`It says ${what} went up, but it ${d < 0 ? 'went down' : 'stayed the same'}.`] : []), ...(down && d >= 0 ? [`It says ${what} went down, but it ${d > 0 ? 'went up' : 'stayed the same'}.`] : [])]
}

/** Why a comment can't be used, or an empty list. */
export const checkComment = (text: string, mark: ChildMark) => (text.trim() ? [...basics(text, [mark]), ...direction(text, mark, 'the mark')] : ['It is empty.'])

export function checkSummary(text: string, marks: SubjectMark[]) {
  const reasons = basics(text, marks)
  for (const part of text.split(/[.;!?,]|\bbut\b|\bwhile\b|\balthough\b/i)) for (const subject of SUBJECTS) {
    if (!new RegExp(`\\b${subject}\\b`, 'i').test(part)) continue
    const mark = marks.find((m) => m.subject === subject)
    reasons.push(...(mark ? direction(part, mark, subject) : [`${subject} has no mark this term.`]))
  }
  return reasons
}

const RULES = `Write in kind, plain, correct British English for a parent. Be honest about a low mark, without blame.
Use a number only if it is in the marks given. Write any other number as a word, such as ten minutes.
Say that a mark improved or dropped only when the change given says so. If there is no mark from last term, make no comparison.
You do not know whether the child is a boy or a girl. Never write he, she, him, her, his, son or daughter: use the child's name, or your child.
Give one small, practical thing to do at home. You know only the marks, so say nothing about effort, behaviour, or how the child worked. Never mention another child, a rank, a prize, a health problem or a reason you do not know.`
const COMMENTS = `You draft report card comments for a class teacher. The teacher will edit them.
${RULES}
Write one comment of 12 to 30 words for each numbered child, starting with the child's name. Use only what fits the subject.
Return every comment with the child's number.`
const COMMENTS_SCHEMA = {
  type: 'object', required: ['comments'],
  properties: { comments: { type: 'array', items: { type: 'object', required: ['number', 'comment'], properties: { number: { type: 'integer' }, comment: { type: 'string' } } } } },
}
const markLine = (before: number | null, now: number | null) => {
  const d = change(before, now)
  return `${now}${d === null ? ', no mark last term' : `, last term ${before}, change ${signed(d)}`}`
}

/** One comment for each child who has a mark. A child whose comment fails the checks twice is left out, for the teacher to write. */
export async function draftComments(subject: string, children: ChildMark[], ask: Ask): Promise<Record<string, string>> {
  const done: Record<string, string> = {}
  let left = children.filter((c) => c.now !== null).map((child) => ({ child, why: '' }))
  for (let attempt = 1; attempt <= 2 && left.length; attempt++) {
    const list = left.map(({ child, why }, i) => `${i + 1}. ${firstName(child.name)}: ${markLine(child.before, child.now)}${why && ` (an earlier version was refused: ${why})`}`)
    const reply = await ask({ system: COMMENTS, input: `Subject: ${subject}, marks out of 100\n${list.join('\n')}`, schema: COMMENTS_SCHEMA }) as { comments?: { number?: unknown; comment?: unknown }[] } | null
    const said = new Map((Array.isArray(reply?.comments) ? reply.comments : []).map((c) => [Number(c.number), plain(c.comment)]))
    left = left.flatMap(({ child }, i) => {
      const text = said.get(i + 1) ?? '', why = checkComment(text, child).join(' ')
      if (why) return [{ child, why }]
      done[child.id] = text
      return []
    })
  }
  return done
}

const SUMMARY = `You write a short summary of one child's school marks for the parent.
${RULES}
Write 1 or 2 sentences, at most 30 words: what is strong, and what needs attention. Name the subjects exactly as given.`
const SUMMARY_SCHEMA = { type: 'object', required: ['summary'], properties: { summary: { type: 'string' } } }

/** Built only from this child's marks. Null when it failed the checks twice, so nothing wrong is ever shown. */
export async function writeSummary(name: string, marks: SubjectMark[], ask: Ask): Promise<string | null> {
  let problems: string[] = []
  for (let attempt = 1; attempt <= 2; attempt++) {
    const input = [`Child: ${firstName(name)}`, ...marks.map((m) => `${m.subject}: ${markLine(m.before, m.now)}`), ...(problems.length ? [`An earlier version was refused: ${problems.join(' ')}`] : [])].join('\n')
    const reply = await ask({ system: SUMMARY, input, schema: SUMMARY_SCHEMA }) as { summary?: unknown } | null
    const text = plain(reply?.summary)
    problems = checkSummary(text, marks)
    if (!problems.length) return text
  }
  return null
}
