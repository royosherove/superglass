import { distance } from '../fields'

/**
 * The near names of a refusal as they were found before the work of one suggestion had a bound: every candidate
 * that passes the test of length is measured, however many and however long. Kept to the letter, to hold the
 * rule of today against; nothing of the app reads it.
 */
export function closestAsItStood(written: string, candidates: readonly string[], limit = 3): string[] {
  const allowed = Math.max(2, Math.floor(written.length / 3))
  // The lengths as `distance` measures them: in lower case.
  const size = written.toLowerCase().length
  return candidates
    .filter((candidate) => Math.abs(candidate.toLowerCase().length - size) <= allowed)
    .map((candidate) => ({ candidate, d: distance(written, candidate) }))
    .filter((entry) => entry.d <= allowed)
    .sort((a, b) => a.d - b.d)
    .slice(0, limit)
    .map((entry) => entry.candidate)
}
