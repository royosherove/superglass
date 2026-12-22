// @vitest-environment jsdom
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { pressPhase } from '../../commands/phaseShownTestkit'
import { createDocument, createLayer, createNode } from '../../model/defaults'
import { keepSheetBox } from '../../model/layerSheet'
import { FIXTURE_PHASES, phasesFixture } from '../../model/phasesFixture'
import { keepBeside } from '../../model/storey'
import type { ArchDocument, ID } from '../../model/types'
import { useHandleState } from '../../scene/handles/handleStore'
import { acrossFrom } from '../../scene/layerAcross/across'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { placeInPage, takeOutOfPage } from '../agent/testing/panelDom'
import { chooseSheetFit, resetSheetFit } from '../settings/sheetFitChoices'
import { useContextHint } from './useStatus'

/**
 * What the bar tells a selection at rest of the layer beside, through its own wiring: when it asks the drag's
 * question, how often, and that the line turns with what that question reads beside the drawing.
 */
// The question of the drag is the real one, and the rows can count how often the bar asked it.
vi.mock('../../scene/layerAcross/across', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../scene/layerAcross/across')>()
  return { ...real, acrossFrom: vi.fn(real.acrossFrom) }
})

const BESIDE = /^Drag it onto the sheet beside to move it to that layer\. /
const ON_ITS_LAYER = /^Drag to move it on its layer\. /

/** "Kitchen" with an oven, a sink and a fridge on it. */
function kitchen(): ArchDocument {
  const made = createDocument('test')
  const [floor] = made.layers
  floor.id = made.groundLayerId = 'kitchen'
  floor.name = 'Kitchen'
  for (const [id, x] of [
    ['oven', -300],
    ['sink', -100],
    ['fridge', 500],
  ] as const) {
    made.nodes[id] = createNode({ id, layerId: 'kitchen', x, z: 0 })
  }
  return made
}

function Says() {
  return <output>{useContextHint()}</output>
}

let page: ReturnType<typeof placeInPage>
const says = (): string => page.host.textContent ?? ''
const asked = vi.mocked(acrossFrom)
const change = (recipe: (draft: ArchDocument) => void): void => act(() => useDoc.getState().apply(recipe))

/** The drawing on the stage in the 3D view with the bar drawn and `picked` selected. */
function open(made: ArchDocument, picked: readonly ID[]): void {
  act(() => {
    useDoc.getState().setDocument(made)
    useUI.setState({ viewMode: '3d', tool: 'select', selection: { nodeIds: [...picked], edgeIds: [] }, focusLayerIds: [], ghostLayerIds: [], gesture: null, editing: null, placing: null })
    useUI.getState().showOnly(null)
    pressPhase(null)
  })
  act(() => page.root.render(<Says />))
}

/** The kitchen after Split layer has taken the fridge to a layer of its own beside it, with the oven selected: the id of that layer. */
function splitKitchen(): ID {
  open(kitchen(), ['oven'])
  let pantry: ID | null = null
  act(() => void (pantry = useDoc.getState().splitLayer('kitchen', ['fridge'])))
  return pantry!
}

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  page = placeInPage()
})

afterEach(() => {
  takeOutOfPage(page)
  act(() => {
    resetSheetFit()
    useHandleState.setState({ pressed: null })
    useUI.setState({ gesture: null, focusLayerIds: [], ghostLayerIds: [] })
    useUI.getState().showOnly(null)
    pressPhase(null)
  })
})

describe('the line of a selected shape at rest in the 3D view, where its layer has a layer beside it', () => {
  it('begins with the drag onto the sheet beside once the layer is split, and not before; in the flat view it is the line of that view', () => {
    open(kitchen(), ['oven'])
    expect(says()).toMatch(ON_ITS_LAYER)
    act(() => void useDoc.getState().splitLayer('kitchen', ['fridge']))
    expect(says()).toMatch(BESIDE)
    act(() => useUI.setState({ viewMode: '2d' }))
    expect(says()).toMatch(/^Drag to move it\. /)
  })

  it.each<[string, (pantry: ID) => void, () => void]>([
    ['the layer beside goes out of focus', () => useUI.setState({ focusLayerIds: ['kitchen'] }), () => useUI.setState({ focusLayerIds: [] })],
    ['the layer beside becomes a ghost of the dive', (pantry) => useUI.setState({ ghostLayerIds: [pantry] }), () => useUI.setState({ ghostLayerIds: [] })],
    ['show only takes the shape off the stage', () => useUI.getState().showOnly(['sink']), () => useUI.getState().showOnly(null)],
  ])('turns when %s, and back, with no change of the drawing', (_what, turn, back) => {
    const pantry = splitKitchen()
    const drawing = useDoc.getState().doc
    expect(says()).toMatch(BESIDE)
    act(() => turn(pantry))
    expect(says()).toMatch(ON_ITS_LAYER)
    act(back)
    expect(says()).toMatch(BESIDE)
    expect(useDoc.getState().doc).toBe(drawing)
  })

  it('turns when a sheet is set to fit the whole drawing and the layer keeps no box, and back, with no change of the drawing', () => {
    splitKitchen()
    change((draft) => keepSheetBox(draft.layers.find((layer) => layer.id === 'kitchen')!, null))
    const drawing = useDoc.getState().doc
    expect(says()).toMatch(BESIDE)
    act(() => chooseSheetFit('whole'))
    expect(says()).toMatch(ON_ITS_LAYER)
    act(() => chooseSheetFit('own'))
    expect(says()).toMatch(BESIDE)
    expect(useDoc.getState().doc).toBe(drawing)
  })

  it('turns when a later phase comes in hand from which the move would count, and back, with no change of the drawing', () => {
    const made = phasesFixture()
    const annex = createLayer('Annex', 1, 'annex')
    keepBeside(annex, true)
    keepSheetBox(annex, { x: 9000, z: 9000, width: 600, depth: 600 })
    made.layers.splice(1, 0, annex)
    open(made, ['n_review'])
    const drawing = useDoc.getState().doc
    expect(says()).toMatch(BESIDE)
    act(() => useDoc.getState().setPhaseForNew(FIXTURE_PHASES.pilot))
    expect(says()).toMatch(ON_ITS_LAYER)
    act(() => useDoc.getState().setPhaseForNew(null))
    expect(says()).toMatch(BESIDE)
    expect(useDoc.getState().doc).toBe(drawing)
  })
})

describe('how often the bar asks the question of the drag', () => {
  const nudge = (): void => change((draft) => void (draft.nodes.oven.position.x += 1))

  it('not once over a hundred steps of a held move, nor of a held handle, and once when the hand lets go', () => {
    splitKitchen()
    act(() => useUI.getState().setGesture('move'))
    asked.mockClear()
    const count = (): number => asked.mock.calls.length
    for (let step = 0; step < 100; step++) nudge()
    const held = count()
    act(() => useUI.getState().setGesture(null))
    const letGo = count()
    act(() => useHandleState.setState({ pressed: 'node:oven:move' }))
    for (let step = 0; step < 100; step++) nudge()
    expect([held, letGo, count()]).toEqual([0, 1, 1])
    act(() => useHandleState.setState({ pressed: null }))
    expect(asked).toHaveBeenCalledTimes(2)
    expect(says()).toMatch(BESIDE)
  })

  it('a hundred times at the most over a hundred changes of the drawing at rest, and not at all in the flat view or with nothing selected', () => {
    splitKitchen()
    asked.mockClear()
    for (let step = 0; step < 100; step++) nudge()
    expect(asked).toHaveBeenCalledTimes(100)
    act(() => useUI.setState({ viewMode: '2d' }))
    asked.mockClear()
    for (let step = 0; step < 100; step++) nudge()
    act(() => useUI.setState({ viewMode: '3d', selection: { nodeIds: [], edgeIds: [] } }))
    for (let step = 0; step < 100; step++) nudge()
    expect(asked).not.toHaveBeenCalled()
  })
})
