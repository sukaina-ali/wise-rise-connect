import { describe, expect, it } from 'vitest'
import { buildDemoData } from '@/lib/demo/seed'
import { attendanceNote, dayPlan, weekdayOf, PERIOD_TIMES } from '@/lib/teaching/day'

const data = buildDemoData({ today: '2026-12-28', ids: { admin: 'a', parent: 'p', teacher: 't' } })
const teacher = (name: string) => data.teachers.find((t) => t.name === name)!
const slots = (name: string, weekday = 1) => data.timetable_slots.filter((s) => s.teacher_id === teacher(name).id && s.weekday === weekday)

describe('the day of the week', () => {
  it('counts from Monday', () => {
    expect(weekdayOf('2026-12-28')).toBe(1)
    expect(weekdayOf('2027-01-01')).toBe(5)
    expect(weekdayOf('2027-01-03')).toBe(7)
  })
})
describe('a teacher’s day', () => {
  it('shows each period with its time, and a recorded free period as free', () => {
    const plan = dayPlan(slots('Mrs. Hina Aslam'))
    expect(plan.slice(0, 5)).toEqual([
      { period: 1, time: '8:00', where: '5-B', subject: 'English' }, { period: 2, time: '8:45', where: '5-A', subject: 'English' }, { period: 3, time: '9:30', where: '5-B', subject: 'English' },
      { period: 4, time: '10:30', where: 'Free period', subject: '' }, { period: 5, time: '11:15', where: '6-A', subject: 'English' }])
  })
  it('never calls a period free when nothing is recorded', () => expect(dayPlan([])).toEqual([]))
})
describe('the line beside the submit button', () => {
  it('counts before submitting, and says what happened after', () => {
    expect(attendanceNote({ submitted: false, absent: 0 })).toBe('0 marked absent')
    expect(attendanceNote({ submitted: true, absent: 0 })).toBe('Submitted · everyone present')
    expect(attendanceNote({ submitted: true, absent: 2 })).toBe('Submitted · 2 absent · absence calls sent to the office for approval')
  })
})
describe('the demo timetable', () => {
  it('has the seven teachers of the design, with Mrs. Hina Aslam as the login and class teacher of 5-B', () => {
    expect(data.teachers).toHaveLength(7)
    expect(teacher('Mrs. Hina Aslam')).toMatchObject({ profile_id: 't', class: '5', section: 'B', subject: 'English' })
  })
  it('has no record at all for Mr. Usman Shah', () => expect(slots('Mr. Usman Shah')).toEqual([]))
  it('never puts one teacher or one class in two places at once', () => {
    const busy = data.timetable_slots.filter((s) => s.class)
    for (const key of [(s: typeof busy[0]) => `${s.weekday}/${s.period}/${s.teacher_id}`, (s: typeof busy[0]) => `${s.weekday}/${s.period}/${s.class}${s.section}`]) expect(new Set(busy.map(key)).size).toBe(busy.length)
    expect(data.timetable_slots.every((s) => s.period >= 1 && s.period <= PERIOD_TIMES.length)).toBe(true)
  })
})
