export type CoverTeacher = { id: string; name: string; subject: string }
export type CoverSlot = { teacher_id: string; period: number; class: string | null; section: string | null; subject: string | null }
export type Absence = { teacher_id: string; period: number | null }
export type Cover = { teacher_id: string; period: number; class: string; section: string }
/** Everything on record for one school day. `covers` holds approved ones only. */
export type SchoolDay = { teachers: CoverTeacher[]; slots: CoverSlot[]; absences: Absence[]; covers: Cover[] }
export type CoverOption = { id: string; name: string; subject: string; result: 'Recommended' | 'Possible' | 'Excluded'; why: string }

/** The same rule as app_private.why_not_free in the database, which has the last word when a cover is approved. */
function whyNotFree({ slots, absences, covers }: SchoolDay, teacher: string, period: number): string | null {
  const away = absences.filter((a) => a.teacher_id === teacher)
  if (away.some((a) => a.period === null)) return 'On leave today'
  if (away.some((a) => a.period === period)) return `Absent in period ${period}`
  const mine = slots.filter((s) => s.teacher_id === teacher), now = mine.find((s) => s.period === period)
  if (!mine.length) return 'No availability record for today, so not assumed free'
  if (!now) return `No availability record for period ${period}, so not assumed free`
  if (now.class) return `Already teaching in period ${period}`
  const cover = covers.find((c) => c.teacher_id === teacher && c.period === period)
  return cover ? `Already covering ${cover.class}-${cover.section} in period ${period}` : null
}

const ORDER = { Recommended: 0, Possible: 1, Excluded: 2 }

/** Who could take this lesson. Worked out from the timetable, never by the AI. */
export function coverOptions(day: SchoolDay, absent: string, period: number) {
  const slot = day.slots.find((s) => s.teacher_id === absent && s.period === period)
  if (!slot?.class) return { lesson: null, options: [] as CoverOption[] }
  const lesson = { class: slot.class, section: slot.section!, subject: slot.subject! }
  const options = day.teachers.filter((t) => t.id !== absent).map((t): CoverOption => {
    const no = whyNotFree(day, t.id, period), same = t.subject === lesson.subject
    return { ...{ id: t.id, name: t.name, subject: t.subject }, result: no ? 'Excluded' : same ? 'Recommended' : 'Possible',
      why: no ?? (same ? `Free in period ${period} and teaches ${t.subject}` : `Free in period ${period}, but teaches ${t.subject}, not ${lesson.subject}`) }
  })
  return { lesson, options: options.sort((a, b) => ORDER[a.result] - ORDER[b.result]) }
}

/** Lessons whose teacher is away and that nobody has been approved to take. */
export function lessonsNeedingCover({ slots, absences, covers }: SchoolDay) {
  return slots.filter((s) => s.class && absences.some((a) => a.teacher_id === s.teacher_id && (a.period === null || a.period === s.period))
    && !covers.some((c) => c.period === s.period && c.class === s.class && c.section === s.section)).sort((a, b) => a.period - b.period)
}
