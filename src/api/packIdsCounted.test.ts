import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { takePackSetsHere } from '../extend/icons/packSetsHere'
import { conceptById, createDocument, createNode } from '../model/defaults'
import type { NodeItem } from '../model/types'
import { copiedShapeId } from '../packs/id'
import { keepShapesOfWorkspace, packsNamedHere } from '../packs/shapesHere'
import { MOST_PACK_IDS, withPackShapesLaid } from './packsForBatch'
import { readPack, readShape } from './testing/laidPacksKit'

/**
 * How many different ids of packs' shapes the operations of one batch may hold, by counts: what a batch at the
 * count and one past it asks, copies, lays and reads.
 */

vi.mock('../packs/shapesHere', async (original) => {
  const real = await original<typeof import('../packs/shapesHere')>()
  return { ...real, packsNamedHere: vi.fn(real.packsNamedHere) }
})

const DEPOT = '/srv/depot'
const CRATE = copiedShapeId('wharf', 'crate')!
/** Different ids of one pack that the workspace does not keep. */
const idsOf = (count: number): string[] => Array.from({ length: count }, (_, nth) => copiedShapeId('wharf', `bale-${nth}`)!)
const REFUSAL = 'ops[0] (batch): The operations hold more than 10000 different texts of the form of the id of a pack\'s shape ("x-<folder>.<file>"), which is more than one batch may hold. Send them in several batches.'

let looks = 0
let copied: ReturnType<typeof vi.spyOn>

/** How often the look and the kept shapes were asked, and how many packs were copied, since the row began. */
const counted = () => ({ looks, asks: vi.mocked(packsNamedHere).mock.calls.length, copies: copied.mock.calls.length })

beforeEach(() => {
  keepShapesOfWorkspace(DEPOT)([readPack('wharf', 'The wharf', readShape('crate'))])
  takePackSetsHere(() => {
    looks += 1
    return null
  })
  looks = 0
  vi.clearAllMocks()
  copied = vi.spyOn(globalThis, 'structuredClone')
})

afterEach(() => {
  copied.mockRestore()
  takePackSetsHere(() => null)
})

describe('the count of different ids that the operations of a batch may hold', () => {
  it('says the count in one constant, which the sentence reads, and refuses in that sentence to the letter', () => {
    expect(MOST_PACK_IDS).toBe(10_000)
    expect(REFUSAL).toContain(`more than ${MOST_PACK_IDS} different`)
    let said = ''
    try {
      withPackShapesLaid(DEPOT, createDocument(), idsOf(MOST_PACK_IDS + 1), () => undefined)
    } catch (error) {
      said = (error as Error).message
    }
    expect(said).toBe(REFUSAL)
  })

  it('walks a batch of 10,000 different ids whole: one look, one ask, and the run answers', () => {
    const ops = [...idsOf(MOST_PACK_IDS - 1), CRATE].map((concept) => ({ op: 'addShape', concept }))
    expect(withPackShapesLaid(DEPOT, createDocument(), ops, () => conceptById(CRATE) !== undefined)).toBe(true)
    expect(counted()).toEqual({ looks: 1, asks: 1, copies: 1 })
    expect(conceptById(CRATE)).toBeUndefined()
  })

  it('refuses a batch of 10,001 in one sentence before the run: no look, no ask, no copy, nothing laid', () => {
    const ops = [CRATE, ...idsOf(MOST_PACK_IDS)].map((concept) => ({ op: 'addShape', concept }))
    let ran = false
    expect(() => withPackShapesLaid(DEPOT, createDocument(), ops, () => void (ran = true))).toThrow(REFUSAL)
    expect(ran).toBe(false)
    expect(counted()).toEqual({ looks: 0, asks: 0, copies: 0 })
    expect(conceptById(CRATE)).toBeUndefined()
  })

  it('reads no value once the count is passed: 10,001 of a list of 10,001 ids and 100,000 further texts', () => {
    const texts = [...Array.from({ length: 100_000 }, (_, nth) => `Note ${nth}`), ...idsOf(MOST_PACK_IDS + 1)]
    let read = 0
    const list = new Proxy(texts, {
      get(held, key, receiver) {
        if (typeof key === 'string' && /^\d+$/.test(key)) read += 1
        return Reflect.get(held, key, receiver)
      },
    })
    expect(() => withPackShapesLaid(DEPOT, createDocument(), list, () => undefined)).toThrow(REFUSAL)
    expect(read).toBe(MOST_PACK_IDS + 1)
  })

  it('counts the same id once however often it stands: 100,000 times is one id', () => {
    const ops = Array.from({ length: 100_000 }, () => CRATE)
    expect(withPackShapesLaid(DEPOT, createDocument(), ops, () => conceptById(CRATE) !== undefined)).toBe(true)
    expect(counted()).toEqual({ looks: 1, asks: 1, copies: 1 })
  })

  it('does not count the ids of the shapes of the drawing: 10,000 of them beside 10,000 others in the operations', () => {
    const doc = createDocument()
    const nodes: Record<string, NodeItem> = {}
    idsOf(MOST_PACK_IDS).forEach((concept, nth) => {
      nodes[`n${nth}`] = { ...createNode({ layerId: doc.layers[0].id }), id: `n${nth}`, concept }
    })
    const others = Array.from({ length: MOST_PACK_IDS }, (_, nth) => copiedShapeId('wharf', `sack-${nth}`)!)
    expect(withPackShapesLaid(DEPOT, { ...doc, nodes }, others, () => 'ran')).toBe('ran')
    expect(counted().asks).toBe(1)
  })

  it('takes a text of the form that is a label or a note for an id: 10,001 different ones are refused', () => {
    const ops = idsOf(MOST_PACK_IDS + 1).map((label) => ({ op: 'addShape', label, notes: [label] }))
    expect(() => withPackShapesLaid(DEPOT, createDocument(), ops, () => undefined)).toThrow(REFUSAL)
  })
})
