import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument, createLayer, createNode } from '../../model/defaults'
import type { ArchDocument } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { startStoreSync } from '../../store/sync'
import { useUI } from '../../store/uiStore'
import { isTicked, noteShownAlone, setTick, tickAll, tickedIds, tickNone, tickRunTo, ticksByClick, toggleTick, useTicks } from './ticks'

/** The keyboard in front of the person, as a row says it. */
const platform = vi.hoisted(() => ({ mac: false }))
vi.mock('../../commands/registry', async (original) => ({
  ...(await original<typeof import('../../commands/registry')>()),
  get IS_MAC() {
    return platform.mac
  },
}))

/** Stack bottom → top: a, b, c, d, e. A shape on b, which can be exploded into a diagram of its own. */
function sample(): ArchDocument {
  const doc = createDocument('Test')
  doc.layers = ['a', 'b', 'c', 'd', 'e'].map((id, i) => createLayer(id.toUpperCase(), i, id))
  doc.groundLayerId = 'a'
  const node = createNode({ id: 'n', layerId: 'b' })
  doc.nodes[node.id] = node
  return doc
}

const doc = () => useDoc.getState()
const ticks = () => useTicks.getState()

let stopSync = () => {}

beforeEach(() => {
  doc().setDocument(sample())
  useUI.setState({ activeLayerId: 'a', selection: { nodeIds: [], edgeIds: [] }, soloRestore: null, focusLayerIds: [] })
  stopSync = startStoreSync()
})

afterEach(() => {
  stopSync()
  platform.mac = false
})

describe('ticking layers', () => {
  it('starts with nothing ticked in a document that has just been opened', () => {
    setTick('b', true)
    doc().setDocument(sample())
    expect(ticks()).toEqual({ ids: [], last: null, alone: null })
  })

  it('ticks a layer and unticks it, and knows no layer that is not there', () => {
    toggleTick('c')
    expect(isTicked('c')).toBe(true)
    toggleTick('a')
    expect(ticks().ids).toEqual(['c', 'a'])
    // Whatever order they were ticked in, they are worked on bottom to top.
    expect(tickedIds()).toEqual(['a', 'c'])
    toggleTick('c')
    expect(ticks().ids).toEqual(['a'])
    setTick('gone', true)
    expect(ticks().ids).toEqual(['a'])
  })

  it('changes nothing in the document or its history, and nothing in the editor', () => {
    const before = doc().doc
    const steps = doc().past.length
    const ui = useUI.getState()
    toggleTick('b')
    tickRunTo('d')
    tickAll()
    tickNone()
    expect(doc().doc).toBe(before)
    expect(doc().past.length).toBe(steps)
    expect(useUI.getState()).toBe(ui)
  })

  it('ticks every row from the one ticked last to the one Shift-clicked, either way, and only ever adds', () => {
    toggleTick('d')
    tickRunTo('b')
    expect(tickedIds()).toEqual(['b', 'c', 'd'])
    // The row clicked is where the next run starts.
    tickRunTo('a')
    expect(tickedIds()).toEqual(['a', 'b', 'c', 'd'])
    tickRunTo('e')
    expect(tickedIds()).toEqual(['a', 'b', 'c', 'd', 'e'])
  })

  it('runs from the active row when nothing was ticked last', () => {
    useUI.getState().setActiveLayer('b')
    tickRunTo('d')
    expect(tickedIds()).toEqual(['b', 'c', 'd'])
    // The row ticked last was unticked since: the run starts from the active row again.
    tickNone()
    toggleTick('e')
    toggleTick('e')
    tickRunTo('c')
    expect(tickedIds()).toEqual(['b', 'c'])
  })

  it('ticks all and none', () => {
    tickAll()
    expect(tickedIds()).toEqual(['a', 'b', 'c', 'd', 'e'])
    tickNone()
    expect(ticks().ids).toEqual([])
  })
})

describe('the ticks are kept valid', () => {
  it('lets go of a layer that is deleted, and does not tick it again when undo brings it back', () => {
    toggleTick('b')
    toggleTick('d')
    doc().removeLayer('d')
    expect(ticks().ids).toEqual(['b'])
    doc().undo()
    expect(doc().doc.layers.map((l) => l.id)).toContain('d')
    // Ticks are not part of undo.
    expect(ticks().ids).toEqual(['b'])
    doc().redo()
    expect(ticks().ids).toEqual(['b'])
  })

  it('lets go of the layers a merge takes away and keeps the one that stays', () => {
    tickAll()
    doc().mergeLayers(['a', 'b', 'c'])
    expect(tickedIds()).toEqual(['c', 'd', 'e'])
  })

  it('leaves the ticks alone when layers are renamed, hidden or reordered', () => {
    toggleTick('b')
    toggleTick('d')
    const before = ticks()
    doc().updateLayer('b', { name: 'Renamed', visible: false })
    doc().moveLayer('d', 0)
    expect(ticks()).toBe(before)
  })

  it('gives each diagram of a document its own ticks, and puts them back when the diagram returns', () => {
    toggleTick('b')
    toggleTick('d')
    expect(doc().createSubDiagram('n')).not.toBeNull()
    expect(doc().enterDiagram('n')).toBe(true)
    // The diagram inside the shape has layers of its own: none of them is ticked.
    expect(ticks().ids).toEqual([])
    const inner = doc().doc.layers[0].id
    toggleTick(inner)
    expect(tickedIds()).toEqual([inner])
    doc().exitDiagram()
    expect(tickedIds()).toEqual(['b', 'd'])
    doc().enterDiagram('n')
    expect(tickedIds()).toEqual([inner])
  })

  it('forgets every diagram of the last document when another one opens', () => {
    toggleTick('b')
    doc().createSubDiagram('n')
    doc().enterDiagram('n')
    doc().setDocument(sample())
    expect(ticks().ids).toEqual([])
    // The same ids as in the last document, and still nothing of it comes back.
    doc().createSubDiagram('n')
    doc().enterDiagram('n')
    doc().exitDiagram()
    expect(ticks().ids).toEqual([])
  })

  it('notes which layers "Show only these" put on the stage alone, one or several, and drops the note when one of them goes', () => {
    noteShownAlone(['b'])
    expect(ticks().alone).toEqual(['b'])
    noteShownAlone([])
    expect(ticks().alone).toBeNull()
    noteShownAlone(['b', 'd'])
    expect(ticks().alone).toEqual(['b', 'd'])
    doc().removeLayer('e')
    expect(ticks().alone).toEqual(['b', 'd'])
    doc().removeLayer('d')
    expect(ticks().alone).toBeNull()
  })

  it('keeps the note of a diagram while another one is on the stage, though the memory of before is put away meanwhile', () => {
    useUI.getState().setSoloRestore({ a: true, b: true, c: true, d: true, e: true })
    noteShownAlone(['b', 'd'])
    doc().createSubDiagram('n')
    doc().enterDiagram('n')
    expect(useUI.getState().soloRestore).toBeNull()
    expect(ticks().alone).toBeNull()
    doc().exitDiagram()
    expect(useUI.getState().soloRestore).not.toBeNull()
    expect(ticks().alone).toEqual(['b', 'd'])
  })

  it('drops the note with the memory of what was visible before', () => {
    useUI.getState().setSoloRestore({ a: true, b: true, c: true, d: true, e: true })
    noteShownAlone(['b', 'd'])
    // Whoever ends it (the eye of a layer, "Show all layers", Shift+S): what was asked for is over with it.
    useUI.getState().setSoloRestore(null)
    expect(ticks().alone).toBeNull()
  })
})

describe('the click that ticks', () => {
  const press = (keys: Partial<Record<'metaKey' | 'ctrlKey', boolean>>) => ticksByClick({ metaKey: false, ctrlKey: false, ...keys })

  it('is a click with Ctrl held off a Mac', () => {
    expect([press({ ctrlKey: true }), press({ metaKey: true }), press({})]).toEqual([true, false, false])
  })

  it('is a click with Cmd held on a Mac, where Ctrl and a click ask for the menu', () => {
    platform.mac = true
    expect([press({ metaKey: true }), press({ ctrlKey: true }), press({ metaKey: true, ctrlKey: true }), press({})]).toEqual([true, false, false, false])
  })
})
