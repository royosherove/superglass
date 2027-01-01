import type { Finding } from './check'

/**
 * Which findings of a check are the same ones after something changed. On its own, for the check (./check.ts) asks it
 * as the plan of cures (./cures.ts) does, which reads the check.
 */

/** What makes a finding the same one after a connector changed: of connectors its kind and its ids, since its sentence measures the line; of two shapes over one another those, since its sentence may name another cure; of anything else its sentence. */
export function findingKey({ kind, shapes, connectors, message }: Finding): string {
  return JSON.stringify(connectors.length > 0 ? [kind, shapes, connectors] : kind === 'stacked' ? [kind, shapes] : [kind, message])
}

/** The findings of `was` that are not in `now`, and whether `now` holds one that was not there. */
export function findingsApart<Found extends Finding>(was: readonly Found[], now: readonly Finding[]): { gone: Found[]; more: boolean } {
  const stands = new Map<string, number>()
  for (const finding of now) stands.set(findingKey(finding), (stands.get(findingKey(finding)) ?? 0) + 1)
  const gone = was.filter((finding) => {
    const count = stands.get(findingKey(finding)) ?? 0
    if (count > 0) stands.set(findingKey(finding), count - 1)
    return count === 0
  })
  return { gone, more: [...stands.values()].some((count) => count > 0) }
}
