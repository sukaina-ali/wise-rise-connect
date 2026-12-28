export const PERIOD_TIMES = ['8:00', '8:45', '9:30', '10:30', '11:15', '12:00']

/** 1 is Monday and 7 is Sunday. */
export const weekdayOf = (day: string) => new Date(`${day}T00:00:00Z`).getUTCDay() || 7

type Slot = { period: number; class: string | null; section: string | null; subject: string | null }
/** Only recorded periods are listed. A period without a record is left out, never called free. */
export function dayPlan(slots: Slot[]) {
  return [...slots].sort((a, b) => a.period - b.period).map((s) => ({
    period: s.period, time: PERIOD_TIMES[s.period - 1], where: s.class ? `${s.class}-${s.section}` : 'Free period', subject: s.subject ?? '',
  }))
}

export function attendanceNote({ submitted, absent }: { submitted: boolean; absent: number }) {
  if (!submitted) return `${absent} marked absent`
  return absent ? `Submitted · ${absent} absent · absence calls sent to the office for approval` : 'Submitted · everyone present'
}
