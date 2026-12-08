/**
 * FOR TESTS ALONE: the work of a reader, counted from outside it, so that a case holds a bound by what was done
 * and never by how long it took. A count runs from where it is asked for until the case's mocks are restored.
 */
import { vi } from 'vitest'
import { XmlWalk } from '../xml'

/**
 * Counts the steps of the laying from here on: it asks for a stretch of its turns once for each build item it
 * enters and twice for each object it lays. Past `most` steps it throws, so that a walk without end is seen at once.
 * The walk of an AMF asks for one stretch more for each instance it reads.
 */
export function countingSteps(most: number): () => number {
  let steps = 0
  const real = Float64Array.prototype.subarray
  vi.spyOn(Float64Array.prototype, 'subarray').mockImplementation(function (this: Float64Array, ...range) {
    if (++steps > most) throw new Error('the laying walks what places nothing')
    return real.apply(this, range)
  })
  return () => steps
}

type Asks = (row: unknown, at: number, rows: unknown[]) => unknown

/**
 * Counts the rows that names are held against while XML is walked, from here on: a reader looks a name up with
 * `find` in a table of the elements it reads, and every row that `find` asks about is one.
 */
function countingRows(): () => number {
  let rows = 0
  const [take, find] = [XmlWalk.prototype.take, Array.prototype.find]
  function counted(this: unknown[], asks: Asks, self?: unknown): unknown {
    return find.call(this, (...row: Parameters<Asks>) => {
      rows++
      return asks.apply(self, row)
    })
  }
  // Only while the walk itself runs: nothing else that searches a list is counted.
  vi.spyOn(XmlWalk.prototype, 'take').mockImplementation(function (this: XmlWalk, bytes) {
    Array.prototype.find = counted as typeof find
    try {
      return take.call(this, bytes)
    } finally {
      Array.prototype.find = find
    }
  })
  return () => rows
}

/**
 * The rows that a thousand elements more cost a walk, where their name is one that no reader knows. `read` reads a
 * file in which the elements it is handed stand: what else the file holds costs both of its readings the same.
 */
export async function rowsOfThousandNames(read: (elements: string) => Promise<unknown>): Promise<number> {
  const rows = countingRows()
  await read('<a/>'.repeat(1000))
  const thousand = rows()
  await read('<a/>'.repeat(2000))
  return rows() - 2 * thousand
}
