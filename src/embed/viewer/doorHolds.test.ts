import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createDocument } from '../../model/defaults'
import type { ArchDocument } from '../../model/types'
import { serializeDocument } from '../../model/validate'
import { holdReadOnly, useDoc } from '../../store/docStore'
import { drawingOfTwoLevels, IN_THE_MILL, IN_THE_SIEVE, MILL, SACKS, SIEVE } from './insideTestkit'

/**
 * Every way a change enters the document store, each as one call. With the drawing held read only none of them
 * moves the revision, the document, the history or the mark of unsaved changes; let go, each of them moves the
 * revision, which is what makes it a way in.
 *
 * The drawing does not change; the place in it may. Going into the diagram inside a shape and out of it are
 * no ways in: they pass while the drawing is held, the file of the drawing is the same after any number of
 * them, and at every place each way in is refused as at the top.
 */
const WAYS_IN: Record<string, () => void> = {
  'a step': () => useDoc.getState().apply((d) => void (d.name = 'Another name')),
  'a step that keeps no history': () => useDoc.getState().apply((d) => void (d.name = 'Another name'), { history: false }),
  'a bracket that is committed': () => {
    const store = useDoc.getState()
    store.begin()
    store.apply((d) => void (d.name = 'Another name'))
    store.commit()
  },
  'a bracket that is cancelled': () => {
    const store = useDoc.getState()
    store.begin()
    store.apply((d) => void (d.name = 'Another name'))
    store.cancel()
  },
  'a step back': () => useDoc.getState().undo(),
  'a step forward': () => useDoc.getState().redo(),
  'another document': () => useDoc.getState().setDocument(createDocument('Another drawing')),
  'a new document': () => useDoc.getState().newDocument('Another drawing'),
  'a new name': () => useDoc.getState().renameDocument('Another name'),
  'a new layer': () => void useDoc.getState().addLayer(),
  'room under a layer': () => useDoc.getState().setLayerGap(upperLayer(), 40),
  'no room under any layer': () => useDoc.getState().lowerAllLayers(),
  'the store set from outside': () => useDoc.setState((s) => ({ revision: s.revision + 1 })),
}

/** The layer that stands on another: room is laid under it. */
const upperLayer = () => useDoc.getState().doc.layers.at(-1)!.id

/** What a change would move. */
const held = () => {
  const { doc, revision, past, future, dirty } = useDoc.getState()
  return { doc, revision, past, future, dirty }
}

/** Lays a drawing with a step to take back, a step to take again and room under its upper layer, so that every way moves something. */
function laidWithSteps(doc: ArchDocument): void {
  const store = useDoc.getState()
  store.setDocument(doc)
  store.addLayer()
  store.renameDocument('First name')
  store.renameDocument('Second name')
  store.undo()
  store.setLayerGap(upperLayer(), 20)
}

describe('the drawing held read only', () => {
  beforeEach(() => laidWithSteps(createDocument('A drawing')))
  afterEach(() => holdReadOnly(false))

  it.each(Object.keys(WAYS_IN))('lets nothing in by %s', (way) => {
    holdReadOnly(true)
    const before = held()
    WAYS_IN[way]()
    const after = held()
    expect(after.revision).toBe(before.revision)
    expect(after.doc).toBe(before.doc)
    expect(after.past).toBe(before.past)
    expect(after.future).toBe(before.future)
    expect(after.dirty).toBe(before.dirty)
  })

  it.each(Object.keys(WAYS_IN))('and let go, %s is a way in', (way) => {
    const before = held().revision
    WAYS_IN[way]()
    expect(held().revision).toBeGreaterThan(before)
  })

  it('takes the next change once it is let go', () => {
    holdReadOnly(true)
    useDoc.getState().renameDocument('Refused')
    holdReadOnly(false)
    useDoc.getState().renameDocument('Taken')
    expect(useDoc.getState().doc.name).toBe('Taken')
  })
})

/** Where a reader stands in the made-up drawing of two levels, each with the moves that bring them there from the top. */
const PLACES: Record<string, () => void> = {
  'at the top': () => {},
  'inside a shape': () => void useDoc.getState().enterDiagram(MILL),
  'two levels in': () => {
    useDoc.getState().enterDiagram(MILL)
    useDoc.getState().enterDiagram(SIEVE)
  },
  'back at the top': () => {
    useDoc.getState().enterDiagram(MILL)
    useDoc.getState().exitDiagram()
  },
}

const openDiagram = () => useDoc.getState().doc.openDiagramId ?? null
/** The file of the drawing, as it would be written now. */
const file = () => serializeDocument(useDoc.getState().doc)

describe('the place in a drawing held read only', () => {
  beforeEach(() => {
    laidWithSteps(drawingOfTwoLevels())
    holdReadOnly(true)
  })
  afterEach(() => holdReadOnly(false))

  it('moves into the diagram inside a shape, one level a move, and out again', () => {
    const store = useDoc.getState()
    expect(store.enterDiagram(MILL)).toBe(true)
    expect(openDiagram()).toBe(IN_THE_MILL)
    expect(store.enterDiagram(SIEVE)).toBe(true)
    expect(openDiagram()).toBe(IN_THE_SIEVE)
    expect(store.exitDiagram()).toBe(SIEVE)
    expect(openDiagram()).toBe(IN_THE_MILL)
    expect(store.exitDiagram()).toBe(MILL)
    expect(openDiagram()).toBe(null)
  })

  it('writes the same file, to the byte, at every place and after ten moves in and out', () => {
    const store = useDoc.getState()
    const before = file()
    for (let round = 0; round < 5; round++) {
      for (const shape of [MILL, SIEVE]) {
        expect(store.enterDiagram(shape)).toBe(true)
        expect(file()).toBe(before)
      }
      for (let level = 0; level < 2; level++) {
        expect(store.exitDiagram()).not.toBe(null)
        expect(file()).toBe(before)
      }
    }
    expect(openDiagram()).toBe(null)
  })

  it('keeps the history and the mark of unsaved changes through the moves', () => {
    const { past, future, dirty } = held()
    PLACES['two levels in']()
    PLACES['back at the top']()
    expect(held()).toMatchObject({ past, future, dirty })
  })

  it('makes no diagram inside a shape that holds none', () => {
    const before = held()
    expect(useDoc.getState().createSubDiagram(SACKS)).toBe(null)
    expect(useDoc.getState().enterDiagram(SACKS)).toBe(false)
    expect(held()).toEqual(before)
  })

  it('takes nothing that a listener of the store brings while the place moves', () => {
    const before = file()
    const stop = useDoc.subscribe(() => useDoc.getState().renameDocument('Brought in answer'))
    PLACES['two levels in']()
    stop()
    expect(openDiagram()).toBe(IN_THE_SIEVE)
    expect(file()).toBe(before)
  })

  describe.each(Object.keys(PLACES))('%s', (place) => {
    it.each(Object.keys(WAYS_IN))('lets nothing in by %s', (way) => {
      PLACES[place]()
      const before = held()
      WAYS_IN[way]()
      expect(held()).toEqual(before)
      expect(held().doc).toBe(before.doc)
    })
  })
})
