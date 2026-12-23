import { describe, expect, it } from 'vitest'
import { coldKiln, coloursBehind, entryOfShape, kilns, MARKED } from '../../export/testing/kilnsThatRun'
import { entriesOf, fillsNamed } from '../../export/testing/lanterns'
import { strengthsOfRuns, yards } from '../../export/testing/yardsThatRun'
import { diagramPicture } from './picture'
import { holding } from './testing/holding'

/* The small picture of a diagram inside a shape draws the fill of a shape that runs as the SVG file of the diagram does. */

describe('the small picture of a diagram in which the fills of shapes run', () => {
  it('holds each gradient once in the units of its shape, and each fill names its own', () => {
    const inner = kilns([{}, { kind: 'diamond', direction: 'left' }, {}])
    const svg = diagramPicture(holding(inner), 'inner') ?? ''
    const entries = entriesOf(svg)
    expect(entries.map(({ id }) => MARKED.test(id))).toEqual([true, true])
    expect(entries.map(({ text }) => text)).toEqual([entryOfShape(inner.nodes.k1, entries[0].id), entryOfShape(inner.nodes.k2, entries[1].id)])
    expect(fillsNamed(svg)).toEqual([entries[0].id, entries[1].id, entries[0].id])
  })

  it('writes behind the name of each gradient the one colour of the fill of its shape', () => {
    const colds = kilns([{}, { kind: 'diamond', direction: 'left' }, {}], coldKiln)
    const svg = diagramPicture(holding(kilns([{}, { kind: 'diamond', direction: 'left' }, {}])), 'inner') ?? ''
    expect(coloursBehind(svg)).toEqual(Object.values(colds.nodes).map((node) => node.style.fill))
  })

  it('holds the gradient of a zone once, and the floor of the zone names it, never fainter than a half', () => {
    const inner = yards([{ direction: 'up' }])
    const svg = diagramPicture(holding(inner), 'inner') ?? ''
    const [entry, ...more] = entriesOf(svg)
    expect(more).toEqual([])
    expect(entry.text).toBe(entryOfShape(inner.nodes.k1, entry.id))
    expect(fillsNamed(svg)).toEqual([entry.id])
    expect(strengthsOfRuns(svg)).toEqual(['0.5'])
  })

  it('holds no gradient where no fill runs', () => {
    const svg = diagramPicture(holding(kilns([{}, { kind: 'diamond' }], coldKiln)), 'inner') ?? ''
    expect(svg.length).toBeGreaterThan(200)
    expect(svg).not.toContain('Gradient')
  })
})
