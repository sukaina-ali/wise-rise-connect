import { describe, expect, it, vi } from 'vitest'
import { change, checkComment, checkSummary, draftComments, readMarks, signed, writeSummary } from '@/lib/results/marks'

const ali = { id: 'a', name: 'Ali Raza', before: 80, now: 71 }, saad = { id: 's', name: 'Saad Qureshi', before: 82, now: 84 }
const good = 'Ali scored 71, down from 80. Ten minutes of reading at home each day will help.'

describe('the change since last term', () => {
  it('is worked out in code, and is empty when a mark is missing', () => {
    expect([change(80, 71), change(82, 84), change(70, 70), change(null, 71), change(80, null)]).toEqual([-9, 2, 0, null, null])
    expect([signed(2), signed(-9), signed(0)]).toEqual(['+2', '-9', '0'])
  })
})
describe('importing marks', () => {
  const students = [{ id: 'a', name: 'Ali Raza' }, { id: 's', name: 'Saad Qureshi' }]
  it('matches names whatever their capitals, and says what it skipped', () => {
    expect(readMarks('student_name,marks\nali raza,71\nSaad Qureshi,101\nZara Khan,50\n', students)).toEqual({
      marks: { a: '71' }, skipped: ['Line 3: Marks must be a whole number from 0 to 100.', 'Line 4: Zara Khan is not in this class.'],
    })
  })
  it('refuses a file without the right headings, and a child listed twice', () => {
    expect(() => readMarks('name,score\nAli Raza,71', students)).toThrow('student_name, marks')
    expect(readMarks('student_name,marks\nAli Raza,71\nAli Raza,75', students).skipped).toEqual(['Line 3: Ali Raza is in the file twice.'])
  })
})
describe('checking a comment', () => {
  it('accepts the child’s own marks and the right direction', () => {
    expect(checkComment(good, ali)).toEqual([])
    expect(checkComment('Ali dropped 9 marks. Careful reading will help.', ali)).toEqual([])
  })
  it('refuses a wrong number, a wrong direction, an unkind word, and one that is too long', () => {
    expect(checkComment('Ali scored 75.', ali).join()).toContain('75')
    expect(checkComment('Ali improved to 71. Well done.', ali).join()).toContain('went down')
    expect(checkComment('Saad fell to 84.', saad).join()).toContain('went up')
    expect(checkComment('Ali is lazy.', ali).join()).toContain('unkind')
    expect(checkComment('word '.repeat(60), ali)).not.toEqual([])
    expect(checkComment(' ', ali)).not.toEqual([])
  })
  it('never guesses he or she, because the app knows only a name', () => {
    for (const text of ['Ali scored 71. Daily reading will help him.', 'Ali scored 71. She reads well.', 'Ali kept his mark at 71.']) expect(checkComment(text, ali).join()).toContain('he or she')
    expect(checkSummary('Maths is strong. Her English dropped.', [{ subject: 'English', before: 80, now: 71 }, { subject: 'Maths', before: 85, now: 88 }]).join()).toContain('he or she')
  })
  it('makes no comparison when last term has no mark', () => {
    expect(checkComment('Ali improved to 71.', { ...ali, before: null })).not.toEqual([])
    expect(checkComment('Ali scored 71. Daily reading will help.', { ...ali, before: null })).toEqual([])
  })
})
describe('drafting comments for a class', () => {
  it('asks once, then once more for only the refused ones, and leaves out what still fails', async () => {
    const ask = vi.fn().mockResolvedValueOnce({ comments: [{ number: 1, comment: good }, { number: 2, comment: 'Saad fell to 84.' }] })
      .mockResolvedValueOnce({ comments: [{ number: 1, comment: 'Saad dropped to 84.' }] })
    expect(await draftComments('English', [ali, saad], ask)).toEqual({ a: good })
    expect(ask).toHaveBeenCalledTimes(2)
    expect(ask.mock.calls[1][0].input).not.toContain('Ali')
  })
  it('sends first names only', async () => {
    const ask = vi.fn().mockResolvedValue({ comments: [{ number: 1, comment: good }] })
    await draftComments('English', [ali], ask)
    expect(ask.mock.calls[0][0].input).toContain('Ali')
    expect(ask.mock.calls[0][0].input).not.toContain('Raza')
  })
})
describe('the summary for parents', () => {
  const marks = [{ subject: 'English', before: 80, now: 71 }, { subject: 'Maths', before: 85, now: 88 }, { subject: 'Urdu', before: null, now: 79 }]
  it('must agree with the marks of each subject it names', () => {
    expect(checkSummary('Strong in Maths. English dropped 9 marks since last term; a chat with the teacher may help.', marks)).toEqual([])
    expect(checkSummary('Maths dropped since last term.', marks).join()).toContain('Maths')
    expect(checkSummary('English improved since last term.', marks).join()).toContain('English')
    expect(checkSummary('Urdu improved since last term.', marks).join()).toContain('Urdu')
    expect(checkSummary('Science is excellent.', marks).join()).toContain('Science')
    expect(checkSummary('He scored 95 in Maths.', marks).join()).toContain('95')
  })
  it('is null when two tries fail, so nothing wrong is shown', async () => {
    const ask = vi.fn().mockResolvedValue({ summary: 'English improved.' })
    expect(await writeSummary('Ali Raza', marks, ask)).toBeNull()
    expect(ask).toHaveBeenCalledTimes(2)
    expect(ask.mock.calls[0][0].input).not.toContain('Raza')
  })
})
