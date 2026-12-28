import { describe, expect, it } from 'vitest'
import { buildDemoData } from '@/lib/demo/seed'
import { coverOptions, lessonsNeedingCover } from '@/lib/teaching/cover'
import { weekdayOf } from '@/lib/teaching/day'

const today = '2026-12-29', data = buildDemoData({ today, ids: { admin: 'a', parent: 'p', teacher: 't' } })
const id = (name: string) => data.teachers.find((t) => t.name.includes(name))!.id
const day = { teachers: data.teachers, slots: data.timetable_slots.filter((s) => s.weekday === weekdayOf(today)), absences: data.teacher_absences, covers: [] as { teacher_id: string; period: number; class: string; section: string }[] }
const list = (teacher: string, period: number, change: Partial<typeof day> = {}) => coverOptions({ ...day, ...change }, id(teacher), period)

describe('who can cover', () => {
  it('gives the design’s answer for Mrs. Hina Aslam in period 3', () => {
    const { lesson, options } = list('Hina', 3)
    expect(lesson).toEqual({ class: '5', section: 'B', subject: 'English' })
    expect(options.map((o) => [o.name, o.result, o.why])).toEqual([
      ['Mr. Faraz Ahmed', 'Recommended', 'Free in period 3 and teaches English'],
      ['Mr. Kamran Ali', 'Possible', 'Free in period 3, but teaches Maths, not English'],
      ['Ms. Nida Pervez', 'Excluded', 'Already teaching in period 3'],
      ['Ms. Sadia Noor', 'Excluded', 'Already teaching in period 3'],
      ['Ms. Amna Javed', 'Excluded', 'On leave today'],
      ['Mr. Usman Shah', 'Excluded', 'No availability record for today, so not assumed free'],
    ])
  })
  it('says when no cover is needed', () => expect(list('Hina', 4)).toEqual({ lesson: null, options: [] }))
  it('leaves out a teacher who is absent for that period, or already covering another class', () => {
    const absent = list('Hina', 3, { absences: [...data.teacher_absences, { ...data.teacher_absences[0], teacher_id: id('Faraz'), period: 3 }] })
    expect(absent.options.find((o) => o.name.includes('Faraz'))).toMatchObject({ result: 'Excluded', why: 'Absent in period 3' })
    const covering = list('Hina', 3, { covers: [{ teacher_id: id('Faraz'), period: 3, class: '6', section: 'C' }] })
    expect(covering.options.find((o) => o.name.includes('Faraz'))).toMatchObject({ result: 'Excluded', why: 'Already covering 6-C in period 3' })
  })
  it('does not treat one missing period as free', () => {
    const slots = day.slots.filter((s) => !(s.teacher_id === id('Faraz') && s.period === 3))
    expect(list('Hina', 3, { slots }).options.find((o) => o.name.includes('Faraz'))).toMatchObject({ result: 'Excluded', why: 'No availability record for period 3, so not assumed free' })
  })
})
describe('lessons that still need cover', () => {
  it('counts lessons, not free periods, and stops when a cover is approved', () => {
    const hina = (period: number | null) => ({ ...data.teacher_absences[0], id: `x${period}`, teacher_id: id('Hina'), period })
    expect(lessonsNeedingCover({ ...day })).toHaveLength(0)
    expect(lessonsNeedingCover({ ...day, absences: [hina(3), hina(4)] }).map((l) => l.period)).toEqual([3])
    expect(lessonsNeedingCover({ ...day, absences: [hina(null)] })).toHaveLength(4)
    expect(lessonsNeedingCover({ ...day, absences: [hina(3)], covers: [{ teacher_id: id('Faraz'), period: 3, class: '5', section: 'B' }] })).toEqual([])
  })
})
