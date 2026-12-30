import { describe, expect, it } from 'vitest'
import type { ArchDocument } from '../model/types'
import { checkDocument } from './check'
import { applyOps, createFromOps } from './ops'
import { depot } from './testing/depotDrawings'
import type { DepotAsked } from './testing/depotDrawings'
import { TIDY_ALONE } from './testing/marketStalls'

/**
 * A tidy of the connectors alone is held to what the check finds, a connector that loops over itself included.
 * The drawings are dealt by a seed, the same at every run.
 */

const loopsIn = (doc: ArchDocument): number => checkDocument(doc).filter(({ kind }) => kind === 'loop').length

const ASKED: DepotAsked[] = [{ placed: 'roomy' }, { placed: 'laid' }, { placed: 'tight' }, { placed: 'tight', shapes: 'boxes' }]
const DRAWINGS = ASKED.flatMap((asked) => Array.from({ length: 12 }, (_, at) => ({ name: JSON.stringify([at + 1, asked]), doc: depot(at + 1, asked) })))

describe('a tidy and connectors that loop over themselves', () => {
  it.each(DRAWINGS)('$name: no more of them than before', ({ doc }) => {
    expect(loopsIn(applyOps(doc, [TIDY_ALONE]).doc)).toBeLessThanOrEqual(loopsIn(doc))
  })

  it('straightens one whose sides are held away from each other', () => {
    const doc = createFromOps('Bakery', [
      { op: 'addShape', id: 'oven', label: 'Oven', kind: 'roundedBox', position: { x: 0, z: 0 } },
      { op: 'addShape', id: 'counter', label: 'Counter', kind: 'roundedBox', position: { x: 400, z: 0 } },
      { op: 'connect', id: 'bread', from: 'oven', to: 'counter', fromSide: 'w', toSide: 'e' },
    ]).doc
    expect(loopsIn(doc)).toBe(1)
    const { doc: after, results } = applyOps(doc, [TIDY_ALONE])
    expect(loopsIn(after)).toBe(0)
    expect(results[0].say).toBe('Tidied 1 of 1 connector; no shape moved.')
  })
})
