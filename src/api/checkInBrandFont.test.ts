import { describe, expect, it } from 'vitest'
import { getRoutes } from '../geometry/routing'
import { fontSaid, inFont } from '../look/testing/fontsMadeUp'
import type { ArchDocument } from '../model/types'
import { estimateLabel } from '../scene/edges/look'
import { measuredAs } from '../look/brandType'
import { checkDocument } from './check'
import { applyOps, createFromOps } from './ops'

/** A name that fits its shape in the usual font, and a connector with a text. */
const shop: ArchDocument = createFromOps('Bicycle shop', [
  { op: 'addShape', id: 'stand', kind: 'box', label: 'Bicycle stand', position: { x: 0, z: 0 }, size: { width: 70, depth: 40 } },
  { op: 'addShape', id: 'bench', kind: 'box', label: 'Bench', position: { x: 400, z: 0 } },
  { op: 'connect', id: 'rolls', from: 'stand', to: 'bench', label: 'rolls in' },
]).doc
const kinds = (doc: ArchDocument) => checkDocument(doc).map(({ kind }) => kind)

describe('a drawing whose brand has a font', () => {
  it('is checked by the widths that the drawing keeps: a name that fits in the usual font does not in a wide one', () => {
    expect(kinds(shop)).not.toContain('tight-label')
    expect(kinds(inFont(shop, fontSaid(480)))).not.toContain('tight-label')
    expect(kinds(inFont(shop, fontSaid(3000)))).toContain('tight-label')
  })

  it('is checked in the usual font again once its brand is off', () => {
    kinds(inFont(shop, fontSaid(3000)))
    expect(kinds(shop)).not.toContain('tight-label')
  })

  it('keeps a shape whose style says the monospace font out of it', () => {
    const { doc } = applyOps(shop, [{ op: 'updateShape', shape: 'stand', style: { font: 'mono' } }])
    expect(kinds(inFont(doc, fontSaid(3000)))).not.toContain('tight-label')
  })

  it('has the text of a connector as wide as its letters', () => {
    expect(measuredAs(inFont(shop, fontSaid(1000)), () => estimateLabel('rolls in', 10).width)).toBeCloseTo(80, 9)
    expect(estimateLabel('rolls in', 10).width).toBeCloseTo(36.8, 9)
  })

  it('has its connectors laid out all the same', () => {
    expect(Object.keys(getRoutes(inFont(shop, fontSaid(3000))))).toEqual(Object.keys(getRoutes(shop)))
  })
})
