// @vitest-environment jsdom
import { act } from 'react'
import * as THREE from 'three'
import type { Object3D } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument, createLayer, createNode } from '../../model/defaults'
import type { ID, Layer } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { mountOnStage } from '../layerCarry/testing'
import type { TestStage } from '../layerCarry/testing'
import { resetDive } from '../layerDive'
import { LayerSheets } from '../LayerSheets'
import { ARRIVE_MS, LEAVE_MS } from '../liveChanges'
import { NodeMesh } from '../nodes/NodeMesh'
import { ACTIVE, INACTIVE } from '../stage/sheets/palette'
import { actIsOver } from '../stage/sheets/pulseTesting'
import { SHEET_DROP } from '../stage/sheets/solid'
import { stageView } from '../stage/viewState'
import { FIELD } from './field'
import { layerMotionActive, sheetsOnTheirWay, TRAVEL_MS } from './motion'
import { letGoOfACarry } from './testing'

/**
 * A layer that is made, removed or moved, on the stage: the real sheets' component and one real shape, on a
 * stage with no graphics card behind it that draws a frame when the test says and counts the frames the scene
 * asked for. Three layers 240 apart, bottom to top Base (the ground), Mid and Top, in the 3D view with the
 * sheets and the grid shown; the shape `a` stands on Top, round (100, -40) in plan, and Top is the layer in
 * hand. The wall's clock, which every motion goes by, is the test's own. A name tab is a named group here: its
 * text and its font are not this test's.
 */

vi.mock('../stage/sheets/NameTab', () => ({ NameTab: ({ showing }: { showing: { current: number } }) => <group name="name-tab" userData={{ showing }} /> }))

let stage: TestStage
let clock: number

const A = { x: 100, z: -40 }

/** One act, as the stage hears it: whatever it writes, and the act is over. */
const during = (work: () => void): Promise<void> =>
  act(async () => {
    work()
    await actIsOver()
  })

/** Several writes that are one undo step, as a command makes them. */
function inOneStep(work: () => void): void {
  useDoc.getState().begin()
  work()
  useDoc.getState().commit()
}

/** A move that makes a layer above the stack: the layer, the shape sent to it, and the layer in hand follows. Returns the layer. */
async function makeAbove(): Promise<ID> {
  let made = ''
  await during(() =>
    inOneStep(() => {
      made = useDoc.getState().addLayer({ relativeTo: 'top', where: 'above' })
      useDoc.getState().moveNodesToLayer(['a'], made)
      useUI.getState().setActiveLayer(made)
    }),
  )
  return made
}

/** Draws one frame at this moment of the wall's clock; answers how many frames the scene asked for in it. */
function frameAt(now: number): number {
  clock = now
  const before = stage.framesAsked()
  stage.frame()
  return stage.framesAsked() - before
}

/** The groups of this name that are a layer's. */
const groupsOf = (name: string, layerId: ID): Object3D[] => stage.named(name).filter((group) => group.userData.layerId === layerId)
const sheet = (layerId: ID): Object3D => groupsOf('layer-sheet', layerId)[0]
const leavingSheet = (layerId: ID): Object3D | undefined => groupsOf('layer-sheet-leaving', layerId)[0]
const part = (group: Object3D, name: string): Object3D | undefined => group.children.find((child) => child.name === name)
const lineOf = (group: Object3D, name: string) => (part(group, name) as unknown as { material: { linewidth: number; opacity: number } }).material
const washOf = (group: Object3D): number => ((part(group, 'sheet-fill') as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity
const grid = (): Object3D => stage.named('layer-grid')[0]

/** Where a point of the diagram, in plan, is drawn by a group that a field has scaled. */
const drawnAt = (group: Object3D, at: { x: number; z: number }) => ({ x: at.x * group.scale.x + group.position.x, z: at.z * group.scale.z + group.position.z })

/** Whether the group is whole and where its parts say: no scale and no offset in plan. */
const whole = (group: Object3D): boolean => group.scale.x === 1 && group.scale.z === 1 && group.position.x === 0 && group.position.z === 0

beforeEach(() => {
  clock = 1000
  vi.spyOn(performance, 'now').mockImplementation(() => clock)
  const doc = createDocument('Field')
  doc.layers = [createLayer('Base', 0, 'base'), createLayer('Mid', 1, 'mid'), createLayer('Top', 2, 'top')]
  doc.groundLayerId = 'base'
  doc.settings = { ...doc.settings, layerSpacing: 240, showLayerPlanes: true, showGrid: true }
  doc.nodes.a = createNode({ id: 'a', layerId: 'top', label: '', ...A })
  // A layer that loses its last shape goes by itself, as a step of its own (model/layersLeft.ts): that is not what this holds, so a shape stays on top, where `a` stands.
  doc.nodes.stays = createNode({ id: 'stays', layerId: 'top', label: '', ...A })
  useDoc.getState().setDocument(doc)
  useUI.setState({ appMode: 'factory', viewMode: '3d', exporting: false, presenting: false, diagramTransition: null, focusLayerIds: [], selection: { nodeIds: [], edgeIds: [] } })
  useUI.getState().setActiveLayer('top')
  resetDive()
  stageView.flat = 0
  stage = mountOnStage(
    <>
      <LayerSheets />
      <NodeMesh id="a" />
    </>,
  )
  // The first frames of a stage settle what was just mounted.
  for (let i = 0; i < 3; i++) stage.frame()
})

afterEach(() => {
  stage.unmount()
  stageView.flat = 1
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  useUI.setState({ exporting: false, presenting: false, viewMode: '2d' })
})

describe('a layer that a move makes, on the stage', () => {
  it('shows nothing of its sheet and nothing of its grid in the first frame: no frame has the layer whole before its field has opened', async () => {
    const made = await makeAbove()
    expect(useDoc.getState().doc.layers.map((layer) => layer.id)).toEqual(['base', 'mid', 'top', made])
    // Mounted, and no frame yet: whoever reads the scene now finds nothing of it shown.
    expect(sheet(made).visible).toBe(false)
    frameAt(1000)
    expect(sheet(made).visible).toBe(false)
    expect(grid().visible).toBe(false)
    for (let t = 16; t < ARRIVE_MS * FIELD.open; t += 16) {
      frameAt(1000 + t)
      expect(sheet(made).scale.x).toBeLessThan(1)
      // The grid is never wider than the field.
      expect(grid().scale.x).toBe(sheet(made).scale.x)
    }
  })

  it('opens from the shape that goes to it: while it is under its size it stands about the shape\'s place in plan, and so does its grid', async () => {
    const made = await makeAbove()
    frameAt(1000)
    frameAt(1100)
    expect(sheet(made).visible).toBe(true)
    expect(sheet(made).scale.x).toBeLessThan(0.3)
    expect(sheet(made).scale.y).toBe(1)
    for (const group of [sheet(made), grid()]) {
      expect(drawnAt(group, A).x).toBeCloseTo(A.x, 6)
      expect(drawnAt(group, A).z).toBeCloseTo(A.z, 6)
    }
    expect(sheet(made).position.y).toBe(720 - SHEET_DROP)
    frameAt(1000 + ARRIVE_MS / 2)
    expect(sheet(made).scale.x).toBeGreaterThan(0.75)
    expect(sheet(made).scale.x).toBeLessThan(1)
  })

  it('draws its rim wide while it sweeps, and at the end is the sheet in hand at rest: whole, no offset, the border and the wash of rest', async () => {
    const made = await makeAbove()
    frameAt(1000)
    frameAt(1100)
    expect(lineOf(sheet(made), 'sheet-border').linewidth).toBeCloseTo(ACTIVE.borderWidth * (1 + FIELD.rim), 6)
    expect(lineOf(sheet(made), 'sheet-glow').linewidth).toBeCloseTo(ACTIVE.glowWidth * (1 + FIELD.rim), 6)
    frameAt(1000 + ARRIVE_MS)
    frameAt(1001 + ARRIVE_MS)
    expect(layerMotionActive()).toBe(false)
    expect(whole(sheet(made))).toBe(true)
    expect(whole(grid())).toBe(true)
    expect(grid().visible).toBe(true)
    expect(grid().position.y).toBe(0)
    expect(sheet(made).visible).toBe(true)
    expect(lineOf(sheet(made), 'sheet-border').linewidth).toBe(ACTIVE.borderWidth)
    expect(lineOf(sheet(made), 'sheet-glow').linewidth).toBe(ACTIVE.glowWidth)
    expect(lineOf(sheet(made), 'sheet-glow').opacity).toBe(1)
    // The sheet that was in hand before is at rest as any other: the same wash as the lowest sheet's.
    expect(washOf(sheet('top'))).toBe(washOf(sheet('base')))
  })

  it('forms in place, out of the dashed outline a carry showed: at its size and whole from its first frame, its rim wide on the edge and then narrowing, no second rim, its grid whole', async () => {
    letGoOfACarry('a', 1)
    const made = await makeAbove()
    frameAt(1000)
    expect(sheet(made).visible).toBe(true)
    expect(whole(sheet(made))).toBe(true)
    expect(whole(grid())).toBe(true)
    expect(grid().visible).toBe(true)
    expect(part(sheet(made), 'sheet-echo')?.visible).toBe(false)
    expect(lineOf(sheet(made), 'sheet-border').linewidth).toBeCloseTo(ACTIVE.borderWidth * (1 + FIELD.rim), 6)
    const wash = washOf(sheet(made))
    expect(wash).toBeGreaterThan(0)
    for (const t of [16, 100, ARRIVE_MS / 2, ARRIVE_MS * 0.75]) {
      frameAt(1000 + t)
      expect(whole(sheet(made))).toBe(true)
      expect(whole(grid())).toBe(true)
    }
    const narrowing = lineOf(sheet(made), 'sheet-border').linewidth
    expect(narrowing).toBeGreaterThan(ACTIVE.borderWidth)
    expect(narrowing).toBeLessThan(ACTIVE.borderWidth * (1 + FIELD.rim))
    frameAt(1000 + ARRIVE_MS)
    frameAt(1001 + ARRIVE_MS)
    expect(layerMotionActive()).toBe(false)
    expect(lineOf(sheet(made), 'sheet-border').linewidth).toBe(ACTIVE.borderWidth)
    // The surface was whole from the first frame: the wash of rest, which the beats swell in between.
    expect(washOf(sheet(made))).toBeCloseTo(wash, 6)
  })

  it('sends a second, fainter rim after the first, about the same place, and has none at rest', async () => {
    const made = await makeAbove()
    frameAt(1000)
    frameAt(1000 + ARRIVE_MS * 0.45)
    const echo = part(sheet(made), 'sheet-echo')!
    expect(echo.visible).toBe(true)
    expect(echo.scale.x).toBeLessThan(0.6)
    expect(drawnAt(echo, A).x).toBeCloseTo(A.x, 6)
    expect(drawnAt(echo, A).z).toBeCloseTo(A.z, 6)
    expect(lineOf(sheet(made), 'sheet-echo').opacity).toBeCloseTo(FIELD.echoStrength, 6)
    // It has caught up before the end, and is not drawn where the two rims are one.
    frameAt(1000 + ARRIVE_MS * 0.9)
    expect(echo.visible).toBe(false)
    frameAt(1000 + ARRIVE_MS)
    frameAt(1001 + ARRIVE_MS)
    expect(part(sheet(made), 'sheet-echo')).toBeUndefined()
  })

  it('beats by its field and does not pulse as well: between the two beats the wash is the wash of rest', async () => {
    const made = await makeAbove()
    frameAt(1000)
    // The top of the first beat, and the still moment between the beats, where a pulse would be at half its strength.
    frameAt(1000 + ARRIVE_MS / 4)
    const beating = washOf(sheet(made))
    frameAt(1000 + ARRIVE_MS / 2)
    const between = washOf(sheet(made))
    frameAt(1000 + ARRIVE_MS)
    frameAt(1001 + ARRIVE_MS)
    const atRest = washOf(sheet(made))
    expect(between).toBeCloseTo(atRest, 9)
    expect(beating).toBeGreaterThan(atRest + ACTIVE.pulseFill * 0.75)
  })

  it('brings its name tab in as the rim nears the edge, and it is the tab of rest at the end', async () => {
    const made = await makeAbove()
    /** How much of the tab shows, as the sheet tells its tab. */
    const tabShows = (): number => part(sheet(made), 'name-tab')?.userData.showing.current
    frameAt(1000)
    frameAt(1100)
    expect(sheet(made).scale.x).toBeLessThan(FIELD.tabFrom)
    expect(tabShows()).toBe(0)
    frameAt(1190)
    expect(sheet(made).scale.x).toBeGreaterThan(FIELD.tabFrom)
    expect(tabShows()).toBeGreaterThan(0)
    expect(tabShows()).toBeLessThan(1)
    frameAt(1000 + ARRIVE_MS)
    frameAt(1001 + ARRIVE_MS)
    expect(tabShows()).toBe(1)
  })

  it('stands whole in the frame a capture draws, though the capture began in the middle of the forming', async () => {
    const made = await makeAbove()
    frameAt(1000)
    frameAt(1100)
    expect(sheet(made).scale.x).toBeLessThan(1)
    act(() => useUI.setState({ exporting: true }))
    frameAt(1101)
    expect(whole(sheet(made))).toBe(true)
    expect(sheet(made).visible).toBe(true)
    expect(whole(grid())).toBe(true)
    expect(layerMotionActive()).toBe(false)
  })

  it('asks for a frame in every frame while it forms, for one more when it stands whole, and for none after', async () => {
    await makeAbove()
    expect(layerMotionActive()).toBe(true)
    expect(frameAt(1000)).toBeGreaterThanOrEqual(1)
    expect(frameAt(1200)).toBeGreaterThanOrEqual(1)
    expect(frameAt(1000 + ARRIVE_MS - 1)).toBeGreaterThanOrEqual(1)
    expect(frameAt(1000 + ARRIVE_MS)).toBeGreaterThanOrEqual(1)
    expect(layerMotionActive()).toBe(true)
    expect(frameAt(1001 + ARRIVE_MS)).toBe(0)
    expect(layerMotionActive()).toBe(false)
    expect(frameAt(2000)).toBe(0)
  })
})

describe('a layer that comes without being the one in hand (Redo of a making, Undo of a delete, a script)', () => {
  /** A layer above the stack, made by an act that leaves Top in hand. */
  async function comes(): Promise<ID> {
    let made = ''
    await during(() => (made = useDoc.getState().addLayer({ relativeTo: 'top', where: 'above' })))
    return made
  }

  it('forms lit, as the sheet in hand is, and says of itself that it is not in hand', async () => {
    const made = await comes()
    frameAt(1000)
    frameAt(1100)
    expect(sheet(made).userData.active).toBe(false)
    expect(lineOf(sheet(made), 'sheet-border').linewidth).toBeCloseTo(ACTIVE.borderWidth * (1 + FIELD.rim), 6)
    expect(lineOf(sheet(made), 'sheet-glow').opacity).toBeGreaterThan(0.9)
    expect(washOf(sheet(made))).toBeGreaterThan(washOf(sheet('base')))
    // It opens from the middle of the sheets: no shape went to it.
    expect(sheet(made).scale.x).toBeLessThan(0.3)
    // The grid stays with the layer in hand, which is another: whole.
    expect(whole(grid())).toBe(true)
    expect(grid().visible).toBe(true)
  })

  it('lets its light go as its rim narrows: the last frame of the forming is within a step of the sheet at rest, and nothing jumps', async () => {
    const made = await comes()
    frameAt(1000)
    // The last frame of a film of sixty a second.
    frameAt(1000 + ARRIVE_MS - 16)
    expect(lineOf(sheet(made), 'sheet-border').linewidth).toBeLessThan(INACTIVE.borderWidth + 0.5)
    expect(lineOf(sheet(made), 'sheet-glow').opacity).toBeLessThan(0.1)
    expect(Math.abs(washOf(sheet(made)) - washOf(sheet('base')))).toBeLessThan(0.01)
    frameAt(1000 + ARRIVE_MS)
    frameAt(1001 + ARRIVE_MS)
    expect(lineOf(sheet(made), 'sheet-border').linewidth).toBe(INACTIVE.borderWidth)
    expect(part(sheet(made), 'sheet-glow')).toBeUndefined()
    expect(washOf(sheet(made))).toBe(washOf(sheet('base')))
  })

  it('swells its own border and wears no light while the stage is presented: there every sheet is drawn alike', async () => {
    act(() => useUI.setState({ presenting: true }))
    const made = await comes()
    frameAt(1000)
    frameAt(1100)
    expect(part(sheet(made), 'sheet-glow')).toBeUndefined()
    expect(part(sheet(made), 'sheet-echo')).toBeUndefined()
    expect(lineOf(sheet(made), 'sheet-border').linewidth).toBeCloseTo(INACTIVE.borderWidth * (1 + FIELD.rim), 6)
    expect(sheet(made).scale.x).toBeLessThan(0.3)
  })

  it('forms nothing when it comes hidden: its tag is there at once', async () => {
    const hidden: Layer = { ...createLayer('Hidden', 3, 'hidden'), visible: false }
    await during(() => useDoc.setState({ doc: { ...useDoc.getState().doc, layers: [...useDoc.getState().doc.layers, hidden] } }))
    expect(layerMotionActive()).toBe(false)
    expect(sheetsOnTheirWay().forming).toEqual([])
    frameAt(1000)
    expect(groupsOf('layer-tag', 'hidden')).toHaveLength(1)
    expect(whole(groupsOf('layer-tag', 'hidden')[0])).toBe(true)
  })
})

describe('where no sheet is drawn, nothing forms', () => {
  it('leaves the grid whole, in its place and shown in the flat view: there it is the whiteboard', async () => {
    act(() => useUI.setState({ viewMode: '2d' }))
    stageView.flat = 1
    const made = await makeAbove()
    expect(sheetsOnTheirWay().forming).toEqual([])
    for (const t of [0, 16, 100, 300, ARRIVE_MS]) {
      frameAt(1000 + t)
      expect(whole(grid())).toBe(true)
      expect(grid().visible).toBe(true)
      expect(grid().position.y).toBe(0)
      expect(sheet(made).visible).toBe(false)
    }
  })

  it('leaves the grid whole and shown with "Show sheets" off', async () => {
    await during(() => useDoc.getState().updateSettings({ showLayerPlanes: false }))
    await makeAbove()
    expect(sheetsOnTheirWay().forming).toEqual([])
    for (const t of [0, 16, 100, 300, ARRIVE_MS]) {
      frameAt(1000 + t)
      expect(whole(grid())).toBe(true)
      expect(grid().visible).toBe(true)
    }
  })

  it('is whole in the first frame for a person who asked for less motion, and asks for no frame', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('prefers-reduced-motion: reduce') }))
    const made = await makeAbove()
    expect(layerMotionActive()).toBe(false)
    frameAt(1000)
    expect(whole(sheet(made))).toBe(true)
    expect(sheet(made).visible).toBe(true)
    expect(lineOf(sheet(made), 'sheet-border').linewidth).toBe(ACTIVE.borderWidth)
  })
})

describe('a layer that is removed, on the stage', () => {
  /** "Delete layer" on Top, the layer in hand, with its shape. */
  const deleteTop = () => during(() => useDoc.getState().removeLayer('top'))

  it('holds its leaving sheet in the first frame after the act, at the old height and whole: no frame has neither the sheet nor its leaving picture', async () => {
    await deleteTop()
    // Before any frame: the sheet is off the stage and its leaving picture is on it.
    expect(groupsOf('layer-sheet', 'top')).toEqual([])
    expect(leavingSheet('top')).toBeDefined()
    frameAt(1000)
    const leaving = leavingSheet('top')!
    expect(leaving.visible).toBe(true)
    expect(leaving.position.y).toBe(480 - SHEET_DROP)
    expect(whole(leaving)).toBe(true)
    // Lit, as it was in hand.
    expect(lineOf(leaving, 'sheet-border').linewidth).toBe(ACTIVE.borderWidth)
  })

  it('closes toward the middle of its shapes with its rim wide, shows nothing from the end of a leave on, and is out of the scene when the stage is at rest', async () => {
    await deleteTop()
    frameAt(1000)
    frameAt(1000 + LEAVE_MS * 0.75)
    const leaving = leavingSheet('top')!
    expect(leaving.scale.x).toBeLessThan(0.5)
    expect(drawnAt(leaving, A).x).toBeCloseTo(A.x, 6)
    expect(drawnAt(leaving, A).z).toBeCloseTo(A.z, 6)
    expect(lineOf(leaving, 'sheet-border').linewidth).toBeCloseTo(ACTIVE.borderWidth * (1 + FIELD.rim), 6)
    frameAt(1000 + LEAVE_MS)
    // The frame that finds its end draws nothing of it, mounted or not; React takes it off before the frame at rest.
    expect(leaving.visible).toBe(false)
    expect(leavingSheet('top')).toBeUndefined()
    expect(layerMotionActive()).toBe(true)
    frameAt(1001 + LEAVE_MS)
    expect(layerMotionActive()).toBe(false)
    expect(stage.named('layer-sheet-leaving')).toEqual([])
    expect(frameAt(2000)).toBe(0)
  })

  it('has no name tab, takes no ray though its layer was a floor, and has a draw order no live sheet has', async () => {
    await during(() => useDoc.getState().updateLayer('top', { solid: 1 }))
    frameAt(1000)
    // What a ray from straight above the shape finds of a sheet: the stage has no renderer to place its parts in the world.
    const hits = (group: Object3D) => {
      stage.scene().updateMatrixWorld(true)
      return new THREE.Raycaster(new THREE.Vector3(A.x, 2000, A.z), new THREE.Vector3(0, -1, 0)).intersectObject(group, true)
    }
    expect(hits(sheet('top')).length).toBeGreaterThan(0)
    await deleteTop()
    frameAt(1100)
    const leaving = leavingSheet('top')!
    expect(leaving.visible).toBe(true)
    expect(part(leaving, 'name-tab')).toBeUndefined()
    expect(hits(leaving)).toEqual([])
    const orders = (group: Object3D) => group.children.map((child) => child.renderOrder)
    const live = new Set(stage.named('layer-sheet').flatMap(orders))
    expect(orders(leaving).length).toBeGreaterThan(0)
    for (const order of orders(leaving)) expect(live.has(order)).toBe(false)
  })

  it('counts the sheets as before: one `layer-sheet` for each layer that is shown, the leaving one never among them', async () => {
    await deleteTop()
    frameAt(1000)
    expect(stage.named('layer-sheet').map((group) => group.userData.layerId)).toEqual(['base', 'mid'])
    expect(stage.named('layer-sheet-leaving')).toHaveLength(1)
  })

  it('opens again, lit, from the middle of its shapes when the delete is taken back, and closes from as far as it had opened when it is deleted again', async () => {
    await deleteTop()
    frameAt(1000)
    frameAt(1000 + LEAVE_MS)
    frameAt(1001 + LEAVE_MS)
    clock = 2000
    await during(() => useDoc.getState().undo())
    frameAt(2000)
    frameAt(2100)
    expect(sheet('top').scale.x).toBeLessThan(0.3)
    expect(drawnAt(sheet('top'), A).x).toBeCloseTo(A.x, 6)
    expect(lineOf(sheet('top'), 'sheet-border').linewidth).toBeCloseTo(ACTIVE.borderWidth * (1 + FIELD.rim), 6)
    const reached = sheet('top').scale.x
    await during(() => useDoc.getState().redo())
    frameAt(2100)
    expect(leavingSheet('top')!.scale.x).toBeCloseTo(reached, 9)
    frameAt(2116)
    expect(leavingSheet('top')!.scale.x).toBeLessThan(reached)
  })

  it('closes and opens with its own look when the layer is outline only: no surface, and both rims striped as its edge is', async () => {
    await during(() => useDoc.getState().updateLayer('top', { outlineOnly: true }))
    frameAt(1000)
    const striped = (group: Object3D, name: string): boolean => (part(group, name) as unknown as { material: { dashed: boolean } }).material.dashed
    expect(striped(sheet('top'), 'sheet-border')).toBe(true)
    await deleteTop()
    frameAt(1000)
    frameAt(1000 + LEAVE_MS / 2)
    const leaving = leavingSheet('top')!
    expect(part(leaving, 'sheet-fill')).toBeUndefined()
    expect(part(leaving, 'sheet-glow')).toBeUndefined()
    expect(striped(leaving, 'sheet-border')).toBe(true)
    expect(striped(leaving, 'sheet-echo')).toBe(true)
    expect(lineOf(leaving, 'sheet-border').linewidth).toBeGreaterThan(ACTIVE.borderWidth)
    frameAt(1000 + LEAVE_MS)
    frameAt(1001 + LEAVE_MS)
    clock = 2000
    await during(() => useDoc.getState().undo())
    frameAt(2000)
    frameAt(2100)
    expect(part(sheet('top'), 'sheet-fill')).toBeUndefined()
    expect(striped(sheet('top'), 'sheet-border')).toBe(true)
    expect(sheet('top').scale.x).toBeLessThan(0.3)
  })

  it('leaves no sheet for a hidden layer, in the flat view, with "Show sheets" off, in a capture, or for a person who asked for less motion', async () => {
    const none = async (before: () => void | Promise<void>) => {
      await before()
      await deleteTop()
      expect(sheetsOnTheirWay().leaving).toEqual([])
      frameAt(clock)
      expect(stage.named('layer-sheet-leaving')).toEqual([])
      await during(() => useDoc.getState().undo())
      frameAt(clock + ARRIVE_MS)
      frameAt(clock + 1)
    }
    await none(() => during(() => useDoc.getState().updateLayer('top', { visible: false })))
    await during(() => useDoc.getState().updateLayer('top', { visible: true }))
    await none(() => act(() => useUI.setState({ viewMode: '2d' })))
    act(() => useUI.setState({ viewMode: '3d' }))
    await none(() => during(() => useDoc.getState().updateSettings({ showLayerPlanes: false })))
    await during(() => useDoc.getState().updateSettings({ showLayerPlanes: true }))
    await none(() => act(() => useUI.setState({ exporting: true })))
    act(() => useUI.setState({ exporting: false }))
    await none(() => void vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('prefers-reduced-motion: reduce') })))
  })
})

describe('in the flat view, where a layer slid under its shapes', () => {
  beforeEach(() => {
    act(() => useUI.setState({ viewMode: '2d' }))
    stageView.flat = 1
  })

  it.each([
    ['a layer was added in the middle of the stack', () => void useDoc.getState().addLayer({ relativeTo: 'base', where: 'above' })],
    ['a layer under them was deleted', () => useDoc.getState().removeLayer('mid')],
    ['the layer under theirs was moved up the stack', () => useDoc.getState().moveLayer('mid', 2)],
  ])('draws no ring and keeps every shape at its size when %s: nothing was sent anywhere', async (_, change) => {
    await during(change)
    // The shape's layer stands at another height, so the shape rides: it is on its way, and it travels nowhere.
    expect(layerMotionActive()).toBe(true)
    for (const t of [0, 16, 100, TRAVEL_MS / 2, 300, TRAVEL_MS, TRAVEL_MS + 1]) {
      frameAt(1000 + t)
      expect(stage.named('travel-ring')).toEqual([])
      expect(stage.named('node:a')[0].scale.toArray()).toEqual([1, 1, 1])
    }
    expect(layerMotionActive()).toBe(false)
  })
})

describe('the layers that stand at another height for it', () => {
  it('slide there with their shapes, a sheet and the shape on it in one picture in every frame', async () => {
    // "Add layer above" on Base: Mid and Top, with the shape on Top, stand one layer higher.
    await during(() => useDoc.getState().addLayer({ relativeTo: 'base', where: 'above' }))
    const shape = () => stage.named('node:a')[0].position.y
    frameAt(1000)
    expect(sheet('top').position.y).toBe(480 - SHEET_DROP)
    expect(sheet('mid').position.y).toBe(240 - SHEET_DROP)
    expect(shape()).toBe(480)
    for (const t of [16, 100, TRAVEL_MS / 2, 300]) {
      frameAt(1000 + t)
      expect(shape() - sheet('top').position.y).toBeCloseTo(SHEET_DROP, 9)
      expect(sheet('top').position.y - sheet('mid').position.y).toBeCloseTo(240, 9)
    }
    frameAt(1000 + TRAVEL_MS / 2)
    expect(sheet('top').position.y).toBeCloseTo(600 - SHEET_DROP, 6)
    frameAt(1000 + ARRIVE_MS)
    frameAt(1001 + ARRIVE_MS)
    expect(sheet('top').position.y).toBe(720 - SHEET_DROP)
    expect(shape()).toBe(720)
    expect(stage.named('travel-outline')).toEqual([])
    expect(stage.named('travel-upright')).toEqual([])
  })

  it('carry the grid of the layer in hand with them', async () => {
    await during(() => useDoc.getState().addLayer({ relativeTo: 'base', where: 'above' }))
    frameAt(1000)
    expect(grid().position.y).toBe(-240)
    frameAt(1000 + TRAVEL_MS / 2)
    expect(grid().position.y).toBeCloseTo(-120, 6)
    frameAt(1000 + ARRIVE_MS)
    frameAt(1001 + ARRIVE_MS)
    expect(grid().position.y).toBe(0)
  })
})
