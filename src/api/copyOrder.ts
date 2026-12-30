import { idToCopy } from './fields'

/**
 * Diagrams that hold copies of one another: in which order they are brought up to date, and which of them lead back
 * to themselves. `originals` says of each diagram which ones its copies are of.
 */

/** The ids with each after those that it holds copies of. In a ring there is no such order: those stay as they come. */
export function originalsFirst(ids: readonly string[], originals: ReadonlyMap<string, readonly string[]>): string[] {
  const wanted = new Set(ids)
  const placed = new Set<string>()
  for (const id of ids) {
    const way = placed.has(id) ? [] : [id]
    while (way.length > 0) {
      const at = way[way.length - 1]
      const before = originals.get(at)?.find((one) => wanted.has(one) && !placed.has(one) && !way.includes(one))
      if (before !== undefined) way.push(before)
      else placed.add(way.pop() ?? at)
    }
  }
  return [...placed]
}

/** The shortest way from a diagram over the originals of its copies back to itself, that diagram first; undefined where there is none. `through`: whether the first step may go over this original. */
export function ringOf(id: string, originals: ReadonlyMap<string, readonly string[]>, through: (original: string) => boolean): string[] | undefined {
  const from = new Map<string, string>()
  const next = [id]
  // The list grows while it is walked.
  for (const at of next) {
    for (const one of originals.get(at) ?? []) {
      if (at === id && !through(one)) continue
      if (one === id) {
        const ring = [at]
        for (let back = from.get(at); back !== undefined; back = from.get(back)) ring.unshift(back)
        return ring
      }
      if (from.has(one)) continue
      from.set(one, at)
      next.push(one)
    }
  }
  return undefined
}

/** The most diagrams of a ring that a sentence names. */
const RING_NAMED = 6

/** The steps of a ring as they follow "holds a copy of": `mill, mill one of harbour, harbour one of town`. */
export function ringSteps(ring: readonly string[]): string {
  const [first, second = first, ...rest] = ring.map(idToCopy)
  const steps = [second]
  let at = second
  for (const one of [...rest, ...(ring.length > 1 ? [first] : [])]) {
    steps.push(`${at} one of ${one}`)
    at = one
  }
  const more = steps.length - RING_NAMED
  return [...steps.slice(0, RING_NAMED), ...(more > 0 ? [`and so on over ${more} more diagram${more === 1 ? '' : 's'} back to ${first}`] : [])].join(', ')
}

/** The way of a ring as a sentence walks it. */
export const ringWalked = (ring: readonly string[]): string => `it holds a copy of ${ringSteps(ring)}`
