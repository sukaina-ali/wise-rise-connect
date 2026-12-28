import { addDays, shortDay } from '../dates.ts'

export type MeetingStatus = 'requested' | 'approved' | 'declined'
export const MEETING_STATUS = { requested: ['amber', 'Requested'], approved: ['green', 'Approved'], declined: ['red', 'Declined'] } as const

/** School breaks: the first closed day, and the day school opens again. The same dates as the term calendar document. */
export const BREAKS = [['2026-12-22', '2027-01-04'], ['2027-06-01', '2027-08-02']] as const
const TIMES = [['15:30', '3:30 pm'], ['16:00', '4:00 pm']] as const
const SLOTS = 10

export const isOpen = (day: string) => ![0, 6].includes(new Date(`${day}T00:00:00Z`).getUTCDay()) && !BREAKS.some(([closed, open]) => day >= closed && day < open)

/** The next times after school, from tomorrow. Each is a moment such as 2027-01-04T15:30:00+05:00. */
export function meetingSlots(today: string): string[] {
  const slots: string[] = []
  for (let day = addDays(today, 1), tries = 0; slots.length < SLOTS && tries < 120; day = addDays(day, 1), tries++) if (isOpen(day)) slots.push(...TIMES.map(([time]) => `${day}T${time}:00+05:00`))
  return slots
}

/** Works for a slot above and for the same moment as the database returns it. */
export function slotLabel(moment: string) {
  const local = new Date(Date.parse(moment) + 5 * 3_600_000).toISOString(), time = local.slice(11, 16)
  return `${shortDay(local.slice(0, 10))}, ${TIMES.find(([t]) => t === time)?.[1] ?? time}`
}

/** Only a normal https address, because the parent will tap it. */
export function cleanLink(text: string): string | null {
  const link = text.trim()
  if (link.length > 300 || !/^https:\/\/\S+$/.test(link)) return null
  try {
    const url = new URL(link)
    return url.protocol === 'https:' && !url.username && !url.password && url.hostname.includes('.') ? url.href : null
  } catch { return null }
}
