const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** A day of this year, "24 Nov": the one spelling of each month. */
const daySaid = (at: Date): string => `${at.getDate()} ${MONTHS[at.getMonth()]}`

/** A day with its year, "24 Nov 2025": for a day that is not of this year, or not of the past. */
export function dayWithYear(at: Date): string {
  return `${daySaid(at)} ${at.getFullYear()}`
}

/**
 * When something happened, as a person says it: "just now", "07:10", "24 Nov". The one place for those words:
 * File, Extensions says when a thing was made with them, and File, Recent diagrams when a diagram was open.
 * Empty for a stamp that is no time.
 */
export function whenSaid(stamp: string, now: Date = new Date()): string {
  const at = new Date(stamp)
  if (stamp === '' || Number.isNaN(at.getTime())) return ''
  const ago = now.getTime() - at.getTime()
  if (ago < 60_000) return 'just now'
  const two = (n: number): string => String(n).padStart(2, '0')
  if (at.toDateString() === now.toDateString()) return `${two(at.getHours())}:${two(at.getMinutes())}`
  return daySaid(at)
}
