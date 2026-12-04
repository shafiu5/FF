// Monthly salaries are quoted for a 30-day month: the 31st is never paid, and
// a full month (including February) is always 30 days.
export const SALARY_MONTH_DAYS = 30

// How many payable days someone has in the month starting `periodMonth`
// (YYYY-MM-01), given their start date and resignation date (the last day
// they work, inclusive). 0 means they weren't employed that month.
export function daysWorkedInMonth(
  periodMonth: string,
  startDate: string | null,
  resignDate: string | null
): number {
  const month = periodMonth.slice(0, 7)
  const [year, monthNumber] = month.split('-').map(Number)
  const calendarDays = new Date(year, monthNumber, 0).getDate()
  const monthStart = `${month}-01`
  const monthEnd = `${month}-${String(calendarDays).padStart(2, '0')}`

  if (startDate && startDate > monthEnd) return 0
  if (resignDate && resignDate < monthStart) return 0

  const first = startDate?.startsWith(month) ? Number(startDate.slice(8, 10)) : 1
  // Leaving on the month's last calendar day is a full month (so 28 Feb = 30).
  const leaveDay = resignDate?.startsWith(month) ? Number(resignDate.slice(8, 10)) : calendarDays
  const last = leaveDay >= calendarDays ? SALARY_MONTH_DAYS : Math.min(leaveDay, SALARY_MONTH_DAYS)

  return Math.max(0, last - first + 1)
}

// The share of a monthly amount earned for `days` of a 30-day month.
export function prorate(monthlyAmount: number, days: number): number {
  return Math.round((monthlyAmount * days * 100) / SALARY_MONTH_DAYS) / 100
}
