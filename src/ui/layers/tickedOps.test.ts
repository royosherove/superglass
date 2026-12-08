import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getCommand } from '../../commands/registry'
import { createDocument, createEdge, createLayer, createNode } from '../../model/defaults'
import type { ArchDocument } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { startStoreSync } from '../../store/sync'
import { useUI } from '../../store/uiStore'
import { focusOnLayer, setLayerFocus, toggleSolo } from './layerOps'
import {
  deleteTicked,
  deleteTickedRefusalNow,
  leaveShowOnly,
  mergeDownFrom,
  mergeDownRefusalFor,
  mergeLayerDown,
  mergeTicked,
  mergeTickedRefusal,
  setTickedVisible,
  showAllLayers,
  showingOnlyTicked,
  shownAlone,
  shownAloneByAsking,
  showOnlyRefusal,
  showOnlyTicked,
  tickedAllLocked,
  tickedVisibleRefusal,
  toggleTickedLocked,
} from './tickedOps'
import { setTick, tickAll, tickedIds, tickNone, useTicks } from './ticks'

/**
 * No commands are registered in this file: every action is the implementation the commands of
 * `src/commands/defs/layers.ts` call.
 *
 * Stack bottom → top: data (the ground), services, agents, people. A shape on each of the first three, and a
 * connector from the one on services to the one on data.
 */
function sample(): ArchDocument {
  const doc = createDocument('Test')
  doc.layers = [createLayer('Data', 0, 'data'), createLayer('Services', 1, 'services'), createLayer('Agents', 2, 'agents'), createLayer('People', 3, 'people')]
  doc.groundLayerId = 'data'
  for (const node of [
    createNode({ id: 'db', layerId: 'data', x: 10, z: 20 }),
    createNode({ id: 'api', layerId: 'services', x: 30, z: 40 }),
    createNode({ id: 'bot', layerId: 'agents', x: 50, z: 60 }),
  ]) {
    doc.nodes[node.id] = node
  }
  const edge = createEdge({ id: 'e', source: 'api', target: 'db' })
  doc.edges[edge.id] = edge
  return doc
}

const store = () => useDoc.getState()
const doc = () => store().doc
const ui = () => useUI.getState()
const names = () => doc().layers.map((l) => l.name)
const visible = () => Object.fromEntries(doc().layers.map((l) => [l.id, l.visible]))
const toasts = () => ui().toasts.map((t) => t.message)
const tick = (...ids: string[]) => ids.forEach((id) => setTick(id, true))

let stopSync = () => {}

beforeEach(() => {
  vi.useFakeTimers()
  store().setDocument(sample())
  useUI.setState({ activeLayerId: 'data', selection: { nodeIds: [], edgeIds: [] }, soloRestore: null, focusLayerIds: [], toasts: [] })
  stopSync = startStoreSync()
})

afterEach(() => {
  stopSync()
  vi.useRealTimers()
})

it('runs with no commands in the registry', () => {
  expect(getCommand('layer.merge')).toBeUndefined()
  expect(getCommand('layer.showOnlyTicked')).toBeUndefined()
})

describe('show only the ticked layers', () => {
  it('needs a tick, and more than one layer to choose from', () => {
    expect(showOnlyRefusal()).toBe('Tick one or more layers first')
    tick('agents')
    expect(showOnlyRefusal()).toBeNull()
  })

  it('hides every other layer, shows the ticked ones, and is not an undo step', () => {
    store().updateLayer('agents', { visible: false })
    const steps = store().past.length
    tick('agents', 'data')
    showOnlyTicked()
    expect(visible()).toEqual({ data: true, services: false, agents: true, people: false })
    expect(ui().soloRestore).toEqual({ data: true, services: true, agents: false, people: true })
    expect(shownAlone()).toEqual(['data', 'agents'])
    expect(showingOnlyTicked()).toBe(true)
    expect(store().past.length).toBe(steps)
  })

  it('gives back what was visible before when it is asked again, a layer that was hidden among them', () => {
    store().updateLayer('agents', { visible: false })
    tick('agents', 'data')
    showOnlyTicked()
    showOnlyTicked()
    expect(visible()).toEqual({ data: true, services: true, agents: false, people: true })
    expect(ui().soloRestore).toBeNull()
    expect(shownAlone()).toBeNull()
    // The ticks are as they were: only what is on the stage changed.
    expect(tickedIds()).toEqual(['data', 'agents'])
  })

  it('gives the same back through "Show all"', () => {
    store().updateLayer('people', { visible: false })
    tick('services', 'agents')
    showOnlyTicked()
    leaveShowOnly()
    expect(visible()).toEqual({ data: true, services: true, agents: true, people: false })
    expect(ui().soloRestore).toBeNull()
  })

  it('stays on while the ticks change, and switches to the layers ticked now when asked again', () => {
    tick('services', 'agents')
    showOnlyTicked()
    tickNone()
    expect(shownAlone()).toEqual(['services', 'agents'])
    tick('people')
    expect(showingOnlyTicked()).toBe(false)
    showOnlyTicked()
    // One layer alone is solo: the same mechanism, and it still remembers the picture from before the first.
    expect(visible()).toEqual({ data: false, services: false, agents: false, people: true })
    expect(ui().soloRestore).toEqual({ data: true, services: true, agents: true, people: true })
    showOnlyTicked()
    expect(visible()).toEqual({ data: true, services: true, agents: true, people: true })
  })

  it('is the eye\'s Alt-click for one layer: either leaves what the other began', () => {
    tick('agents')
    showOnlyTicked()
    expect(visible()).toEqual({ data: false, services: false, agents: true, people: false })
    // The eye of the layer that is on its own is the way out, as after an Alt-click.
    toggleSolo('agents')
    expect(visible()).toEqual({ data: true, services: true, agents: true, people: true })
    toggleSolo('agents')
    expect(showingOnlyTicked()).toBe(true)
    showOnlyTicked()
    expect(visible()).toEqual({ data: true, services: true, agents: true, people: true })
  })

  it('carries the work on to a layer that shows, and lets go of what went out of sight', () => {
    ui().select({ nodeIds: ['db', 'bot'], edgeIds: [] })
    tick('services', 'agents')
    showOnlyTicked()
    expect(ui().activeLayerId).toBe('agents')
    expect(ui().selection.nodeIds).toEqual(['bot'])
  })

  it('says which layers are alone for whoever steps through the history, and still knows the way back after an edit is undone', () => {
    // Undo and redo are the commands' (`stepHistory` in src/commands/defs/edit.ts): they ask `shownAlone()` before
    // the step and hand it to `settleSolo`, which puts those layers back alone (pinned in defs/selectionLayersKeys.test.ts).
    tick('services', 'agents')
    showOnlyTicked()
    store().updateLayer('people', { name: 'Humans' })
    expect(shownAlone()).toEqual(['services', 'agents'])
    store().undo()
    // The edit was made while the two were alone, so the document from before it has them alone as well.
    expect(doc().layers.find((l) => l.id === 'people')?.name).toBe('People')
    expect(shownAlone()).toEqual(['services', 'agents'])
    leaveShowOnly()
    expect(visible()).toEqual({ data: true, services: true, agents: true, people: true })
  })

  it('is over once a layer is shown or hidden by hand', () => {
    tick('services', 'agents')
    showOnlyTicked()
    setTickedVisible(false)
    expect(ui().soloRestore).toBeNull()
    expect(shownAlone()).toBeNull()
    expect(useTicks.getState().alone).toBeNull()
  })

  it('lets a layer that is added show beside the layers shown alone: it is still on, and asking again gives back before', () => {
    store().updateLayer('people', { visible: false })
    tick('services', 'agents')
    showOnlyTicked()
    const added = store().addLayer({ relativeTo: 'agents', where: 'above' })
    // The new layer shows, the others stay hidden, and the pane still knows which layers are alone and the way back.
    expect(visible()).toEqual({ data: false, services: true, agents: true, [added]: true, people: false })
    expect(shownAlone()).toEqual(['services', 'agents', added])
    expect(showingOnlyTicked()).toBe(true)
    expect(shownAloneByAsking()).toBe(true)
    showOnlyTicked()
    expect(visible()).toEqual({ data: true, services: true, agents: true, [added]: true, people: false })
    expect(ui().soloRestore).toBeNull()
    // Again, and "Show all layers" this time: the same way back, with a second new layer.
    showOnlyTicked()
    const below = store().addLayer({ relativeTo: 'services', where: 'below' })
    expect(shownAlone()).toEqual([below, 'services', 'agents'])
    showAllLayers()
    expect(visible()).toEqual({ data: true, [below]: true, services: true, agents: true, [added]: true, people: false })
  })
})

describe('show all layers', () => {
  it('gives back what was visible before while the layers "Show only these" was asked for are alone, one or several', () => {
    store().updateLayer('people', { visible: false })
    tick('services', 'agents')
    showOnlyTicked()
    expect(shownAloneByAsking()).toBe(true)
    showAllLayers()
    expect(visible()).toEqual({ data: true, services: true, agents: true, people: false })
    expect(ui().soloRestore).toBeNull()
    tickNone()
    tick('agents')
    showOnlyTicked()
    expect(visible()).toEqual({ data: false, services: false, agents: true, people: false })
    expect(shownAloneByAsking()).toBe(true)
    // The ticks may go: what was asked for is still what shows.
    tickNone()
    expect(shownAloneByAsking()).toBe(true)
    showAllLayers()
    expect(visible()).toEqual({ data: true, services: true, agents: true, people: false })
  })

  it('shows every layer after a solo, as it did before there were ticks, and when nothing is shown alone', () => {
    store().updateLayer('people', { visible: false })
    toggleSolo('agents')
    expect(visible()).toEqual({ data: false, services: false, agents: true, people: false })
    expect(shownAloneByAsking()).toBe(false)
    const steps = store().past.length
    showAllLayers()
    expect(visible()).toEqual({ data: true, services: true, agents: true, people: true })
    expect(ui().soloRestore).toBeNull()
    expect(store().past.length).toBe(steps + 1)
    store().updateLayer('data', { visible: false })
    showAllLayers()
    expect(visible()).toEqual({ data: true, services: true, agents: true, people: true })
  })

  it('takes a solo by the eye for a solo, also of the layer the bar showed alone before', () => {
    tick('agents')
    showOnlyTicked()
    // Alt-click on the eye of another layer, and then on the eye of the first again.
    toggleSolo('services')
    expect(visible()).toEqual({ data: false, services: true, agents: false, people: false })
    expect(shownAloneByAsking()).toBe(false)
    toggleSolo('agents')
    expect(visible()).toEqual({ data: false, services: false, agents: true, people: false })
    expect(shownAloneByAsking()).toBe(false)
  })
})

describe('merge the ticked layers', () => {
  it('says why it cannot: fewer than two ticked, or one of them locked', () => {
    expect(mergeTickedRefusal()).toBe('Tick two or more layers to merge them')
    tick('agents')
    expect(mergeTickedRefusal()).toBe('Tick two or more layers to merge them')
    tick('services')
    expect(mergeTickedRefusal()).toBeNull()
    store().updateLayer('services', { locked: true })
    expect(mergeTickedRefusal()).toBe('Services is locked: unlock it to merge it')
    const before = doc()
    mergeTicked()
    expect(doc()).toBe(before)
    expect(toasts()).toEqual([])
  })

  it('moves the shapes to the topmost ticked layer where they stood, in one undo step, and says so', () => {
    ui().select({ nodeIds: ['db'], edgeIds: [] })
    tick('services', 'data', 'agents')
    const steps = store().past.length
    mergeTicked()
    expect(names()).toEqual(['Agents', 'People'])
    expect(store().past.length).toBe(steps + 1)
    for (const id of ['db', 'api', 'bot']) expect(doc().nodes[id].layerId).toBe('agents')
    expect(doc().nodes.db.position).toEqual({ x: 10, z: 20 })
    // The connector still joins the same two shapes.
    expect(doc().edges.e).toMatchObject({ source: { nodeId: 'api' }, target: { nodeId: 'db' } })
    // The ground layer was one of them: the layer that stays is at height 0 now.
    expect(doc().groundLayerId).toBe('agents')
    // Afterwards the layer that stays is active, nothing is ticked, and the selection is as it was.
    expect(ui().activeLayerId).toBe('agents')
    expect(tickedIds()).toEqual([])
    expect(ui().selection.nodeIds).toEqual(['db'])
    expect(toasts()).toEqual(['Merged 3 layers into “Agents”. Undo brings them back.'])

    store().undo()
    expect(names()).toEqual(['Data', 'Services', 'Agents', 'People'])
    expect(doc().nodes.db.layerId).toBe('data')
    expect(doc().groundLayerId).toBe('data')
    store().redo()
    expect(names()).toEqual(['Agents', 'People'])
  })

  it('merges into the row that is named when its menu asks', () => {
    tick('services', 'agents', 'people')
    mergeTicked('services')
    expect(names()).toEqual(['Data', 'Services'])
    expect(doc().nodes.bot.layerId).toBe('services')
    expect(ui().activeLayerId).toBe('services')
    expect(toasts()).toEqual(['Merged 3 layers into “Services”. Undo brings them back.'])
  })

  it('shows a hidden layer that takes in shapes that were showing, in the same undo step', () => {
    store().updateLayer('agents', { visible: false })
    tick('services', 'agents')
    const steps = store().past.length
    mergeTicked()
    expect(doc().layers.find((l) => l.id === 'agents')?.visible).toBe(true)
    expect(store().past.length).toBe(steps + 1)
    store().undo()
    expect(visible()).toEqual({ data: true, services: true, agents: false, people: true })
  })

  it('leaves a hidden layer hidden when every layer merged into it was hidden too', () => {
    store().updateLayer('agents', { visible: false })
    store().updateLayer('services', { visible: false })
    tick('services', 'agents')
    mergeTicked()
    expect(doc().layers.find((l) => l.id === 'agents')?.visible).toBe(false)
  })

  it('brings back the layers that showing some alone hid, before the layers go that the memory was about', () => {
    tick('services', 'agents')
    showOnlyTicked()
    mergeTicked()
    expect(names()).toEqual(['Data', 'Agents', 'People'])
    expect(visible()).toEqual({ data: true, agents: true, people: true })
    expect(ui().soloRestore).toBeNull()
    store().undo()
    expect(visible()).toEqual({ data: true, services: true, agents: true, people: true })
  })

  it('keeps the focus on layers that are still there', () => {
    ui().setFocusLayers(['services', 'agents'])
    tick('services', 'agents')
    mergeTicked()
    expect(ui().focusLayerIds).toEqual(['agents'])
  })
})

describe('merge down', () => {
  it('merges the active layer into the one below, which stays and keeps its name', () => {
    ui().setActiveLayer('agents')
    const steps = store().past.length
    mergeLayerDown()
    expect(names()).toEqual(['Data', 'Services', 'People'])
    expect(doc().nodes.bot.layerId).toBe('services')
    expect(ui().activeLayerId).toBe('services')
    expect(store().past.length).toBe(steps + 1)
    expect(toasts()).toEqual(['Merged “Agents” into “Services”. Undo brings it back.'])
    store().undo()
    expect(names()).toEqual(['Data', 'Services', 'Agents', 'People'])
  })

  it('is refused on the bottom layer, when either layer is locked, and while layers are ticked', () => {
    expect(mergeDownRefusalFor()).toBe('Data is the bottom layer: there is no layer below to merge it into')
    const before = doc()
    mergeLayerDown()
    expect(doc()).toBe(before)
    ui().setActiveLayer('agents')
    expect(mergeDownRefusalFor()).toBeNull()
    store().updateLayer('services', { locked: true })
    expect(mergeDownRefusalFor()).toBe('Services is locked: unlock it to merge into it')
    store().updateLayer('services', { locked: false })
    store().updateLayer('agents', { locked: true })
    expect(mergeDownRefusalFor()).toBe('Agents is locked: unlock it to merge it')
    store().updateLayer('agents', { locked: false })
    tick('people')
    expect(mergeDownRefusalFor()).toBe('Untick the layers to merge one layer down, or merge the ticked layers')
    const locked = doc()
    mergeLayerDown()
    expect(doc()).toBe(locked)
  })

  it('works on the row whose menu asked, which becomes the active one', () => {
    mergeDownFrom('people')
    expect(names()).toEqual(['Data', 'Services', 'Agents'])
    expect(ui().activeLayerId).toBe('agents')
    // …and leaves a row alone that cannot be merged down.
    mergeDownFrom('data')
    expect(names()).toEqual(['Data', 'Services', 'Agents'])
    expect(ui().activeLayerId).toBe('agents')
  })
})

describe('hide, show, lock and delete the ticked layers', () => {
  it('hides them in one undo step, lets go of what was selected on them, and shows them again', () => {
    ui().select({ nodeIds: ['api', 'bot'], edgeIds: [] })
    tick('services', 'people')
    expect(tickedVisibleRefusal(true)).toBe('The ticked layers are showing already')
    const steps = store().past.length
    setTickedVisible(false)
    expect(visible()).toEqual({ data: true, services: false, agents: true, people: false })
    expect(store().past.length).toBe(steps + 1)
    expect(ui().selection.nodeIds).toEqual(['bot'])
    expect(tickedVisibleRefusal(false)).toBe('The ticked layers are hidden already')
    setTickedVisible(true)
    expect(visible()).toEqual({ data: true, services: true, agents: true, people: true })
    expect(store().past.length).toBe(steps + 2)
    store().undo()
    expect(visible()).toEqual({ data: true, services: false, agents: true, people: false })
  })

  it('has nothing to hide or show with nothing ticked', () => {
    expect(tickedVisibleRefusal(false)).toBe('Tick one or more layers first')
    const before = doc()
    setTickedVisible(false)
    toggleTickedLocked()
    deleteTicked()
    expect(doc()).toBe(before)
  })

  it('locks them all, and unlocks them once all are locked, one undo step each', () => {
    store().updateLayer('services', { locked: true })
    tick('services', 'agents')
    expect(tickedAllLocked()).toBe(false)
    const steps = store().past.length
    toggleTickedLocked()
    expect(doc().layers.map((l) => l.locked)).toEqual([false, true, true, false])
    expect(tickedAllLocked()).toBe(true)
    expect(store().past.length).toBe(steps + 1)
    toggleTickedLocked()
    expect(doc().layers.map((l) => l.locked)).toEqual([false, false, false, false])
    expect(store().past.length).toBe(steps + 2)
  })

  it('deletes them with what is on them in one undo step, and says once how much went', () => {
    tick('services', 'data')
    const steps = store().past.length
    deleteTicked()
    expect(names()).toEqual(['Agents', 'People'])
    expect(Object.keys(doc().nodes)).toEqual(['bot'])
    expect(doc().edges).toEqual({})
    expect(store().past.length).toBe(steps + 1)
    expect(tickedIds()).toEqual([])
    expect(toasts()).toEqual(['Deleted 2 layers with 2 shapes. Undo brings them back.'])
    // Work carries on on a layer that is still there.
    expect(doc().layers.map((l) => l.id)).toContain(ui().activeLayerId)
    store().undo()
    expect(names()).toEqual(['Data', 'Services', 'Agents', 'People'])
    expect(Object.keys(doc().nodes).sort()).toEqual(['api', 'bot', 'db'])
  })

  it('carries on with the neighbour that stays when the active layer is among the ones that go, as after deleting one layer', () => {
    useUI.setState({ activeLayerId: 'people' })
    tick('agents', 'people')
    deleteTicked()
    expect(names()).toEqual(['Data', 'Services'])
    // The nearest layer below that stays: not the ground layer, where the store falls back to.
    expect(ui().activeLayerId).toBe('services')
    store().undo()
    // Nothing stays below: the nearest above. An active layer that stays is left alone.
    useUI.setState({ activeLayerId: 'services' })
    tick('data', 'services')
    deleteTicked()
    expect(ui().activeLayerId).toBe('agents')
    tick('people')
    deleteTicked()
    expect(names()).toEqual(['Agents'])
    expect(ui().activeLayerId).toBe('agents')
  })

  it('stays focused when the layers in focus go: on the neighbour, or on the ones still in focus', () => {
    useUI.setState({ activeLayerId: 'people', focusLayerIds: ['people'] })
    tick('agents', 'people')
    deleteTicked()
    expect(ui().activeLayerId).toBe('services')
    expect(ui().focusLayerIds).toEqual(['services'])
    store().undo()
    // Another layer is still in focus: the work stays with it.
    useUI.setState({ activeLayerId: 'people', focusLayerIds: ['data', 'people'] })
    tick('agents', 'people')
    deleteTicked()
    expect(ui().focusLayerIds).toEqual(['data'])
    expect(ui().activeLayerId).toBe('data')
  })

  it('never deletes the last layer', () => {
    tickAll()
    expect(deleteTickedRefusalNow()).toBe('A diagram always has at least one layer: untick one to delete the others')
    deleteTicked()
    expect(names()).toHaveLength(4)
  })

  it('brings the other layers back before it deletes layers that were shown alone', () => {
    tick('services', 'agents')
    showOnlyTicked()
    deleteTicked()
    expect(visible()).toEqual({ data: true, people: true })
  })
})

describe('focus and the ticked layers', () => {
  it('focuses on the ticked layers when any are ticked, and on the active layer otherwise', () => {
    setLayerFocus(true)
    expect(ui().focusLayerIds).toEqual(['data'])
    setLayerFocus(false)
    tick('agents', 'services')
    setLayerFocus(true)
    expect(ui().focusLayerIds).toEqual(['services', 'agents'])
    // Work happens on a layer that is in focus.
    expect(['services', 'agents']).toContain(ui().activeLayerId)
    setLayerFocus(false)
    expect(ui().focusLayerIds).toEqual([])
  })

  it('still focuses on one layer alone from that layer\'s menu, whatever is ticked', () => {
    tick('agents', 'services')
    focusOnLayer('people')
    expect(ui().focusLayerIds).toEqual(['people'])
    expect(ui().activeLayerId).toBe('people')
  })
})
