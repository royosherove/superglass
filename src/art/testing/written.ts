/**
 * The units of the texts that a piece of work adds to its lists: what it writes, piece by piece, whatever it
 * does with the pieces after. So a case holds what a writer writes to a bound by a count, not by a clock.
 */
export function unitsWritten(work: () => void): number {
  let written = 0
  const push = Array.prototype.push
  Array.prototype.push = function (this: unknown[], ...items: unknown[]): number {
    for (const item of items) if (typeof item === 'string') written += item.length
    return push.apply(this, items)
  }
  try {
    work()
  } finally {
    Array.prototype.push = push
  }
  return written
}
