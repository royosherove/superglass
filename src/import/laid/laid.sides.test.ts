import { describe, expect, it } from 'vitest'
import type { ArchDocument } from '../../model/types'
import { laidOut } from './index'
import type { Drawn, Side } from './index'
import { box, chain, joins } from './testing/drawn'

type Connector = Drawn['connectors'][number]

function opened(drawn: Drawn): { doc: ArchDocument; leftOut: unknown[] } {
  const out = laidOut('plan.mmd', drawn)
  if ('refused' in out) throw new Error(`refused: ${out.refused.kind}`)
  return out
}

/** Two boxes with one connector between them that names these sides, in a drawing that runs this way. */
const pair = (sides: Pick<Connector, 'fromSide' | 'toSide'>, direction: Drawn['direction'] = 'right'): Drawn => ({
  shapes: [box('Quay'), box('Ledger')],
  zones: [],
  connectors: [{ ...joins(0, 1), ...sides }],
  direction,
})

const sidesOf = (doc: ArchDocument): string[][] => Object.values(doc.edges).map((edge) => [edge.source.side, edge.target.side])
const HINT = (count: number): unknown => ({ kind: 'layoutHints', count })

describe('the sides that a connector of a laid-out drawing names', () => {
  it('keeps the side of each end where the other end lies that way in the laid drawing', () => {
    const right = opened(pair({ fromSide: 'e', toSide: 'w' }))
    expect(sidesOf(right.doc)).toEqual([['e', 'w']])
    expect(right.leftOut).toEqual([])
    const down = opened(pair({ fromSide: 's', toSide: 'n' }, 'down'))
    expect(sidesOf(down.doc)).toEqual([['s', 'n']])
    expect(down.leftOut).toEqual([])
  })

  it('leaves an end to the app where the other end lies another way, and counts such a connector once', () => {
    const against = opened(pair({ fromSide: 'w', toSide: 'e' }))
    expect(sidesOf(against.doc)).toEqual([['auto', 'auto']])
    expect(against.leftOut).toEqual([HINT(1)])
    const across = opened(pair({ fromSide: 'e', toSide: 'n' }))
    expect(sidesOf(across.doc)).toEqual([['e', 'auto']])
    expect(across.leftOut).toEqual([HINT(1)])
    const one = opened(pair({ toSide: 's' }, 'down'))
    expect(sidesOf(one.doc)).toEqual([['auto', 'auto']])
    expect(one.leftOut).toEqual([HINT(1)])
  })

  it('holds the side of an end on a zone to the middle of the zone', () => {
    const drawn: Drawn = { shapes: [box('Caller'), box('Inside', 0)], zones: [{ label: 'Yard' }], connectors: [{ from: { shape: 0 }, to: { zone: 0 }, fromSide: 'e', toSide: 'w' }], direction: 'right' }
    const { doc, leftOut } = opened(drawn)
    expect(doc.edges.e1.target.nodeId).toBe('z1')
    expect(sidesOf(doc)).toEqual([['e', 'w']])
    expect(leftOut).toEqual([])
  })

  it('takes a value that is none of the four sides for no side, and counts nothing for it', () => {
    const others = ['auto', 'up', 'down', 'E', '', 'constructor', '__proto__', 'toString', 7, null, {}]
    for (const other of others) {
      const { doc, leftOut } = opened(pair({ fromSide: other as Side, toSide: other as Side }))
      expect(sidesOf(doc)).toEqual([['auto', 'auto']])
      expect(leftOut).toEqual([])
    }
  })

  it('lays a drawing that names sides where it lays the same drawing without them', () => {
    const plain = chain(6)
    const sided: Drawn = { ...plain, connectors: plain.connectors.map((connector, nth) => ({ ...connector, fromSide: nth % 2 ? 'n' : 'e', toSide: 'w' })) }
    const [without, withSides] = [opened(plain), opened(sided)]
    const places = (doc: ArchDocument): unknown[] => Object.values(doc.nodes).map(({ id, position, size }) => ({ id, position, size }))
    expect(places(withSides.doc)).toEqual(places(without.doc))
    expect(sidesOf(without.doc)).toEqual(plain.connectors.map(() => ['auto', 'auto']))
    expect(without.leftOut).toEqual([])
    expect(sidesOf(withSides.doc)).toEqual(sided.connectors.map((_, nth) => [nth % 2 ? 'auto' : 'e', 'w']))
    expect(withSides.leftOut).toEqual([HINT(2)])
  })

  it('holds a thousand connectors that each name two sides, every end kept or left to the app', () => {
    const sides: Side[] = ['n', 's', 'e', 'w']
    const drawn: Drawn = { shapes: [box('Quay'), box('Ledger')], zones: [], connectors: Array.from({ length: 1_000 }, (_, nth) => ({ ...joins(0, 1), fromSide: sides[nth % 4], toSide: sides[(nth >> 2) % 4] })), direction: 'right' }
    const { doc, leftOut } = opened(drawn)
    const kept = sidesOf(doc)
    expect(kept.every(([from, to]) => (from === 'e' || from === 'auto') && (to === 'w' || to === 'auto'))).toBe(true)
    const whole = kept.filter(([from, to]) => from === 'e' && to === 'w').length
    expect(whole).toBeGreaterThan(0)
    expect(leftOut).toEqual([HINT(1_000 - whole)])
  })
})
