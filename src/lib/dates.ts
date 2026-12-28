const ZONE = 'Asia/Karachi'
const dayParts = new Intl.DateTimeFormat('en-CA', { timeZone: ZONE, year: 'numeric', month: '2-digit', day: '2-digit' })
const dayText = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
const whenDay = new Intl.DateTimeFormat('en-GB', { timeZone: ZONE, day: 'numeric', month: 'short' })
const whenTime = new Intl.DateTimeFormat('en-US', { timeZone: ZONE, hour: 'numeric', minute: '2-digit', hour12: true })

/** A day is always written YYYY-MM-DD, so days can be compared as text. */
export function dayInKarachi(now: Date) {
  return dayParts.format(now)
}

export function addDays(day: string, days: number) {
  return new Date(Date.parse(`${day}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10)
}

export function addMonths(month: string, months: number) {
  const [year, number] = month.split('-').map(Number)
  return new Date(Date.UTC(year, number - 1 + months, 1)).toISOString().slice(0, 10)
}

/** Thu 17 Dec 2026 */
export function formatDay(day: string) {
  return dayText.format(new Date(`${day}T00:00:00Z`)).replace(',', '')
}

/** Mon 4 Jan */
export const shortDay = (day: string) => formatDay(day).replace(/ \d{4}$/, '')
/** Thursday 17 December */
export const longDay = (day: string) => new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(`${day}T00:00:00Z`)).replace(',', '')

/** 8:40 am */
export const formatTime = (moment: string) => whenTime.format(new Date(moment)).replace(/\s/, ' ').toLowerCase()

/** 17 Dec, 8:40 am */
export function formatWhen(moment: string) {
  const date = new Date(moment)
  return `${whenDay.format(date)}, ${whenTime.format(date).replace(/\s/, ' ').toLowerCase()}`
}

/** Fees are due on the 5th, so a month only becomes overdue from the 6th. */
export function latestDueMonth(today: string) {
  const month = `${today.slice(0, 7)}-01`
  return Number(today.slice(8)) > 5 ? month : addMonths(month, -1)
}
