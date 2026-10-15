export type SeasonKey = 'spring' | 'summer' | 'fall' | 'winter'

// Astronomical season starts (Northern hemisphere):
// Пролет от 20 март, Лято от 21 юни, Есен от 22 септември, Зима от 21 декември
export function getSeasonForDate(date?: string | null): SeasonKey {
  const d = date ? new Date(date) : null
  if (!d || isNaN(d.getTime())) return 'winter'
  const m = d.getMonth()
  const day = d.getDate()
  if ((m === 2 && day >= 20) || m === 3 || m === 4 || (m === 5 && day < 21)) return 'spring'
  if ((m === 5 && day >= 21) || m === 6 || m === 7 || (m === 8 && day < 22)) return 'summer'
  if ((m === 8 && day >= 22) || m === 9 || m === 10 || (m === 11 && day < 21)) return 'fall'
  return 'winter'
}
