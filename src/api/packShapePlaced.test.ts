import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { takePackSetsHere } from '../extend/icons/packSetsHere'
import { conceptById, createDocument } from '../model/defaults'
import type { ArchDocument, EdgeItem, NodeItem } from '../model/types'
import { copiedShapeId } from '../packs/id'
import { keepShapesOfWorkspace, packsNamedHere } from '../packs/shapesHere'
import type { PackHanded } from '../packs/shapesHere'
import { applyOps } from './ops'
import { readPack, readShape } from './testing/laidPacksKit'

/**
 * An operation that names the id of a shape of an installed pack: a batch that is asked for the workspace places
 * the shape as its file says, a wrong id is told how its pack stands, and nothing of a pack stays laid.
 */

vi.mock('../packs/shapesHere', async (original) => {
  const real = await original<typeof import('../packs/shapesHere')>()
  return { ...real, packsNamedHere: vi.fn(real.packsNamedHere) }
})

const HARBOUR = '/srv/harbour'
const LAMP = copiedShapeId('lighthouse', 'lamp')!
const KEEPER = copiedShapeId('lighthouse', 'keeper')!
const FERRYMAN = copiedShapeId('lighthouse', 'ferryman')!
const EVERY = [LAMP, KEEPER, FERRYMAN]

const lighthouse = (): PackHanded =>
  readPack(
    'lighthouse',
    'The lighthouse',
    readShape('lamp', { kind: 'cylinder', label: 'Lamp', size: { width: 150, depth: 90, height: 60 }, style: { fill: '#c9a227', stroke: '#4a3b0c' }, sim: { delay: 0.75 } }),
    readShape('keeper', { run: { role: 'none' } }),
    readShape('ferryman', { run: { role: 'none' } }),
  )
const cracked: PackHanded = { folder: 'wreck', name: 'wreck', stands: 'unreadable', shapes: [] }

const FORM = (id: string, folder: string): string => `"concept" "${id}" has the form of the id of a shape from a pack in the workspace's "packs" folder (a pack "${folder}")`
const LISTED = 'The packs of the workspace and the ids of their shapes are listed by the catalogue command ("superglass catalogue --packs", then "--pack <folder>"), the get_catalogue tool ("packs", then "pack") and GET /api/packs.'
/** The four sentences for an id that no shape is laid for; the first ends by whether the asker works in a workspace. */
const SAYS = {
  noneAlone: (id: string, folder: string) => `${FORM(id, folder)}, and no pack is read here. Packs are read for a diagram in a workspace: work against a server or with "--dir".`,
  none: (id: string, folder: string) => `${FORM(id, folder)}, and no pack is read here. ${LISTED}`,
  away: (id: string, folder: string) => `${FORM(id, folder)}, and the workspace has no pack "${folder}". ${LISTED}`,
  unreadable: (id: string, folder: string) => `${FORM(id, folder)}, and the pack "${folder}" is there and is not read: the list of the packs says why. ${LISTED}`,
  read: (id: string, folder: string) => `${FORM(id, folder)}, and the pack "${folder}" is read and has no such shape. ${LISTED}`,
}

const inHarbour = (ops: unknown[], doc: ArchDocument = createDocument()) => applyOps(doc, ops, { packsOf: HARBOUR })
const shapes = (doc: ArchDocument): NodeItem[] => Object.values(doc.nodes)
const lines = (doc: ArchDocument): EdgeItem[] => Object.values(doc.edges)
/** What a batch is refused with, without the operation in front. */
function refusal(ops: unknown[], packsOf?: string, doc: ArchDocument = createDocument()): string {
  try {
    applyOps(doc, ops, packsOf === undefined ? {} : { packsOf })
  } catch (error) {
    return (error as Error).message.replace(/^ops\[\d+\] \([A-Za-z]+\): /, '')
  }
  return 'taken'
}
const nothingLaid = (): void => expect(EVERY.map((id) => conceptById(id))).toEqual([undefined, undefined, undefined])

let hand: (packs: readonly PackHanded[]) => void

beforeEach(() => {
  hand = keepShapesOfWorkspace(HARBOUR)
  hand([lighthouse(), cracked])
  takePackSetsHere(() => null)
  vi.clearAllMocks()
})

afterEach(() => takePackSetsHere(() => null))

describe('a batch that is asked for a workspace with a pack installed', () => {
  it('places a shape of the pack by its id with the outline, the size, the colours, the label and the data flow of its file', () => {
    const placed = shapes(inHarbour([{ op: 'addShape', concept: LAMP }]).doc)
    expect(placed).toHaveLength(1)
    expect(placed[0]).toMatchObject({ concept: LAMP, kind: 'cylinder', label: 'Lamp', size: { width: 150, depth: 90, height: 60 }, style: { fill: '#c9a227', stroke: '#4a3b0c' }, sim: { delay: 0.75 } })
    nothingLaid()
  })

  it('takes the id in updateShape, in the set of updateWhere and in wrapShapes', () => {
    const plain = inHarbour([{ op: 'addShape', label: 'Pier' }, { op: 'addShape', label: 'Quay' }, { op: 'addShape', label: 'Jetty' }]).doc
    const turned = inHarbour([{ op: 'updateShape', shape: 'Pier', concept: LAMP }, { op: 'updateWhere', shapes: { label: 'Quay' }, set: { concept: KEEPER } }], plain).doc
    expect(shapes(turned).map(({ label, concept }) => [label, concept])).toEqual([['Pier', LAMP], ['Quay', KEEPER], ['Jetty', undefined]])
    const wrapped = inHarbour([{ op: 'wrapShapes', shapes: ['Pier', 'Quay'], concept: FERRYMAN, label: 'Crossing' }], plain).doc
    expect(shapes(wrapped).find(({ label }) => label === 'Crossing')?.concept).toBe(FERRYMAN)
    nothingLaid()
  })

  it('joins two shapes that stay out of a run the same way in the batch that places them and in a second batch', () => {
    const place = [{ op: 'addShape', concept: KEEPER, label: 'Keeper' }, { op: 'addShape', concept: FERRYMAN, label: 'Ferryman' }]
    const join = [{ op: 'connect', from: 'Keeper', to: 'Ferryman' }]
    const blank = createDocument()
    const one = inHarbour([...place, ...join], blank).doc
    const two = inHarbour(join, inHarbour(place, blank).doc).doc
    expect(lines(two)).toHaveLength(1)
    expect(lines(two)).toEqual(lines(one))
    expect(shapes(two)).toEqual(shapes(one))
    nothingLaid()
  })

  it('takes such an id in a rule as written, for a shape of a pack that is laid and for one that is not', () => {
    const drawn = inHarbour([{ op: 'addShape', concept: LAMP }, { op: 'addShape', label: 'Pier' }]).doc
    const locked = inHarbour([{ op: 'updateWhere', shapes: { concept: [LAMP, 'x-atoll.reef'] }, set: { locked: true } }], drawn).doc
    expect(shapes(locked).map(({ label, locked: is }) => [label, is === true])).toEqual([['Lamp', true], ['Pier', false]])
    expect(shapes(applyOps(drawn, [{ op: 'updateWhere', shapes: { concept: LAMP }, set: { locked: true } }]).doc).map(({ locked: is }) => is === true)).toEqual([true, false])
  })
})

describe('an id that no shape is laid for', () => {
  it.each([
    ['a batch that is asked for no workspace: no pack is read here, and a workspace is what to work in', undefined, LAMP, SAYS.noneAlone(LAMP, 'lighthouse')],
    ['a batch of another workspace than the one that is kept: no pack is read here', '/srv/lagoon', LAMP, SAYS.none(LAMP, 'lighthouse')],
    ['a pack that is away', HARBOUR, 'x-atoll.reef', SAYS.away('x-atoll.reef', 'atoll')],
    ['a pack that is there and is not read', HARBOUR, 'x-wreck.mast', SAYS.unreadable('x-wreck.mast', 'wreck')],
    ['a pack that is read and has no such shape', HARBOUR, 'x-lighthouse.foghorn', SAYS.read('x-lighthouse.foghorn', 'lighthouse')],
  ])('is told in one sentence, through addShape, updateShape, the set of updateWhere and wrapShapes: %s', (_title, asker, id, sentence) => {
    const plain = applyOps(createDocument(), [{ op: 'addShape', label: 'Pier' }, { op: 'addShape', label: 'Quay' }]).doc
    expect(refusal([{ op: 'addShape', concept: id }], asker)).toBe(sentence)
    expect(refusal([{ op: 'updateShape', shape: 'Pier', concept: id }], asker, plain)).toBe(sentence)
    expect(refusal([{ op: 'updateWhere', shapes: { label: 'Pier' }, set: { concept: id } }], asker, plain)).toBe(sentence)
    expect(refusal([{ op: 'wrapShapes', shapes: ['Pier', 'Quay'], concept: id, label: 'Crossing' }], asker, plain)).toBe(sentence)
    nothingLaid()
  })

  it('is told that no pack is read here by a workspace whose folder was not looked at, and is placed once a look handed', () => {
    const handNow = keepShapesOfWorkspace(HARBOUR)
    expect(refusal([{ op: 'addShape', concept: LAMP }], HARBOUR)).toBe(SAYS.none(LAMP, 'lighthouse'))
    handNow([lighthouse()])
    expect(refusal([{ op: 'addShape', concept: LAMP }], HARBOUR)).toBe('taken')
  })

  it('is told the same after a look that threw, for the rest of that turn, and is placed by the batch after the next look', () => {
    const handNow = keepShapesOfWorkspace(HARBOUR)
    // A look reads once in a turn of the process: here the look of the first turn throws, and that of the second hands.
    let turn = 1
    let looked = 0
    takePackSetsHere(() => {
      if (looked === turn) return null
      looked = turn
      if (turn === 1) throw new Error('the look broke')
      handNow([lighthouse()])
      return null
    })
    expect(() => inHarbour([{ op: 'addShape', concept: LAMP }])).toThrow('the look broke')
    expect(refusal([{ op: 'addShape', concept: LAMP }], HARBOUR)).toBe(SAYS.none(LAMP, 'lighthouse'))
    turn = 2
    expect(refusal([{ op: 'addShape', concept: LAMP }], HARBOUR)).toBe('taken')
    nothingLaid()
  })

  it('offers no id, no name of a pack or of a shape and no word of a file in any of the sentences', () => {
    for (const said of [refusal([{ op: 'addShape', concept: 'x-lighthouse.foghorn' }], HARBOUR), refusal([{ op: 'addShape', concept: 'x-wreck.mast' }], HARBOUR)]) {
      for (const word of ['The lighthouse', 'Name of', 'Label of', 'lamp', 'keeper', 'Did you mean', 'install']) expect(said).not.toContain(word)
    }
  })
})

describe('what a batch leaves and costs', () => {
  it('answers a batch that names no such id on a drawing that holds none byte for byte as with no workspace, and asks the kept shapes nothing', () => {
    const ops = [{ op: 'addShape', concept: 'queue', label: 'Tide table' }, { op: 'addShape', label: 'Pier' }, { op: 'connect', from: 'Tide table', to: 'Pier' }, { op: 'layout' }]
    const blank = createDocument()
    expect(JSON.stringify(inHarbour(ops, blank))).toBe(JSON.stringify(applyOps(blank, ops)))
    expect(vi.mocked(packsNamedHere)).not.toHaveBeenCalled()
  })

  it('leaves nothing laid after a batch that is taken and after one that is refused at each of its operations in turn', () => {
    const ops = [{ op: 'addShape', concept: LAMP }, { op: 'addShape', concept: KEEPER, label: 'Keeper' }, { op: 'connect', from: 'Lamp', to: 'Keeper' }]
    inHarbour(ops)
    nothingLaid()
    for (let at = 0; at < ops.length; at++) {
      const broken = ops.map((op, nth) => (nth === at ? { ...op, tide: 'high' } : op))
      expect(refusal(broken, HARBOUR)).toContain('unknown field "tide"')
      nothingLaid()
    }
  })
})
