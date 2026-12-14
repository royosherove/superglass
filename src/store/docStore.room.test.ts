import { describe, expect, it } from 'vitest'
import { createLayer } from '../model/defaults'
import { layerElevation } from '../model/layers'
import { asDrawn, GAP_MAX, sameDrawing, stageGapsOf } from '../model/stageGaps'
import { bringing, storeys } from '../model/testing/drawing'
import type { ArchDocument } from '../model/types'
import { serializeDocument } from '../model/validate'
import { beforeGesture, useDoc } from './docStore'

/*
 * The room under layers in the document store: once laid it stays on every document that is put on the stage
 * for the same diagram, whoever puts it, and with none laid every document goes on as the object it came as.
 * The drawing is three layers (low, mid, top) with a box on each (a, b, c); b opens a diagram whose layers have
 * the same ids.
 */

const s = () => useDoc.getState()
const drawn = storeys()
const other = storeys()
const RAISED = { mid: 120, top: 40 }

/** The room that counts under the layers of a document, as a plain record. */
const room = (doc: ArchDocument = s().doc): Record<string, number> => ({ ...stageGapsOf(doc) })
const rename = (label = 'A'): void => s().updateNode('a', { label })

/** Puts a drawing on the stage with no room: another document first, since the same one opened again would keep what was laid. */
function open(doc: ArchDocument = drawn): void {
  s().newDocument()
  s().setDocument(doc)
}
function raise(): void {
  s().setLayerGap('mid', RAISED.mid)
  s().setLayerGap('top', RAISED.top)
}

/** One place of the store that puts a document: what makes it ready, what puts, how often a listener hears of it, the room after. */
interface Place {
  name: string
  ready?: () => void
  put: () => void
  heard: number
  room: Record<string, number>
}

const PLACES: Place[] = [
  { name: 'an edit inside a gesture', ready: () => s().begin(), put: rename, heard: 1, room: RAISED },
  { name: 'an edit that is a step', put: rename, heard: 1, room: RAISED },
  {
    name: 'the end of a gesture that left a layer empty',
    ready: () => {
      s().begin()
      s().moveNodesToLayer(['c'], 'mid')
    },
    put: () => s().commit(),
    heard: 1,
    room: { mid: RAISED.mid },
  },
  {
    name: 'a gesture that is called off',
    ready: () => {
      s().begin()
      rename()
    },
    put: () => s().cancel(),
    heard: 2,
    room: RAISED,
  },
  { name: 'Undo', ready: rename, put: () => s().undo(), heard: 1, room: RAISED },
  {
    name: 'Redo',
    ready: () => {
      rename()
      s().undo()
    },
    put: () => s().redo(),
    heard: 1,
    room: RAISED,
  },
  { name: 'another document', put: () => s().setDocument(other), heard: 1, room: {} },
  { name: 'a diagram that is opened inside a shape', put: () => s().enterDiagram('b'), heard: 1, room: {} },
  { name: 'a diagram inside a shape that is left', ready: () => s().enterDiagram('b'), put: () => s().exitDiagram(), heard: 1, room: {} },
  { name: 'a stray diagram that is taken back', ready: () => s().createSubDiagram('a'), put: () => s().discardEmptySubDiagram('a'), heard: 2, room: RAISED },
]

/** Runs one place on the drawing, with room laid just before it puts or with none: every document a listener was shown, and what stands. */
function at(place: Place, raised: boolean): { shown: ArchDocument[]; stands: ArchDocument } {
  open()
  place.ready?.()
  if (raised) raise()
  const shown: ArchDocument[] = []
  const stop = useDoc.subscribe((state) => shown.push(state.doc))
  place.put()
  stop()
  return { shown, stands: s().doc }
}

/** The three ways in which `useDoc.setState` is handed a document. */
const FORMS: Array<{ name: string; put: (doc: ArchDocument) => void }> = [
  { name: 'an object', put: (doc) => useDoc.setState({ doc }) },
  { name: 'a function of the state', put: (doc) => useDoc.setState((state) => ({ doc, revision: state.revision + 1 })) },
  { name: 'the whole state in place of the old one', put: (doc) => useDoc.setState({ ...s(), doc }, true) },
]

/** What a document may bring where the room is kept, none of which the store takes for room. */
const BROUGHT: Array<[string, unknown]> = [
  ['a record that somebody made', { mid: 7, top: 9000, low: 300 }],
  ['a record that cannot be written in place', Object.freeze({ mid: 7 })],
  ['a record with a getter', { get mid() { return 500 } }],
  ['a Proxy that answers 500 for every layer', new Proxy({}, { getOwnPropertyDescriptor: () => ({ value: 500, writable: true, enumerable: true, configurable: true }) })],
  ['a Proxy that throws when it is read', new Proxy({}, { getPrototypeOf: () => { throw new Error('read') }, getOwnPropertyDescriptor: () => { throw new Error('read') } })],
  ['a text', 'mid'],
  ['a number that is not finite', Number.POSITIVE_INFINITY],
]

describe('with no room laid, the store hands on every document as it came', () => {
  it.each(PLACES)('$name shows a listener one document, which carries nothing where the room is kept', (place) => {
    const { shown, stands } = at(place, false)
    expect(shown).toHaveLength(place.heard)
    expect(shown.every((doc) => doc === stands)).toBe(true)
    expect(asDrawn(stands)).toBe(stands)
  })

  it('a gesture that is called off, Undo, Redo and another document put the very object', () => {
    open()
    const before = s().doc
    s().begin()
    rename()
    s().cancel()
    expect(s().doc).toBe(before)
    rename()
    const after = s().doc
    s().undo()
    expect(s().doc).toBe(before)
    s().redo()
    expect(s().doc).toBe(after)
    s().setDocument(other)
    expect(s().doc).toBe(other)
  })

  it.each(FORMS)('useDoc.setState with $name puts the very object', ({ put }) => {
    open()
    const coming = { ...s().doc, name: 'Edited' }
    put(coming)
    expect(s().doc).toBe(coming)
  })

  it.each(BROUGHT)('a document that brings %s goes on without it', (_name, brought) => {
    open()
    const coming = bringing({ ...s().doc, name: 'Brought' }, brought)
    useDoc.setState({ doc: coming })
    expect(sameDrawing(coming, s().doc)).toBe(true)
    expect(asDrawn(s().doc)).toBe(s().doc)
  })
})

describe('with room laid, every place of the store that puts a document', () => {
  it.each(PLACES)('$name shows a listener the room on every document, as often as with none', (place) => {
    const { shown } = at(place, true)
    expect(shown).toHaveLength(place.heard)
    expect(shown.map((doc) => room(doc))).toEqual(shown.map(() => place.room))
  })

  it.each(PLACES)('$name puts the drawing that it puts with none', (place) => {
    expect(asDrawn(at(place, true).stands)).toEqual(at(place, false).stands)
  })

  it.each(FORMS)('useDoc.setState with $name lays the room of now and hands on every other property as it came', ({ put }) => {
    open()
    raise()
    const coming = { ...asDrawn(s().doc), name: 'Edited' }
    put(coming)
    expect(room()).toEqual(RAISED)
    expect(sameDrawing(coming, s().doc)).toBe(true)
  })

  it('a change that names no document leaves the very document on the stage', () => {
    open()
    raise()
    const before = s().doc
    useDoc.setState({ dirty: true })
    expect(s().doc).toBe(before)
    expect(s().dirty).toBe(true)
  })

  it('a set made from inside a listener keeps the room too', () => {
    open()
    raise()
    const stop = useDoc.subscribe((state, prev) => {
      if (state.doc.name === 'First') useDoc.setState({ doc: { ...asDrawn(prev.doc), name: 'Second' } })
    })
    useDoc.setState({ doc: { ...asDrawn(s().doc), name: 'First' } })
    stop()
    expect(s().doc.name).toBe('Second')
    expect(room()).toEqual(RAISED)
  })
})

describe('the room is that of the stage, and a document brings none', () => {
  it.each(BROUGHT)('a document that brings %s gets the room of now', (_name, brought) => {
    open()
    raise()
    const coming = bringing({ ...asDrawn(s().doc), name: 'Brought' }, brought)
    useDoc.setState({ doc: coming })
    expect(room()).toEqual(RAISED)
    expect(sameDrawing(coming, s().doc)).toBe(true)
  })

  it('a copy of the stage that was written in place brings nothing of what was written', () => {
    open()
    raise()
    const coming = bringing({ ...s().doc }, { mid: 9, top: 9 })
    useDoc.setState({ doc: coming })
    expect(room()).toEqual(RAISED)
  })

  it('the document that goes on is frozen where the one that came was', () => {
    open()
    raise()
    useDoc.setState({ doc: { ...asDrawn(s().doc), name: 'Loose' } })
    expect(Object.isFrozen(s().doc)).toBe(false)
    useDoc.setState({ doc: Object.freeze({ ...asDrawn(s().doc), name: 'Frozen' }) })
    expect(Object.isFrozen(s().doc)).toBe(true)
    expect(room()).toEqual(RAISED)
  })
})

describe('the room belongs to one diagram of one document', () => {
  it('a new document has none', () => {
    open()
    raise()
    s().newDocument('New')
    expect(room()).toEqual({})
  })

  it('a document with the same id that is opened again keeps it', () => {
    open()
    raise()
    s().setDocument({ ...drawn, name: 'Opened again' })
    expect(s().doc.name).toBe('Opened again')
    expect(room()).toEqual(RAISED)
  })

  it('a diagram inside a shape has none when it is opened, the one around it none when it is left, and none when it is opened again', () => {
    open()
    raise()
    s().enterDiagram('b')
    expect(room()).toEqual({})
    s().exitDiagram()
    expect(room()).toEqual({})
    s().enterDiagram('b')
    expect(room()).toEqual({})
  })

  it('room under a layer of one diagram never counts under the layer of that id in the other, either way round', () => {
    open()
    s().setLayerGap('mid', 120)
    s().enterDiagram('b')
    expect(room()).toEqual({})
    s().setLayerGap('top', 60)
    expect(room()).toEqual({ top: 60 })
    s().exitDiagram()
    expect(room()).toEqual({})
  })

  it('a step of Undo or Redo that brings back another open diagram has none', () => {
    open()
    s().enterDiagram('b')
    s().updateNode('in', { label: 'In' })
    s().exitDiagram()
    raise()
    s().undo()
    expect(s().doc.openDiagramId).toBe('g_in')
    expect(room()).toEqual({})
    s().setLayerGap('top', 60)
    s().redo()
    expect(s().doc.openDiagramId ?? null).toBeNull()
    expect(room()).toEqual({})
  })
})

describe('the very object where the room is the same', () => {
  it('an edit and its Undo with the room unchanged between them put the very document of before back, and Redo the one of after', () => {
    open()
    raise()
    const before = s().doc
    rename()
    const after = s().doc
    s().undo()
    expect(s().doc).toBe(before)
    s().redo()
    expect(s().doc).toBe(after)
  })

  it('a copy of the document on the stage, which carries its room, goes on as the object it is', () => {
    open()
    raise()
    const copy = { ...s().doc, name: 'Copy' }
    useDoc.setState({ doc: copy })
    expect(s().doc).toBe(copy)
    expect(room()).toEqual(RAISED)
  })

  it('such a copy with a layer less goes on as itself, and the layer has no room when it comes back', () => {
    open()
    raise()
    const copy = { ...s().doc, layers: s().doc.layers.slice(0, 2) }
    useDoc.setState({ doc: copy })
    expect(s().doc).toBe(copy)
    expect(room()).toEqual({ mid: 120 })
    useDoc.setState({ doc: { ...s().doc, layers: drawn.layers } })
    expect(room()).toEqual({ mid: 120 })
  })

  it('a gesture that is called off puts the very document of before back', () => {
    open()
    raise()
    const before = s().doc
    s().begin()
    rename()
    s().cancel()
    expect(s().doc).toBe(before)
  })

  it('the history holds the very documents that stood on the stage', () => {
    open()
    raise()
    const before = s().doc
    rename()
    expect(s().past.at(-1)).toBe(before)
    const after = s().doc
    s().undo()
    expect(s().future[0]).toBe(after)
    s().setLayerGap('top', 60)
    expect(s().future[0]).toBe(after)
    expect(room(after)).toEqual(RAISED)
  })

  it('a step of the history that carries other room goes on with the room of now, and the history keeps it as it was', () => {
    open()
    raise()
    const before = s().doc
    rename()
    s().setLayerGap('top', 60)
    s().undo()
    expect(s().doc).not.toBe(before)
    expect(sameDrawing(s().doc, before)).toBe(true)
    expect(room()).toEqual({ mid: 120, top: 60 })
    expect(room(before)).toEqual(RAISED)
  })
})

describe('the room is held to the layers of the stack at every set', () => {
  it('a layer that is removed loses its room, and Undo brings the layer back with none', () => {
    open()
    raise()
    s().removeLayer('top')
    expect(room()).toEqual({ mid: 120 })
    s().undo()
    expect(s().doc.layers.map((layer) => layer.id)).toEqual(['low', 'mid', 'top'])
    expect(room()).toEqual({ mid: 120 })
  })

  it('a layer that is merged away loses its room, and Undo brings it back with none', () => {
    open()
    raise()
    expect(s().mergeLayers(['mid', 'top'], 'mid')).toBe('mid')
    expect(room()).toEqual({ mid: 120 })
    s().undo()
    expect(room()).toEqual({ mid: 120 })
  })

  it('a layer that becomes the lowest has none, and none after', () => {
    open()
    raise()
    s().moveLayer('mid', 0)
    expect(room()).toEqual({ top: 40 })
    s().moveLayer('mid', 1)
    expect(s().doc.layers.map((layer) => layer.id)).toEqual(['low', 'mid', 'top'])
    expect(room()).toEqual({ top: 40 })
  })

  it('a reorder takes the room with the layer', () => {
    open()
    raise()
    s().moveLayer('top', 1)
    expect(s().doc.layers.map((layer) => layer.id)).toEqual(['low', 'top', 'mid'])
    expect(room()).toEqual(RAISED)
  })

  it('a new layer and a duplicate have none', () => {
    open()
    raise()
    s().addLayer()
    s().duplicateLayer('top')
    expect(s().doc.layers).toHaveLength(5)
    expect(room()).toEqual(RAISED)
  })

  it('a layer that an edit leaves empty goes with its room, and Undo brings it back with none', () => {
    open()
    raise()
    s().moveNodesToLayer(['c'], 'mid')
    expect(s().doc.layers.map((layer) => layer.id)).toEqual(['low', 'mid'])
    expect(room()).toEqual({ mid: 120 })
    s().undo()
    expect(s().doc.layers.map((layer) => layer.id)).toEqual(['low', 'mid', 'top'])
    expect(room()).toEqual({ mid: 120 })
  })

  it('the layers above come down by the room that went', () => {
    open()
    raise()
    const over = (): number => layerElevation(s().doc, 'top') - layerElevation(asDrawn(s().doc), 'top')
    expect(over()).toBe(160)
    s().removeLayer('mid')
    expect(over()).toBe(40)
  })
})

/** How often a listener of the store is called while `act` runs. */
function heard(act: () => void): number {
  let calls = 0
  const stop = useDoc.subscribe(() => calls++)
  act()
  stop()
  return calls
}

describe('the three methods of the room', () => {
  it('layerGaps says the room of now by the layer, with no entry for a layer that has none, and cannot be written in place', () => {
    open()
    expect({ ...s().layerGaps() }).toEqual({})
    s().setLayerGap('top', 40)
    expect({ ...s().layerGaps() }).toEqual({ top: 40 })
    expect(Object.isFrozen(s().layerGaps())).toBe(true)
  })

  it.each([
    ['0', 0],
    ['a number under 0', -5],
    ['a number that is no number', Number.NaN],
    ['a number without end', Number.POSITIVE_INFINITY],
  ])('setLayerGap with %s takes the room of that layer away', (_name, gap) => {
    open()
    raise()
    s().setLayerGap('mid', gap)
    expect(room()).toEqual({ top: 40 })
  })

  it('setLayerGap over the most room lays the most', () => {
    open()
    s().setLayerGap('mid', GAP_MAX * 2)
    expect(room()).toEqual({ mid: GAP_MAX })
  })

  it.each(['low', 'nowhere', '__proto__', 'constructor'])('setLayerGap under the lowest layer or an id that is no layer (%s) sets nothing', (id) => {
    open()
    raise()
    expect(heard(() => s().setLayerGap(id, 80))).toBe(0)
    expect(room()).toEqual(RAISED)
  })

  it('setLayerGap lays room under a layer whose id is a word of the language', () => {
    open({ ...other, layers: [other.layers[0], createLayer('Made', 1, 'constructor'), createLayer('Proto', 2, '__proto__')] })
    s().setLayerGap('constructor', 30)
    s().setLayerGap('__proto__', 50)
    expect(Object.entries(s().layerGaps())).toEqual([
      ['constructor', 30],
      ['__proto__', 50],
    ])
  })

  it('lowerAllLayers leaves none', () => {
    open()
    raise()
    s().lowerAllLayers()
    expect(room()).toEqual({})
    expect(asDrawn(s().doc)).toBe(s().doc)
  })

  it.each([
    ['setLayerGap', () => s().setLayerGap('mid', 300)],
    ['lowerAllLayers', () => s().lowerAllLayers()],
  ])('%s is no step of Undo and no unsaved mark, saved or unsaved, and counts one change', (_name, act) => {
    open()
    rename()
    s().undo()
    raise()
    for (const unsaved of [false, true]) {
      useDoc.setState({ dirty: unsaved })
      raise()
      const { past, future, revision, doc } = s()
      expect(heard(act)).toBe(1)
      expect(s().past).toBe(past)
      expect(s().future).toBe(future)
      expect(s().dirty).toBe(unsaved)
      expect(s().revision).toBe(revision + 1)
      expect(sameDrawing(s().doc, doc)).toBe(true)
    }
  })

  it.each([
    ['the same figure again', () => s().setLayerGap('mid', 120)],
    ['a figure over the most a second time', () => s().setLayerGap('top', GAP_MAX + 1)],
    ['0 under a layer that has none', () => s().setLayerGap('up', 0)],
  ])('where nothing would change nothing is set: %s', (_name, act) => {
    open({ ...other, layers: [...other.layers, createLayer('Up', 3, 'up')] })
    s().setLayerGap('mid', 120)
    s().setLayerGap('top', GAP_MAX + 1)
    const before = s().doc
    expect(heard(act)).toBe(0)
    expect(s().doc).toBe(before)
  })

  it('where nothing would change nothing is set: all down with none laid', () => {
    open()
    const before = s().doc
    expect(heard(() => s().lowerAllLayers())).toBe(0)
    expect(s().doc).toBe(before)
  })
})

describe('the room inside a gesture that is open', () => {
  it('a gesture in which nothing but the room changed ends with no step and no mark', () => {
    open()
    s().begin()
    s().setLayerGap('mid', 120)
    s().lowerAllLayers()
    s().setLayerGap('top', 40)
    expect(heard(() => s().commit())).toBe(0)
    expect([s().past.length, s().dirty, s().inGesture()]).toEqual([0, false, false])
    expect(room()).toEqual({ top: 40 })
  })

  it('a gesture in which nothing but the room changed and that is called off sets nothing and keeps the room of now', () => {
    open()
    s().begin()
    s().setLayerGap('mid', 120)
    expect(heard(() => s().cancel())).toBe(0)
    expect(room()).toEqual({ mid: 120 })
  })

  it.each([false, true])('a gesture that is called off puts back the drawing of its base with the room of now, and the unsaved mark as it was (%s)', (unsaved) => {
    open()
    useDoc.setState({ dirty: unsaved })
    const before = s().doc
    s().begin()
    rename()
    s().setLayerGap('mid', 120)
    s().cancel()
    expect(sameDrawing(s().doc, before)).toBe(true)
    expect(room()).toEqual({ mid: 120 })
    expect([s().past.length, s().dirty]).toEqual([0, unsaved])
  })

  it('a gesture that changed the drawing is one step, and its Undo keeps the room of now', () => {
    open()
    const before = s().doc
    s().begin()
    rename()
    s().setLayerGap('mid', 120)
    rename('B')
    s().commit()
    expect(s().past).toHaveLength(1)
    s().undo()
    expect(sameDrawing(s().doc, before)).toBe(true)
    expect(room()).toEqual({ mid: 120 })
    s().redo()
    expect(s().doc.nodes.a.label).toBe('B')
    expect(room()).toEqual({ mid: 120 })
  })

  it('is known by the document as it stood when it began, which room laid since goes with while nothing else has changed; with none open there is no such document', () => {
    open()
    expect(beforeGesture()).toBeNull()
    const before = s().doc
    s().begin()
    expect(beforeGesture()).toBe(before)
    s().setLayerGap('mid', 120)
    expect([beforeGesture() === s().doc, room(beforeGesture()!)]).toEqual([true, { mid: 120 }])
    rename()
    s().setLayerGap('top', 40)
    expect([sameDrawing(beforeGesture()!, before), beforeGesture() === s().doc]).toEqual([true, false])
    s().cancel()
    expect(beforeGesture()).toBeNull()
  })

  it('a gesture that is given another base goes on from the document that went on the stage for it', () => {
    open()
    raise()
    s().begin()
    const target = { ...asDrawn(s().doc), name: 'Arrived' }
    s().rebaseGesture(target)
    useDoc.setState({ doc: target })
    expect(s().doc).not.toBe(target)
    s().commit()
    expect(s().past).toHaveLength(0)
  })
})

describe('the room never leaves the page', () => {
  it('what is written of the document of the store is to the byte what is written with none laid', () => {
    open()
    rename()
    const bare = { text: serializeDocument(s().doc), json: JSON.stringify(s().doc) }
    raise()
    rename('B')
    s().undo()
    expect(room()).toEqual(RAISED)
    expect({ text: serializeDocument(s().doc), json: JSON.stringify(s().doc) }).toEqual(bare)
  })

  it('a document of the history is written with none', () => {
    open()
    raise()
    rename()
    const step = s().past[0]
    expect(room(step)).toEqual(RAISED)
    expect(serializeDocument(step)).toBe(serializeDocument(asDrawn(step)))
    expect(JSON.stringify(step)).toBe(JSON.stringify(asDrawn(step)))
    expect(room(structuredClone(step))).toEqual({})
  })
})

describe('a stage that code left with no document', () => {
  const NONE = null as unknown as ArchDocument
  const brings = (): ArchDocument => bringing(storeys(), { mid: 9, top: 9 })

  it('takes the next document, from setDocument and from a set, as it is drawn: what it brings is not read, and room is laid again', () => {
    open()
    raise()
    useDoc.setState({ doc: NONE })
    s().setDocument(brings())
    expect([Object.keys(s().doc.nodes), room()]).toEqual([['a', 'b', 'c'], {}])
    useDoc.setState({ doc: NONE })
    useDoc.setState({ doc: brings() })
    expect([Object.keys(s().doc.nodes), room()]).toEqual([['a', 'b', 'c'], {}])
    raise()
    expect(room()).toEqual(RAISED)
  })
})
