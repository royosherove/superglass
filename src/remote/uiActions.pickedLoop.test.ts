// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { applyOps } from '../api/ops'
import { HELD_PRESENTING } from '../api/view'
import { useRun } from '../factory/runStore'
import { createDocument } from '../model/defaults'
import { homeLoopsOf } from '../model/homeLoop'
import type { ArchDocument } from '../model/types'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { applyAndTell, currentViewState } from './uiActions'
import { setLayersAside } from './viewReach'

/**
 * The loop that a person has picked, on the page: what the page reports of it, and the action `select` with one
 * loop, which picks it where the pointer could and says why where it could not.
 */

/** A kitchen on three layers: the stove and the pass on the first, the sink on a second, the hood on a third; a loop from the stove to the pass, one from the stove to the sink that passes the hood; a connector from the stove to the pass. */
function kitchen(): ArchDocument {
  return applyOps(createDocument('Kitchen'), [
    { op: 'addLayer', name: 'Scullery' },
    { op: 'addLayer', name: 'Canopy' },
    { op: 'addShape', kind: 'roundedBox', label: 'Stove', id: 'k1', position: { x: 0, z: 0 }, layer: 'Layer 1' },
    { op: 'addShape', kind: 'roundedBox', label: 'Pass', id: 'k2', position: { x: 600, z: 0 }, layer: 'Layer 1' },
    { op: 'addShape', kind: 'roundedBox', label: 'Sink', id: 'k3', position: { x: 0, z: 600 }, layer: 'Scullery' },
    { op: 'addShape', kind: 'roundedBox', label: 'Hood', id: 'k4', position: { x: 0, z: 300 }, layer: 'Canopy' },
    { op: 'addLoop', home: 'k1', end: 'k2' },
    { op: 'addLoop', home: 'k1', end: 'k3', out: ['k4'] },
    { op: 'connect', from: 'k1', to: 'k2' },
  ]).doc
}

const [toPass, toSink] = homeLoopsOf(kitchen()).map((loop) => loop.id)

function show(doc: ArchDocument): void {
  useDoc.setState((s) => ({ doc, past: [], future: [], revision: s.revision + 1 }))
}

const startUi = useUI.getState()
const startRun = useRun.getState()
const startDoc = useDoc.getState()

beforeEach(() => {
  useUI.setState({ appMode: 'basic', selection: { nodeIds: [], edgeIds: [] }, pickedHomeLoopId: null, shownNodeIds: null, shownBy: null, presenting: false })
  show(kitchen())
})

afterEach(() => {
  useUI.setState(startUi, true)
  useRun.setState(startRun, true)
  useDoc.setState(startDoc, true)
})

describe('what a page reports of the loop that is picked', () => {
  it('names the loop under the selection while one is picked', () => {
    useUI.getState().pickHomeLoop(toPass)
    expect(currentViewState().selection).toEqual({ shapes: [], connectors: [], loops: [toPass] })
  })

  it('with no loop picked, reports the selection to the letter as before', () => {
    expect(Object.keys(currentViewState().selection)).toEqual(['shapes', 'connectors'])
    useUI.getState().pickHomeLoop(toPass)
    useUI.getState().select({ nodeIds: ['k2'] })
    expect(currentViewState().selection).toEqual({ shapes: ['k2'], connectors: [] })
  })
})

/** What the page answers to one action, as an agent reads it. */
const answerTo = async (action: unknown): Promise<string> => (await applyAndTell([action]))[0].did

const pick = (loop: string, more: Record<string, unknown> = {}) => ({ type: 'select', shapes: [], connectors: [], loops: [loop], ...more })

const layerCalled = (name: string) => useDoc.getState().doc.layers.find((layer) => layer.name === name)!.id

/** The drawing on the stage with its layers changed. */
function withLayers(change: (layer: ArchDocument['layers'][number]) => Partial<ArchDocument['layers'][number]>): void {
  const doc = useDoc.getState().doc
  show({ ...doc, layers: doc.layers.map((layer) => ({ ...layer, ...change(layer) })) })
}

const OUT_OF_REACH =
  'refused: The loop was not picked: the person could not click it on this page either. One of its two shapes is not shown, or one of their layers is hidden or out of focus, or both layers are locked.'

const NO_CLICK_EITHER = 'refused: The loop was not picked: the person could not click it on this page either.'

describe('the action select with one loop, on the page', () => {
  it('picks the loop and empties the selection, and the page reports the loop', async () => {
    useUI.getState().select({ nodeIds: ['k2'] })
    expect(await answerTo(pick(toPass))).toBe('done')
    expect(useUI.getState().pickedHomeLoopId).toBe(toPass)
    expect(useUI.getState().selection).toEqual({ nodeIds: [], edgeIds: [] })
    expect(currentViewState().selection).toEqual({ shapes: [], connectors: [], loops: [toPass] })
  })

  it('says that nothing changed where the loop is picked already, and done for another loop', async () => {
    expect(await answerTo(pick(toPass))).toBe('done')
    expect(await answerTo(pick(toPass))).toBe('nothing to do')
    expect(await answerTo(pick(toSink))).toBe('done')
    expect(useUI.getState().pickedHomeLoopId).toBe(toSink)
  })

  it('lets the picked loop go for a select with shapes, with connectors or with nothing', async () => {
    const [connector] = Object.keys(useDoc.getState().doc.edges)
    for (const next of [{ shapes: ['k2'] }, { connectors: [connector] }, { shapes: [], connectors: [] }, {}]) {
      useUI.getState().pickHomeLoop(toPass)
      expect(await answerTo({ type: 'select', ...next })).toBe('done')
      expect(useUI.getState().pickedHomeLoopId).toBeNull()
    }
  })

  it('picks no loop that the page does not hold, and says so with the id on one line', async () => {
    useUI.getState().select({ nodeIds: ['k2'] })
    expect(await answerTo(pick('r9'))).toBe('refused: This page has no loop r9 on its stage.')
    for (const word of ['__proto__', 'constructor']) expect(await answerTo(pick(word))).toBe(`refused: This page has no loop "${word}" on its stage.`)
    const broken = await answerTo(pick(`h1${String.fromCodePoint(10)}done`))
    expect(broken).toBe('refused: This page has no loop "h1 done" on its stage.')
    expect(useUI.getState().pickedHomeLoopId).toBeNull()
    expect(useUI.getState().selection.nodeIds).toEqual(['k2'])
  })

  describe('picks no loop that the pointer could not pick, says why and leaves what was selected', () => {
    beforeEach(() => useUI.getState().select({ nodeIds: ['k2'] }))

    afterEach(() => {
      expect(useUI.getState().pickedHomeLoopId).toBeNull()
      expect(useUI.getState().selection.nodeIds).toEqual(['k2'])
    })

    it('a loop with an end on a hidden layer', async () => {
      withLayers((layer) => (layer.name === 'Scullery' ? { visible: false } : {}))
      expect(await answerTo(pick(toSink))).toBe(OUT_OF_REACH)
    })

    it('a loop with an end on a layer put away on this page', async () => {
      setLayersAside([layerCalled('Scullery')])
      expect(await answerTo(pick(toSink))).toBe('refused: The loop was not picked: "Sink" is on a layer hidden here.')
    })

    it('a loop that passes a shape on a layer put away on this page, though both its ends are in reach', async () => {
      setLayersAside([layerCalled('Canopy')])
      expect(await answerTo(pick(toSink))).toBe('refused: The loop was not picked: "Hood" is on a layer hidden here.')
    })

    it('a loop with both its layers locked', async () => {
      withLayers(() => ({ locked: true }))
      expect(await answerTo(pick(toSink))).toBe(OUT_OF_REACH)
    })

    it('a loop with an end on a layer out of focus', async () => {
      useUI.setState({ focusLayerIds: [layerCalled('Scullery')] })
      expect(await answerTo(pick(toPass))).toBe(OUT_OF_REACH)
    })

    it('a loop with an end that is not shown', async () => {
      useUI.getState().showOnly(['k2', 'k3'])
      useUI.getState().select({ nodeIds: ['k2'] })
      expect(await answerTo(pick(toPass))).toBe(OUT_OF_REACH)
    })
  })

  describe('picks no loop in a state of the page where a click picks none, says which and leaves what was selected', () => {
    beforeEach(() => useUI.getState().select({ nodeIds: ['k2'] }))

    afterEach(() => {
      expect(useUI.getState().pickedHomeLoopId).toBeNull()
      expect(useUI.getState().selection.nodeIds).toEqual(['k2'])
    })

    it('while other things stand out, and a loop is held back with the rest', async () => {
      useUI.getState().setStandOut({ nodeIds: ['k3'], edgeIds: [] })
      expect(await answerTo(pick(toPass))).toBe(`${NO_CLICK_EITHER} Other things stand out there for now, and every loop is held back with the rest.`)
    })

    it.each(['place', 'connect', 'hand'] as const)('while the person holds the tool %s, which selects nothing', async (tool) => {
      useUI.setState({ tool })
      expect(await answerTo(pick(toPass))).toBe(`${NO_CLICK_EITHER} They hold a tool that does not select: a click picks a loop only with the tool that selects.`)
    })
  })

  it('picks the loop once nothing stands out and the person is back on the tool that selects', async () => {
    useUI.getState().setStandOut({ nodeIds: ['k3'], edgeIds: [] })
    useUI.setState({ tool: 'place' })
    expect(await answerTo(pick(toPass))).toMatch(/^refused: /)
    useUI.getState().setStandOut(null)
    expect(await answerTo(pick(toPass))).toMatch(/^refused: /)
    useUI.setState({ tool: 'select' })
    expect(await answerTo(pick(toPass))).toBe('done')
    expect(useUI.getState().pickedHomeLoopId).toBe(toPass)
  })

  it('picks a loop with one of its two layers locked, as a click does', async () => {
    withLayers((layer) => (layer.name === 'Scullery' ? { locked: true } : {}))
    expect(await answerTo(pick(toSink))).toBe('done')
    expect(useUI.getState().pickedHomeLoopId).toBe(toSink)
  })

  it('picks none while the page presents: held back as every select, and refused in words where the action says to go on', async () => {
    useUI.setState({ presenting: true })
    expect(await answerTo(pick(toPass))).toBe(HELD_PRESENTING)
    expect(await answerTo(pick(toPass, { evenPresenting: true }))).toBe('refused: The person is presenting: no loop is picked on a page that presents.')
    expect(useUI.getState().pickedHomeLoopId).toBeNull()
  })
})
