import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { takePackSetsHere } from '../extend/icons/packSetsHere'
import { conceptById, createDocument } from '../model/defaults'
import { copiedShapeId } from '../packs/id'
import { keepShapesOfWorkspace, packsNamedHere } from '../packs/shapesHere'
import { withPackShapesLaid } from './packsForBatch'
import { readPack, readShape } from './testing/laidPacksKit'

/**
 * Whose packs a batch is laid: those of the workspace that the asker works in, and none where the process keeps
 * the packs of another workspace or the asker has none.
 */

vi.mock('../packs/shapesHere', async (original) => {
  const real = await original<typeof import('../packs/shapesHere')>()
  return { ...real, packsNamedHere: vi.fn(real.packsNamedHere) }
})

const ORCHARD = '/srv/orchard'
const VINEYARD = '/srv/vineyard'
const HIVE = copiedShapeId('apiary', 'hive')!
const SIEVE = copiedShapeId('mill', 'sieve')!
const LADDER = copiedShapeId('shed', 'ladder')!
const TRESTLE = copiedShapeId('shed', 'trestle')!
const ALL = [HIVE, SIEVE, LADDER, TRESTLE]

/** Each workspace has a pack of its own, and both have a pack in a folder "shed" that holds another shape. */
const nameOrchard = (): void => keepShapesOfWorkspace(ORCHARD)([readPack('apiary', 'The apiary', readShape('hive')), readPack('shed', 'Shed of the orchard', readShape('ladder'))])
const nameVineyard = (): void => keepShapesOfWorkspace(VINEYARD)([readPack('mill', 'The mill', readShape('sieve')), readPack('shed', 'Shed of the vineyard', readShape('trestle'))])

/** The names of the concepts that a batch of this asker finds laid when it names all four ids. */
const laidFor = (asker: string | undefined): Array<string | undefined> => withPackShapesLaid(asker, createDocument(), ALL, () => ALL.map((id) => conceptById(id)?.name))

let looks = 0

beforeEach(() => {
  takePackSetsHere(() => {
    looks += 1
    return null
  })
  looks = 0
  vi.clearAllMocks()
})

afterEach(() => takePackSetsHere(() => null))

describe('whose packs a batch is laid', () => {
  it('lays the packs of the workspace that was named last for its own asker alone, and those of the first again once it is named again', () => {
    nameOrchard()
    expect(laidFor(ORCHARD).map((name) => name !== undefined)).toEqual([true, false, true, false])
    nameVineyard()
    expect(laidFor(ORCHARD)).toEqual([undefined, undefined, undefined, undefined])
    expect(laidFor(VINEYARD).map((name) => name !== undefined)).toEqual([false, true, false, true])
    nameOrchard()
    expect(laidFor(ORCHARD).map((name) => name !== undefined)).toEqual([true, false, true, false])
    expect(laidFor(VINEYARD)).toEqual([undefined, undefined, undefined, undefined])
    expect(ALL.map((id) => conceptById(id))).toEqual([undefined, undefined, undefined, undefined])
  })

  it('costs an asker with no workspace no look, no ask and no copy', () => {
    nameOrchard()
    const copied = vi.spyOn(globalThis, 'structuredClone')
    try {
      expect(laidFor(undefined)).toEqual([undefined, undefined, undefined, undefined])
      expect([looks, vi.mocked(packsNamedHere).mock.calls.length, copied.mock.calls.length]).toEqual([0, 0, 0])
    } finally {
      copied.mockRestore()
    }
  })

  it('costs an asker of another workspace than the kept one one ask and no copy', () => {
    nameOrchard()
    const copied = vi.spyOn(globalThis, 'structuredClone')
    try {
      expect(laidFor(VINEYARD)).toEqual([undefined, undefined, undefined, undefined])
      expect([vi.mocked(packsNamedHere).mock.calls.length, copied.mock.calls.length]).toEqual([1, 0])
    } finally {
      copied.mockRestore()
    }
  })
})
