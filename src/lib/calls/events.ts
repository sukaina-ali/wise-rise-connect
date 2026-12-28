const iso = (year: number, month: number, day: number) => new Date(Date.UTC(year, month, day)).toISOString().slice(0, 10)

/** Next month's school events: Result Day on the third Saturday, the PTM on the fourth, Sports Day on the last Friday. */
export function schoolEvents(today: string) {
  const year = Number(today.slice(0, 4)), month = Number(today.slice(5, 7)) // JavaScript months start at 0, so this is next month.
  const saturday = 1 + ((6 - new Date(Date.UTC(year, month, 1)).getUTCDay() + 7) % 7)
  const last = new Date(Date.UTC(year, month + 1, 0))
  return { result: iso(year, month, saturday + 14), ptm: iso(year, month, saturday + 21), sports: iso(year, month, last.getUTCDate() - ((last.getUTCDay() - 5 + 7) % 7)) }
}
