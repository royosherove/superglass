import type { Raycaster } from 'three'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createDocument, createLayer } from '../../../model/defaults'
import type { ArchDocument } from '../../../model/types'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { fadeDistances, isLayerGhosted, isLayerUnrevealed, resetDive, stepDive } from '../../layerDive'
import { showAndActivate, HIT_SLOP, hitReach, onAnotherPlate, onTab, registerPlate, tabResponds, tabsRespond } from './tabHit'
import type { TabScope } from './tabHit'

const free: TabScope = { tool: 'select', panHeld: false, gesture: null, exporting: false, presenting: false, diagramTransition: null }

/** Three layers, 240 apart: base (ground), middle, top. */
function stack(): ArchDocument {
  const doc = createDocument('test')
  doc.layers[0].id = 'base'
  doc.groundLayerId = 'base'
  doc.layers.push(createLayer('Middle', 1, 'middle'), createLayer('Top', 2, 'top'))
  return doc
}

beforeEach(() => {
  useDoc.getState().setDocument(stack())
  useUI.setState({ ...free, activeLayerId: 'base', focusLayerIds: [], ghostLayerIds: [], editing: null })
  resetDive()
})

afterEach(() => resetDive())

describe('when name tabs take the pointer', () => {
  it('while the pointer is free to select or connect', () => {
    expect(tabsRespond(free)).toBe(true)
    expect(tabsRespond({ ...free, tool: 'connect' })).toBe(true)
  })

  it('not with the Hand tool or Space held (the press pans), nor with a shape armed (the click drops it)', () => {
    expect(tabsRespond({ ...free, tool: 'hand' })).toBe(false)
    expect(tabsRespond({ ...free, panHeld: true })).toBe(false)
    expect(tabsRespond({ ...free, tool: 'place' })).toBe(false)
  })

  it('not during a gesture, an export or a change of diagram', () => {
    expect(tabsRespond({ ...free, gesture: 'move' })).toBe(false)
    expect(tabsRespond({ ...free, exporting: true })).toBe(false)
    expect(tabsRespond({ ...free, diagramTransition: 'entering' })).toBe(false)
  })

  it('not while presenting: in front of a room a press on a layer’s name does not change the layer in hand', () => {
    expect(tabsRespond({ ...free, presenting: true })).toBe(false)
  })

  it('only in the 3D view: in the 2D view the tabs are hidden', () => {
    expect(tabResponds('top', 0)).toBe(true)
    expect(tabResponds('top', 0.2)).toBe(true)
    expect(tabResponds('top', 1)).toBe(false)
  })

  it('also on a layer the camera has dived through: clicking its faint tab is how the layer is brought back', () => {
    const doc = useDoc.getState().doc
    // Looking straight down: the height above a layer is its distance. The layers are at 0, 240 and 480.
    const settle = (y: number) => {
      for (let i = 0; i < 120; i++) stepDive(doc, { y, forwardY: -1 }, true, 1 / 60)
    }
    const bands = fadeDistances(doc)
    const top = bands.get('top')
    const middle = bands.get('middle')
    if (!top || !middle) throw new Error('both upper layers can fade')
    // close enough for the top layer to be a ghost, still too far for the middle one to have begun to fade
    const overTop = 480 + top.end * 0.9
    expect(overTop - 240).toBeGreaterThan(middle.start)
    settle(overTop)
    expect(isLayerGhosted('top')).toBe(true)
    expect(isLayerGhosted('middle')).toBe(false)
    expect(tabResponds('top', 0)).toBe(true)
    expect(tabResponds('middle', 0)).toBe(true)
    // closer still: the middle layer is a ghost too, and its tab answers as well
    settle(240 + middle.end * 0.9)
    expect(isLayerGhosted('middle')).toBe(true)
    expect(tabResponds('top', 0)).toBe(true)
    expect(tabResponds('middle', 0)).toBe(true)
    expect(tabResponds('base', 0)).toBe(true)
    // the click makes the layer the active one, which is what brings it back (the stage pins it)
    showAndActivate('top')
    expect(useUI.getState().activeLayerId).toBe('top')
    expect(useUI.getState().pinnedLayerId).toBe('top')
  })

  it('not on a layer that has not been revealed yet: its tab is not drawn', () => {
    const doc = useDoc.getState().doc
    const top = fadeDistances(doc).get('top')
    if (!top) throw new Error('the top layer can fade')
    // Reveal on, seen from far above: only the top layer is there.
    for (let i = 0; i < 120; i++) stepDive(doc, { y: 480 + top.start * 2, forwardY: -1 }, { dive: false, reveal: true }, 1 / 60)
    expect(isLayerUnrevealed('middle')).toBe(true)
    expect(isLayerUnrevealed('base')).toBe(true)
    expect(tabResponds('top', 0)).toBe(true)
    expect(tabResponds('middle', 0)).toBe(false)
    expect(tabResponds('base', 0)).toBe(false)
  })
})

describe('how forgiving a tab is', () => {
  it('its edges forgive a few screen pixels, however small the tab is drawn', () => {
    // one tab unit covers 2 px: the slop is half as many units as pixels
    expect(hitReach(2, 25)).toBeCloseTo(HIT_SLOP / 2)
    expect(hitReach(0.5, 25)).toBeCloseTo(HIT_SLOP * 2)
  })

  it('but a tab seen edge-on does not swallow its surroundings', () => {
    expect(hitReach(0.01, 25)).toBe(25)
    expect(hitReach(0, 25)).toBe(25)
  })

  it('counts points on the plate and within reach of it', () => {
    expect(onTab(40, 12, 80, 25, 0, 0)).toBe(true)
    expect(onTab(-3, 12, 80, 25, 0, 0)).toBe(false)
    expect(onTab(-3, 12, 80, 25, 4, 4)).toBe(true)
    expect(onTab(83, 28, 80, 25, 4, 4)).toBe(true)
    expect(onTab(85, 12, 80, 25, 4, 4)).toBe(false)
    expect(onTab(40, 30, 80, 25, 4, 4)).toBe(false)
  })
})

describe('what a click on a tab does', () => {
  it('makes the layer the active one', () => {
    showAndActivate('top')
    expect(useUI.getState().activeLayerId).toBe('top')
    expect(useUI.getState().focusLayerIds).toEqual([])
  })

  it('moves focus along while layers are in focus, like a plain click in the layers panel', () => {
    useUI.setState({ focusLayerIds: ['base'] })
    showAndActivate('middle')
    expect(useUI.getState().activeLayerId).toBe('middle')
    expect(useUI.getState().focusLayerIds).toEqual(['middle'])
  })

  it('leaves the focus set alone when the layer is already part of it', () => {
    useUI.setState({ focusLayerIds: ['base', 'top'] })
    showAndActivate('top')
    expect(useUI.getState().activeLayerId).toBe('top')
    expect(useUI.getState().focusLayerIds).toEqual(['base', 'top'])
  })

  it('ignores a layer that has gone', () => {
    showAndActivate('nowhere')
    expect(useUI.getState().activeLayerId).toBe('base')
  })

  it('on the tab of a hidden layer: shows the layer in one undo step, and it comes in hand', () => {
    useDoc.getState().updateLayer('top', { visible: false })
    const steps = useDoc.getState().past.length
    showAndActivate('top')
    expect(useDoc.getState().doc.layers.find((l) => l.id === 'top')?.visible).toBe(true)
    expect(useDoc.getState().past.length).toBe(steps + 1)
    expect(useUI.getState().activeLayerId).toBe('top')
  })
})

describe('tabs that lie close together: a press on a name belongs to that name', () => {
  // Two plates one under the other on screen, as the stack shows them from above: 'base' over y 0…21, 'middle'
  // over y 16…37. A ray is stood in for by the height on screen it passes at.
  const ray = (y: number) => ({ y }) as unknown as Raycaster
  const heightOf = (raycaster: Raycaster) => (raycaster as unknown as { y: number }).y
  const plate = (from: number, to: number) => (raycaster: Raycaster) => heightOf(raycaster) >= from && heightOf(raycaster) <= to

  it('the forgiving edge of one tab gives way to the plate of another', () => {
    const forget = [registerPlate('base', plate(0, 21)), registerPlate('middle', plate(16, 37))]
    // the middle of the lower name is within the upper tab's reach (8 px), but on the lower tab's own plate
    expect(onAnotherPlate('middle', ray(10.5))).toBe(true)
    expect(onAnotherPlate('base', ray(10.5))).toBe(false)
    // where the plates overlap each is on the other's: the nearer one takes the press, as before
    expect(onAnotherPlate('middle', ray(18))).toBe(true)
    expect(onAnotherPlate('base', ray(18))).toBe(true)
    // off every plate: the forgiving edges work as they did
    expect(onAnotherPlate('middle', ray(-5))).toBe(false)
    expect(onAnotherPlate('base', ray(40))).toBe(false)
    for (const call of forget) call()
  })

  it('a tab that has gone no longer counts, and one that was replaced is not taken back by the old one', () => {
    const forgetBase = registerPlate('base', plate(0, 21))
    expect(onAnotherPlate('middle', ray(10))).toBe(true)
    const forgetAgain = registerPlate('base', plate(100, 121))
    forgetBase()
    expect(onAnotherPlate('middle', ray(10))).toBe(false)
    expect(onAnotherPlate('middle', ray(110))).toBe(true)
    forgetAgain()
    expect(onAnotherPlate('middle', ray(110))).toBe(false)
  })
})
