import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { forgetTilesOf, packArtwork, registerShapeTheme, themeArtId } from '../art/registry'
import { takePackSetsHere } from '../extend/icons/packSetsHere'
import { CONCEPTS, conceptById, createDocument, createNode, layCopiedConcepts } from '../model/defaults'
import type { ConceptSpec } from '../model/defaults'
import { layCopiedRuns, nodeFactoryDefaults } from '../model/factory'
import type { ArchDocument, EdgeItem, NodeItem } from '../model/types'
import { conceptOfReadShape, copiedShapeName } from '../packs/concept'
import { copiedShapeId } from '../packs/id'
import { keepShapesOfWorkspace, packsHere } from '../packs/shapesHere'
import type { PackHanded } from '../packs/shapesHere'
import { applyOps } from './ops'
import { withPackShapesLaid } from './packsForBatch'
import { readPack, readShape } from './testing/laidPacksKit'

/** The folder of the workspace that the rows name and ask for. */
const YARD = '/srv/yard'

/**
 * A batch run with the shapes of installed packs laid: what it names or its drawing holds stands for the length
 * of the run, from what the last look handed, and afterwards everything is as it stood.
 */

const BELLOWS = copiedShapeId('smithy', 'bellows')!
const TONGS = copiedShapeId('smithy', 'tongs')!
const ANVIL = copiedShapeId('smithy', 'anvil')!
const CHURN = copiedShapeId('dairy', 'churn')!

const bellows = () => readShape('bellows', { kind: 'cylinder', glyph: 'brain', size: { width: 150, depth: 90, height: 40 }, style: { fill: '#7a2d6b', stroke: '#3d2b12' }, sim: { delay: 0.5 }, run: { takes: 45 } })
const anvil = () => readShape('anvil', { kind: 'cylinder', size: { width: 150, depth: 90, height: 40 }, style: { fill: '#7a2d6b', stroke: '#3d2b12' }, sim: { delay: 0.5 } })
const smithy = (): PackHanded => readPack('smithy', 'Smithy tools', bellows(), readShape('tongs'), anvil())
const dairy = (): PackHanded => readPack('dairy', 'Dairy', readShape('churn', { glyph: 'cpu' }))

const blank = (): ArchDocument => createDocument()
/** A drawing that holds one shape that names this concept, whether the concept is laid or not. */
function holding(concept: string): ArchDocument {
  const doc = blank()
  const node: NodeItem = { ...createNode({ layerId: doc.layers[0].id, label: 'Stands already' }), concept }
  return { ...doc, nodes: { [node.id]: node } }
}
/** The shapes and the connectors of a drawing without what is made up anew for each: their ids and the id of their layer. */
const shapes = (doc: ArchDocument): NodeItem[] => Object.values(doc.nodes).map((node) => ({ ...node, id: '', layerId: '' }))
const lines = (doc: ArchDocument): EdgeItem[] => Object.values(doc.edges).map((edge) => ({ ...edge, id: '', from: '', to: '' }))
/** How long one piece of work takes at a shape of this concept, as a run reads it. */
function takes(concept: string): number {
  const doc = holding(concept)
  return nodeFactoryDefaults(doc, Object.values(doc.nodes)[0]).takes
}
/** What stands of a concept at this moment: the concept, what a run reads of it, and its tile in the row's theme. */
const SLATE = { id: 'row-batch-slate', name: 'Slate', description: 'Made up for a row.' }
const tile = (concept: string) => packArtwork(themeArtId(SLATE.id, concept) ?? `${SLATE.id}/${concept}`)
const standing = (concept: string) => ({ concept: conceptById(concept), takes: takes(concept), tile: tile(concept) })

let hand: (packs: readonly PackHanded[]) => void
let givenBack: () => void

beforeEach(() => {
  hand = keepShapesOfWorkspace(YARD)
  givenBack = registerShapeTheme(SLATE, {})
})

afterEach(() => {
  layCopiedConcepts([])
  layCopiedRuns(new Map())
  forgetTilesOf([BELLOWS, TONGS, CHURN])
  givenBack()
})

describe('a batch run with the shapes of installed packs laid', () => {
  it('lays the shape that an operation names for the length of the run, and answers what the run answers', () => {
    hand([smithy(), dairy()])
    const answer = withPackShapesLaid(YARD, blank(), [{ op: 'addShape', concept: BELLOWS }], () => ({ name: conceptById(BELLOWS)?.name, other: conceptById(TONGS), dairy: conceptById(CHURN) }))
    expect(answer).toEqual({ name: copiedShapeName('Name of bellows', 'Smithy tools'), other: undefined, dairy: undefined })
    expect(conceptById(BELLOWS)).toBeUndefined()
  })

  it('finds an id at any depth of the operations, and the concept of a shape of any diagram of the drawing', () => {
    hand([smithy(), dairy()])
    const deep = [{ op: 'updateWhere', shapes: { any: [{ label: 'A' }, { concept: TONGS }] } }]
    const laid = withPackShapesLaid(YARD, holding(CHURN), deep, () => [BELLOWS, TONGS, CHURN].map((id) => conceptById(id) !== undefined))
    expect(laid).toEqual([false, true, true])
  })

  it('finds what a shape was before a turn of notation, so that the turn back lays it', () => {
    hand([smithy()])
    const turned = holding(TONGS)
    for (const node of Object.values(turned.nodes)) Object.assign(node, { concept: 'c4-container', was: TONGS })
    expect(withPackShapesLaid(YARD, turned, [{ op: 'setNotation', to: 'none' }], () => conceptById(TONGS) !== undefined)).toBe(true)
  })

  it('places the shapes as a batch does where the same concepts are laid by hand: the outline, the size, the colours, the label and the data flow of the file', () => {
    hand([smithy()])
    const ops = [{ op: 'addShape', concept: BELLOWS }, { op: 'addShape', concept: ANVIL }]
    const through = withPackShapesLaid(YARD, blank(), ops, () => applyOps(blank(), ops))
    layCopiedConcepts([conceptOfReadShape('smithy', 'bellows', bellows(), 'Smithy tools')!.concept, conceptOfReadShape('smithy', 'anvil', anvil(), 'Smithy tools')!.concept])
    const byHand = applyOps(blank(), ops)
    expect(shapes(through.doc)).toEqual(shapes(byHand.doc))
    const placed = shapes(through.doc).find((node) => node.concept === ANVIL)
    expect(placed).toMatchObject({ kind: 'cylinder', label: 'Label of anvil', size: { width: 150, depth: 90, height: 40 }, style: { fill: '#7a2d6b', stroke: '#3d2b12' }, sim: { delay: 0.5 } })
  })

  it('reads the run row of a laid shape during the run and not after it', () => {
    hand([smithy()])
    const unlaid = takes(BELLOWS)
    expect(withPackShapesLaid(YARD, blank(), [BELLOWS], () => takes(BELLOWS))).toBe(45)
    expect(takes(BELLOWS)).toBe(unlaid)
  })

  it('leaves nothing laid after a run that throws, and passes the throw on unchanged', () => {
    hand([smithy(), dairy()])
    const before = [BELLOWS, CHURN].map(standing)
    const thrown = new Error('made up')
    let during: unknown
    const run = (): never => {
      during = [BELLOWS, CHURN].map(standing)
      throw thrown
    }
    let caught: unknown
    try {
      withPackShapesLaid(YARD, holding(CHURN), [{ concept: BELLOWS }], run)
    } catch (error) {
      caught = error
    }
    expect(caught).toBe(thrown)
    expect(during).not.toEqual(before)
    expect([BELLOWS, CHURN].map(standing)).toEqual(before)
    expect([BELLOWS, CHURN].map((id) => conceptById(id))).toEqual([undefined, undefined])
  })

  it('asks the pictures anew for a shape that was asked before it was laid', () => {
    hand([smithy()])
    expect(tile(BELLOWS), 'asked while it is not laid: no tile, and that answer is kept').toBeNull()
    expect(withPackShapesLaid(YARD, blank(), [BELLOWS], () => tile(BELLOWS))).not.toBeNull()
    expect(tile(BELLOWS)).toBeNull()
  })

  it('puts back, after a run inside a run, what the outer run laid', () => {
    hand([smithy(), dairy()])
    withPackShapesLaid(YARD, blank(), [BELLOWS], () => {
      const outer = conceptById(BELLOWS)
      const inner = withPackShapesLaid(YARD, blank(), [CHURN], () => [conceptById(BELLOWS), conceptById(CHURN)?.id])
      expect(inner).toEqual([outer, CHURN])
      expect(inner[0]).toBe(outer)
      expect(conceptById(BELLOWS)).toBe(outer)
      expect(conceptById(CHURN)).toBeUndefined()
    })
    expect(conceptById(BELLOWS)).toBeUndefined()
  })
})

describe('what stood before a batch', () => {
  const byHand = (id: string, name: string): ConceptSpec => ({ ...conceptById('agent')!, id, name })

  it('stands during the run beside what the look handed, and afterwards as the very same objects', () => {
    hand([smithy()])
    const laidByHand = [byHand(CHURN, 'Churn by hand'), byHand(BELLOWS, 'Bellows by hand')]
    layCopiedConcepts(laidByHand)
    const rows = new Map([[BELLOWS, { takes: 7 }], [CHURN, { takes: 9 }]])
    layCopiedRuns(rows)
    const during = withPackShapesLaid(YARD, blank(), [BELLOWS], () => ({ churn: conceptById(CHURN), bellows: conceptById(BELLOWS)?.name, takes: [takes(CHURN), takes(BELLOWS)] }))
    expect(during.churn).toBe(laidByHand[0])
    expect(during.bellows, 'for an id that both say, the shape of the look').toBe(copiedShapeName('Name of bellows', 'Smithy tools'))
    expect(during.takes).toEqual([9, 45])
    expect(conceptById(CHURN)).toBe(laidByHand[0])
    expect(conceptById(BELLOWS)).toBe(laidByHand[1])
    expect(layCopiedConcepts(laidByHand)).toEqual(laidByHand)
    expect(layCopiedRuns(rows)).toBe(rows)
    expect([takes(CHURN), takes(BELLOWS)]).toEqual([9, 7])
  })

  it('gives way, for the run, to a shape of the look whose file says nothing of a run', () => {
    hand([smithy()])
    const ofTheLook = withPackShapesLaid(YARD, blank(), [TONGS], () => takes(TONGS))
    layCopiedConcepts([byHand(TONGS, 'Tongs by hand')])
    layCopiedRuns(new Map([[TONGS, { takes: 7 }]]))
    expect(ofTheLook).not.toBe(7)
    expect(withPackShapesLaid(YARD, blank(), [TONGS], () => takes(TONGS))).toBe(ofTheLook)
    expect(takes(TONGS)).toBe(7)
  })
})

describe('what a batch is laid, by how the packs stand', () => {
  const laidIn = (doc: ArchDocument, ops: unknown, ...ids: string[]): boolean[] => withPackShapesLaid(YARD, doc, ops, () => ids.map((id) => conceptById(id) !== undefined))

  it('lays nothing where a workspace is named and was not looked at yet', () => {
    expect(packsHere()).toEqual({ look: 'not-yet' })
    expect(laidIn(holding(BELLOWS), [BELLOWS], BELLOWS)).toEqual([false])
  })

  it('lays nothing of a pack that is away or unreadable, and nothing for an id that no file answers, and gives the drawing back untouched', () => {
    hand([smithy(), { folder: 'dairy', name: 'Dairy', stands: 'unreadable', shapes: [] }])
    const GONE = copiedShapeId('quarry', 'block')!
    const NO_FILE = copiedShapeId('smithy', 'hammer')!
    const drawing = [GONE, NO_FILE, CHURN].reduce((doc, concept) => ({ ...doc, nodes: { ...doc.nodes, ...holding(concept).nodes } }), blank())
    expect(laidIn(drawing, [], GONE, NO_FILE, CHURN)).toEqual([false, false, false])
    const through = withPackShapesLaid(YARD, drawing, [{ op: 'addShape', label: 'Beside them' }], () => applyOps(drawing, [{ op: 'addShape', label: 'Beside them' }]))
    for (const node of Object.values(drawing.nodes)) expect(through.doc.nodes[node.id]).toEqual(node)
  })

  it('lays the shapes of the workspace that was named last, and nothing of the one before', () => {
    hand([smithy()])
    const second = keepShapesOfWorkspace(YARD)
    expect(laidIn(blank(), [BELLOWS, CHURN], BELLOWS, CHURN), 'the second is not looked at yet').toEqual([false, false])
    second([dairy()])
    hand([smithy()])
    expect(laidIn(blank(), [BELLOWS, CHURN], BELLOWS, CHURN)).toEqual([false, true])
  })

  it('finds a pack and a shape by their names alone, whatever property of an object such a name is', () => {
    const [OWN, VALUE, HAS] = [copiedShapeId('constructor', 'constructor')!, copiedShapeId('tostring', 'valueof')!, copiedShapeId('hasownproperty', 'tostring')!]
    hand([smithy()])
    expect(laidIn(blank(), [OWN, VALUE, HAS], OWN, VALUE, HAS), 'no such pack is kept').toEqual([false, false, false])
    hand([readPack('constructor', 'constructor', readShape('constructor')), readPack('tostring', 'tostring', readShape('tostring'))])
    expect(laidIn(blank(), [OWN, VALUE, HAS], OWN, VALUE, HAS)).toEqual([true, false, false])
    expect(conceptById(OWN)).toBeUndefined()
  })

  it('takes a text of 113 letters as an id, the longest there is, and no longer one', () => {
    const [folder, file] = ['f'.repeat(30), 's'.repeat(80)]
    const LONGEST = copiedShapeId(folder, file)!
    expect(LONGEST).toHaveLength(113)
    expect([copiedShapeId(`${folder}f`, file), copiedShapeId(folder, `${file}s`)]).toEqual([null, null])
    hand([readPack(folder, 'Long', readShape(file))])
    expect(laidIn(blank(), [LONGEST, `${LONGEST}s`], LONGEST)).toEqual([true])
  })
})

describe('the name of a laid shape, and what an answer holds of a pack', () => {
  const nameIn = (id: string): string | undefined => withPackShapesLaid(YARD, blank(), [id], () => conceptById(id)?.name)

  it("joins the shape's own name and the name that the look says of the pack: its own, its folder's, the same for two packs, and whole at any length", () => {
    const LONG = 'A name as long as the list lets it be '.repeat(3).trim()
    hand([smithy(), readPack('dairy', 'dairy', readShape('churn')), readPack('forge', 'Smithy tools', readShape('anvil')), readPack('long', LONG, readShape('rod'))])
    expect(nameIn(BELLOWS)).toBe(copiedShapeName('Name of bellows', 'Smithy tools'))
    expect(nameIn(CHURN)).toBe(copiedShapeName('Name of churn', 'dairy'))
    expect(nameIn(copiedShapeId('forge', 'anvil')!)).toBe(copiedShapeName('Name of anvil', 'Smithy tools'))
    expect(nameIn(copiedShapeId('long', 'rod')!)).toBe(copiedShapeName('Name of rod', LONG))
  })

  it("holds, in the answer of a batch, the id and the label of the shape and neither its pack's name nor its own name or hint", () => {
    hand([smithy()])
    const ops = [{ op: 'addShape', concept: BELLOWS }, { op: 'addShape', concept: TONGS, label: 'Grip' }, { op: 'connect', from: 'Label of bellows', to: 'Grip' }]
    const answer = JSON.stringify(withPackShapesLaid(YARD, blank(), ops, () => applyOps(blank(), ops)))
    expect(answer).toContain(BELLOWS)
    expect(answer).toContain('Label of bellows')
    for (const word of ['Smithy tools', 'Name of bellows', 'Hint of bellows', 'Name of tongs', 'Hint of tongs']) expect(answer, word).not.toContain(word)
  })

  it('answers the same for a label that reads as an id, with the shape laid for the batch', () => {
    const ops = [{ op: 'addShape', label: BELLOWS }]
    const bare = shapes(applyOps(blank(), ops).doc)
    hand([smithy()])
    let laid = false
    const through = withPackShapesLaid(YARD, blank(), ops, () => {
      laid = conceptById(BELLOWS) !== undefined
      return applyOps(blank(), ops)
    })
    expect(laid).toBe(true)
    expect(shapes(through.doc)).toEqual(bare)
  })
})

describe('the same drawing by one batch and by two', () => {
  it('joins two shapes of a pack that stay out of a run the same way in the batch that places them and in a later one', () => {
    hand([readPack('lobby', 'Lobby', readShape('bench', { run: { role: 'none' } }), readShape('plant', { run: { role: 'none' } }))])
    const place = [{ op: 'addShape', concept: copiedShapeId('lobby', 'bench'), label: 'Bench' }, { op: 'addShape', concept: copiedShapeId('lobby', 'plant'), label: 'Plant' }]
    const join = [{ op: 'connect', from: 'Bench', to: 'Plant' }]
    const one = withPackShapesLaid(YARD, blank(), [...place, ...join], () => applyOps(blank(), [...place, ...join])).doc
    const placed = withPackShapesLaid(YARD, blank(), place, () => applyOps(blank(), place)).doc
    const two = withPackShapesLaid(YARD, placed, join, () => applyOps(placed, join)).doc
    expect(lines(two)).toHaveLength(1)
    expect(lines(two)).toEqual(lines(one))
    expect(shapes(two)).toEqual(shapes(one))
  })
})

describe('what is kept of the packs, after a batch', () => {
  it('is what was handed, whatever the batch changed, and no object of a laid shape is one of the kept or of the app', () => {
    const ofTheApp = CONCEPTS.find((concept) => concept.size !== undefined && concept.sim !== undefined)!
    const sizeOfTheApp = structuredClone(ofTheApp.size)
    const handed = (): PackHanded => readPack('smithy', 'Smithy tools', readShape('bellows', { like: ofTheApp.id, size: ofTheApp.size, sim: ofTheApp.sim, style: { fill: '#7a2d6b' } }))
    const given = handed()
    hand([given])
    const ops = [
      { op: 'addShape', concept: BELLOWS, label: 'First' },
      { op: 'updateShape', shape: 'First', label: 'Changed', kind: 'diamond', size: { width: 333, depth: 222, height: 111 }, style: { fill: '#123456', stroke: '#654321', opacity: 0.5 }, locked: true },
    ]
    const batch = (): string => {
      const result = withPackShapesLaid(YARD, blank(), ops, () => {
        const laid = conceptById(BELLOWS)!
        expect(laid.size).not.toBe(ofTheApp.size)
        expect(laid.size).not.toBe(given.shapes[0].shape.size)
        expect(laid.style).not.toBe(given.shapes[0].shape.style)
        Object.assign(laid.size as object, { width: 1 })
        Object.assign(laid.style as object, { fill: '#000000' })
        return applyOps(blank(), ops)
      })
      return JSON.stringify(shapes(result.doc))
    }
    const first = batch()
    expect(packsHere()).toEqual({ look: 'made', packs: new Map([['smithy', handed()]]) })
    expect(ofTheApp.size).toEqual(sizeOfTheApp)
    expect(batch()).toBe(first)
  })
})

describe('a look at the packs that throws', () => {
  afterEach(() => takePackSetsHere(() => null))

  it('passes its throw on with nothing laid, leaves the shapes of the look before for the turn, and the next look sets it right', () => {
    const turn = { stands: [smithy()], looked: false, breaks: false }
    takePackSetsHere(() => {
      if (turn.looked) return null
      turn.looked = true
      if (turn.breaks) throw new Error('the look broke')
      hand(turn.stands)
      return []
    })
    const nextTurn = (): void => void (turn.looked = false)
    const laid = (): boolean[] => withPackShapesLaid(YARD, blank(), [BELLOWS, CHURN], () => [BELLOWS, CHURN].map((id) => conceptById(id) !== undefined))
    const byHand: ConceptSpec = { ...conceptById('agent')!, id: TONGS, name: 'Tongs by hand' }
    layCopiedConcepts([byHand])

    expect(laid()).toEqual([true, false])
    nextTurn()
    Object.assign(turn, { stands: [dairy()], breaks: true })
    let ran = false
    expect(() => withPackShapesLaid(YARD, blank(), [BELLOWS, CHURN], () => void (ran = true))).toThrow('the look broke')
    expect(ran).toBe(false)
    expect([conceptById(BELLOWS), conceptById(CHURN)]).toEqual([undefined, undefined])
    expect(conceptById(TONGS)).toBe(byHand)
    expect(laid(), 'a later batch of the same turn: the look before').toEqual([true, false])
    nextTurn()
    turn.breaks = false
    expect(laid(), 'the look of the next turn').toEqual([false, true])
  })
})

describe('operations that are no plain data', () => {
  const runs = (ops: unknown): string => withPackShapesLaid(YARD, blank(), ops, () => 'ran')

  it('end without a throw: a function, a date, a map, a ring of objects, a getter that throws and a proxy that refuses to be read', () => {
    hand([smithy()])
    const ring: Record<string, unknown> = { op: 'addShape' }
    ring.self = ring
    ring.list = [ring, [ring]]
    const throwing = Object.defineProperty({}, 'concept', { enumerable: true, get: () => { throw new Error('no reading') } })
    const refusing = new Proxy([], { ownKeys: () => { throw new Error('no keys') }, getPrototypeOf: () => { throw new Error('no kind') } })
    const { proxy: revoked, revoke } = Proxy.revocable({}, {})
    revoke()
    for (const ops of [undefined, null, 7, 'text', () => BELLOWS, new Date(0), new Map([[BELLOWS, BELLOWS]]), ring, [throwing], [refusing], [revoked], Symbol('s'), 10n]) expect(runs(ops)).toBe('ran')
  })

  it('end without a throw: a nesting of 100,000 and a list that says a length it does not hold', () => {
    hand([smithy()])
    let nested: unknown = BELLOWS
    for (let depth = 0; depth < 100_000; depth++) nested = depth % 2 ? [nested] : { inner: nested }
    expect(withPackShapesLaid(YARD, blank(), nested, () => conceptById(BELLOWS) !== undefined)).toBe(true)
    const sparse: unknown[] = []
    sparse.length = 4_294_967_295
    sparse[4_000_000_000] = BELLOWS
    expect(withPackShapesLaid(YARD, blank(), [sparse, { length: 3, 0: TONGS }], () => [BELLOWS, TONGS].map((id) => conceptById(id) !== undefined))).toEqual([true, true])
  })
})

describe('the type of a run', () => {
  it('refuses a run that answers a promise: a run is not awaited', () => {
    // @ts-expect-error A run that answers a promise is refused by the type.
    const awaited = (): unknown => withPackShapesLaid(YARD, blank(), [], async () => 1)
    // @ts-expect-error So is a run that answers a promise at times.
    const awaitedAtTimes = (): unknown => withPackShapesLaid(YARD, blank(), [], (): number | Promise<number> => 1)
    const plain = (): number => withPackShapesLaid(YARD, blank(), [], () => 1)
    expect([typeof awaited, typeof awaitedAtTimes, plain()]).toEqual(['function', 'function', 1])
  })
})
