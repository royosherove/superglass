import { afterEach, describe, expect, it, vi } from 'vitest'
import { createDocument } from '../model/defaults'
import { ownCopy } from '../model/ownCopy'
import { planTidy } from './connectorTidy'
import { applyOps } from './ops'

vi.mock('../model/ownCopy', async (actual) => {
  const real = await actual<typeof import('../model/ownCopy')>()
  return { ...real, ownCopy: vi.fn(real.ownCopy) }
})

/** A tidy looks at the drawing once for each way that it tries: no look may write the text of its pictures again. */

afterEach(() => vi.restoreAllMocks())

const PICTURE = `data:image/png;base64,${'iVBORw0KGgo'.padEnd(200_000, 'A')}`

/** Two rows of shapes whose connectors go round their own ends by hand, beside a shape with a large picture. */
const drawing = () => {
  const { doc } = applyOps(createDocument('Bakery'), [
    ...['mill', 'oven', 'shop', 'yard'].map((id, at) => ({ op: 'addShape', id, kind: 'roundedBox', label: id, position: { x: at * 220, z: 0 }, size: { width: 120, depth: 80 } })),
    { op: 'connect', id: 'flour', from: 'mill', to: 'oven', waypoints: [{ x: 110, z: 200 }, { x: -160, z: 200 }, { x: -160, z: -160 }, { x: 110, z: -160 }] },
    { op: 'connect', id: 'bread', from: 'oven', to: 'shop', fromSide: 'w', toSide: 'e' },
    { op: 'connect', id: 'carts', from: 'shop', to: 'yard', fromSide: 'w', toSide: 'e' },
  ])
  const mine = structuredClone(doc)
  mine.nodes.yard.imageSrc = PICTURE
  return mine
}

describe('a tidy of a drawing with a large picture', () => {
  it('never writes the picture again, however many ways it tries', () => {
    const doc = drawing()
    const cloned = vi.spyOn(globalThis, 'structuredClone')
    const plan = planTidy(doc, Object.keys(doc.edges), true)
    expect(Object.keys(plan.edges).length).toBeGreaterThan(0)
    expect(cloned.mock.calls.filter(([value]) => (JSON.stringify(value) ?? '').length > 200_000)).toHaveLength(0)
  })
  it('copies no drawing at all, and changes nothing of the one it is handed', () => {
    const doc = drawing()
    const before = JSON.stringify(doc)
    vi.mocked(ownCopy).mockClear()
    expect(Object.keys(planTidy(doc, Object.keys(doc.edges), true).edges).length).toBeGreaterThan(0)
    expect(ownCopy).not.toHaveBeenCalled()
    expect(JSON.stringify(doc)).toBe(before)
  })
})
