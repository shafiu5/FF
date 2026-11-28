export type RecurringFrequency = 'weekly' | 'monthly' | 'quarterly' | 'yearly'

export const FREQUENCY_LABELS: Record<RecurringFrequency, string> = {
  weekly: 'Weekly',
  monthly: 'Monthly',
  quarterly: 'Every 3 months',
  yearly: 'Yearly',
}

const MONTHS_PER_PERIOD: Record<Exclude<RecurringFrequency, 'weekly'>, number> = {
  monthly: 1,
  quarterly: 3,
  yearly: 12,
}

function parts(date: string): [number, number, number] {
  const [y, m, d] = date.split('-').map(Number)
  return [y, m, d]
}

function format(y: number, m: number, d: number): string {
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}

function daysInMonth(y: number, m: number): number {
  return new Date(y, m, 0).getDate()
}

// The due date after `date` for this frequency. Month-based frequencies land
// on `anchorDay`, clamped to the month's length, so a bill meant for the 31st
// goes Jan 31 → Feb 28 → Mar 31 instead of drifting down to the 28th.
export function nextDueDate(date: string, frequency: RecurringFrequency, anchorDay: number): string {
  const [y, m, d] = parts(date)
  if (frequency === 'weekly') {
    const next = new Date(y, m - 1, d + 7)
    return format(next.getFullYear(), next.getMonth() + 1, next.getDate())
  }
  const total = y * 12 + (m - 1) + MONTHS_PER_PERIOD[frequency]
  const ny = Math.floor(total / 12)
  const nm = (total % 12) + 1
  return format(ny, nm, Math.min(anchorDay, daysInMonth(ny, nm)))
}

// Roughly what one occurrence costs per month, for the "committed per month" total.
export function monthlyEquivalent(amount: number, frequency: RecurringFrequency): number {
  switch (frequency) {
    case 'weekly':
      return (amount * 52) / 12
    case 'monthly':
      return amount
    case 'quarterly':
      return amount / 3
    case 'yearly':
      return amount / 12
  }
}

export function todayISO(): string {
  const n = new Date()
  return format(n.getFullYear(), n.getMonth() + 1, n.getDate())
}

export function dayOfMonth(date: string): number {
  return parts(date)[2]
}

export function daysBetween(from: string, to: string): number {
  const [fy, fm, fd] = parts(from)
  const [ty, tm, td] = parts(to)
  return Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / 86_400_000)
}
