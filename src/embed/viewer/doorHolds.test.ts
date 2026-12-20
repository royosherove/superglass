import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createDocument } from '../../model/defaults'
import { holdReadOnly, useDoc } from '../../store/docStore'

/**
 * Every way a change enters the document store, each as one call. With the drawing held read only none of them
 * moves the revision, the document, the history or the mark of unsaved changes; let go, each of them moves the
 * revision, which is what makes it a way in.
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

describe('the drawing held read only', () => {
  beforeEach(() => {
    // A drawing with a step to take back, a step to take again and room under its upper layer, so that every way moves something.
    const store = useDoc.getState()
    store.setDocument(createDocument('A drawing'))
    store.addLayer()
    store.renameDocument('First name')
    store.renameDocument('Second name')
    store.undo()
    store.setLayerGap(upperLayer(), 20)
  })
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
