// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { applyOps } from '../api/ops'
import { createDocument } from '../model/defaults'
import { sayPeeked } from '../peek/peeked'
import { sayOfModel } from '../scene/miniature/state'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { sayCardStands } from './cardStanding'
import { beginTake } from './recorder'
import type { CardStands } from './takeCard'
import { TAKE_STANDING_MOST } from './takeStanding'
import { written } from './takeWrittenTestkit'

const under = vi.hoisted(() => ({ band: null as string | null }))
vi.mock('../scene/sankey/bandPointed', () => ({ bandPointedNow: () => under.band }))

/** What a recording notes of the things that come to stand on the stage and go again, each by what it says of itself. */

let clock = 0
let went: () => void = () => {}
/** The card of a shape stands `ms` after the press, in the place of the one before it. */
function cardAt(ms: number, id: string, stands: CardStands = 'corner', kind: 'shape' | 'connector' = 'shape'): void {
  clock = ms
  went()
  went = sayCardStands({ kind, id, stands })
}
function cardGoesAt(ms: number): void {
  clock = ms
  went()
  went = () => {}
}
/** The hand points at the tile of this shape in the small map, or at none. */
function peekAt(ms: number, shape: string | null): void {
  clock = ms
  sayPeeked(shape === null ? null : { shape, connectors: [] })
}
function lookAt(taking: ReturnType<typeof beginTake>, ms: number): void {
  clock = ms
  taking.look()
}
const point = (hoveredNodeId: string | null): void => useUI.setState({ hoveredNodeId })

beforeEach(() => {
  clock = 0
  useDoc.getState().setDocument(
    applyOps(createDocument('Depot'), [
      { op: 'addShape', id: 'crane', kind: 'box', label: 'Crane' },
      { op: 'addShape', id: 'dock', kind: 'box', label: 'Dock' },
    ]).doc,
  )
  useUI.setState({ appMode: 'basic', record: true, presenting: false, exporting: false, viewMode: '2d', hoveredNodeId: null })
})
afterEach(() => {
  cardGoesAt(0)
  sayPeeked(null)
  sayOfModel({ shape: null, pointerOn: false, inHand: false })
})

describe('the card in a take', () => {
  it('is three entries where it comes, is pointed at in one neighbour and goes, each at the time of its change', () => {
    const taking = beginTake(() => clock)
    cardAt(450.7, 'crane')
    lookAt(taking, 466)
    peekAt(900, 'dock')
    lookAt(taking, 916)
    cardGoesAt(1300)
    peekAt(1300, null)
    lookAt(taking, 1316)
    clock = 2000
    expect(taking.end().card).toEqual([
      { ms: 450, is: { kind: 'shape', id: 'crane', stands: 'corner', neighbour: null } },
      { ms: 900, is: { kind: 'shape', id: 'crane', stands: 'corner', neighbour: 'dock' } },
      { ms: 1300, is: null },
    ])
  })

  it('is noted as beside where it stands beside its item, a connector by its kind, and one that gives its place to another as one entry', () => {
    const taking = beginTake(() => clock)
    cardAt(100, 'crane', 'beside')
    lookAt(taking, 116)
    cardAt(300, 'rail', 'corner', 'connector')
    lookAt(taking, 316)
    expect(taking.end().card).toEqual([
      { ms: 100, is: { kind: 'shape', id: 'crane', stands: 'beside', neighbour: null } },
      { ms: 300, is: { kind: 'connector', id: 'rail', stands: 'corner', neighbour: null } },
    ])
  })

  it('that stood at the press is its first entry, at 0, and one that came since the last look is noted at Stop', () => {
    cardAt(0, 'crane')
    const taking = beginTake(() => clock)
    lookAt(taking, 100)
    cardAt(110, 'dock')
    clock = 112
    const take = taking.end()
    cardAt(130, 'crane')
    expect(take.card?.map(({ ms, is }) => [ms, is?.id])).toEqual([
      [0, 'crane'],
      [110, 'dock'],
    ])
  })

  it('is one entry of nothing where something came under the pointer and no card stood, and no key where nothing did', () => {
    const pointed = beginTake(() => clock)
    point('crane')
    lookAt(pointed, 100)
    expect(pointed.end().card).toEqual([{ ms: 0, is: null }])
    point(null)
    clock = 0
    const still = beginTake(() => clock)
    lookAt(still, 100)
    expect('card' in still.end()).toBe(false)
  })

  it('takes no entry of a neighbour that is pointed at while no card stands', () => {
    const taking = beginTake(() => clock)
    peekAt(100, 'dock')
    lookAt(taking, 116)
    expect('card' in taking.end()).toBe(false)
  })

  it('ends with an entry of nothing at its bound, however often a card comes and goes', () => {
    const taking = beginTake(() => clock)
    for (let turn = 1; turn <= TAKE_STANDING_MOST + 5; turn += 1) {
      cardAt(turn, turn % 2 === 0 ? 'crane' : 'dock')
      taking.look()
    }
    const track = taking.end().card ?? []
    expect([track.length, track.at(-1)?.is, track.at(-2)?.is === null]).toEqual([TAKE_STANDING_MOST, null, false])
  })

  it('puts no word of a shape into the kept text: the text with the card differs from the one without it by the track alone', () => {
    const marked = 'heliotrope'
    useDoc.getState().apply((draft) => void (draft.nodes.crane.label = marked))
    const taking = beginTake(() => clock)
    cardAt(100, 'crane')
    lookAt(taking, 116)
    peekAt(200, 'dock')
    lookAt(taking, 216)
    const { card, ...bare } = taking.end()
    const [text, plain] = [written({ ...bare, card }), written(bare)]
    expect(plain.split(marked)).toHaveLength(2)
    expect(text).toBe(`${plain.slice(0, -1)},"card":[[100,0,"crane","corner",""],[200,0,"crane","corner","dock"]]}`)
  })
})

describe('the small model in a take', () => {
  const modelAt = (ms: number, change: Parameters<typeof sayOfModel>[0]): void => {
    clock = ms
    sayOfModel(change)
  }

  it('is noted by its shape where it comes, where it is taken in hand and let go, and where it goes, each at the time of its change', () => {
    const taking = beginTake(() => clock)
    modelAt(300.4, { shape: 'crane' })
    lookAt(taking, 316)
    modelAt(500, { pointerOn: true })
    modelAt(500, { inHand: true })
    lookAt(taking, 516)
    modelAt(700, { pointerOn: false })
    lookAt(taking, 716)
    modelAt(800, { inHand: false })
    lookAt(taking, 816)
    modelAt(900, { shape: null })
    clock = 910
    expect(taking.end().model).toEqual([
      { ms: 300, is: { shape: 'crane', inHand: false } },
      { ms: 500, is: { shape: 'crane', inHand: true } },
      { ms: 800, is: { shape: 'crane', inHand: false } },
      { ms: 900, is: null },
    ])
  })

  it('is one entry of nothing where something came under the pointer and no model stood, and no key where nothing did', () => {
    const pointed = beginTake(() => clock)
    point('crane')
    lookAt(pointed, 100)
    expect(pointed.end().model).toEqual([{ ms: 0, is: null }])
    point(null)
    clock = 0
    const still = beginTake(() => clock)
    lookAt(still, 100)
    expect('model' in still.end()).toBe(false)
  })
})

describe('the band of a Sankey in a take', () => {
  it('is noted in the hover where the pointer comes onto it, beside a shape too, and where it leaves it', () => {
    const taking = beginTake(() => clock)
    under.band = 'rent'
    lookAt(taking, 100)
    point('crane')
    lookAt(taking, 200)
    point(null)
    under.band = null
    lookAt(taking, 300)
    clock = 400
    expect(taking.end().hover).toEqual([
      { ms: 100, is: { nodeId: null, edgeId: null, loopId: null, bandId: 'rent' } },
      { ms: 200, is: { nodeId: 'crane', edgeId: null, loopId: null, bandId: 'rent' } },
      { ms: 300, is: { nodeId: null, edgeId: null, loopId: null } },
    ])
  })
})
