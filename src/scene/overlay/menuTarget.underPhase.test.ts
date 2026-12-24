import { afterEach, describe, expect, it, vi } from 'vitest'
import { pressPhase } from '../../commands/phaseShownTestkit'
import { NOTHING_WORN } from '../../factory/story/looksAt'
import { createDocument, createEdge, createLayer, createNode } from '../../model/defaults'
import { group } from '../../model/group'
import type { ArchDocument, ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { wearOnStage } from '../../store/shapeOnStage'
import { useUI } from '../../store/uiStore'
import { bridge } from '../bridge'
import { pointedAt, selectTarget, targetByKey, targetOf } from './menuTarget'
import type { MenuTarget, Point } from './menuTarget'
import { mountFakeStage } from './testing/fakeStage'

/*
 * With a later phase shown, the right-click menu goes by each shape where that phase draws it: the menu asked by
 * its key, a right click on a handle of the selection and a long press. With the first phase shown, with none
 * shown and in a drawing without phases every answer is the one of the file.
 */

/** The drawing of each asking of the router, in the order of the askings. */
const routed = vi.hoisted(() => ({ of: [] as unknown[] }))
vi.mock('../../geometry/routing', async (original) => {
  const routing = await original<typeof import('../../geometry/routing')>()
  const getRoutes: typeof routing.getRoutes = (doc, ...rest) => {
    routed.of.push(doc)
    return routing.getRoutes(doc, ...rest)
  }
  return { ...routing, getRoutes }
})

const EARLY = 'ph_early'
const LATE = 'ph_late'

/** A small pottery. The kiln stands elsewhere from the late phase on, the rack is larger from it on, the shed is gone from it. */
const WHEEL = 'n_wheel'
const KILN = 'n_kiln'
const RACK = 'n_rack'
const SHED = 'n_shed'
const TO_KILN = 'e_wheel_kiln'

const KILN_LATE = { x: 100, z: -180 }
const RACK_LATE = { width: 300, depth: 180 }

/**
 * The pottery with its two phases; `late` in the file: the same drawing as the late phase draws it, said by the
 * file itself and with no phases, so that an answer under the late phase is held against an answer of a file.
 */
function pottery(how: 'in phases' | 'late in the file' | 'without phases'): ArchDocument {
  const doc = createDocument('Pottery')
  const floor = createLayer('Floor', 0, 'l_floor')
  doc.layers = [floor]
  doc.groundLayerId = floor.id
  const shape = (id: ID, label: string, x: number, z: number) => {
    doc.nodes[id] = createNode({ id, label, layerId: floor.id, x, z, size: { width: 160, depth: 80 } })
    return doc.nodes[id]
  }
  shape(WHEEL, 'Wheel', -250, 0)
  const kiln = shape(KILN, 'Kiln', 100, 150)
  const rack = shape(RACK, 'Rack', -250, -200)
  const shed = shape(SHED, 'Shed', 280, 0)
  const line = createEdge({ id: TO_KILN, source: WHEEL, target: KILN, sourceSide: 'e', targetSide: 'w', waypoints: [{ x: -75, z: 0 }, { x: -75, z: 150 }] })
  doc.edges[TO_KILN] = line
  if (how === 'in phases') {
    doc.phases = [{ id: EARLY, name: 'Early' }, { id: LATE, name: 'Late' }]
    kiln.later = [{ from: LATE, position: { ...KILN_LATE } }]
    rack.later = [{ from: LATE, size: { ...RACK_LATE } }]
    shed.until = LATE
  }
  if (how === 'late in the file') {
    kiln.position = { ...KILN_LATE }
    rack.size = { ...rack.size, ...RACK_LATE }
    delete line.waypoints
  }
  return doc
}

/** Opens a drawing on the stand-in stage (a unit of the drawing is a pixel, its origin at pixel 400, 300) with that phase shown, as a press shows it. */
function open(drawing: ArchDocument, phase: ID | null, hovered = 0): void {
  useDoc.getState().setDocument(drawing)
  pressPhase(phase)
  mountFakeStage({ hovered })
}

const startUi = useUI.getState()

afterEach(() => {
  wearOnStage(NOTHING_WORN)
  pressPhase(null)
  bridge.store = null
  useUI.setState(startUi, true)
})

/** Where the menu by its key opens for that selection, to the pixel, and for what. */
function byKey(nodeIds: ID[], edgeIds: ID[] = []): { target: MenuTarget; at: Point } | null {
  useUI.getState().select({ nodeIds, edgeIds })
  const asked = targetByKey()
  return asked && { target: asked.target, at: { x: Math.round(asked.at.x), y: Math.round(asked.at.y) } }
}

/** What a right click at that point is on while that shape is selected, the pointer on something of the scene and nothing hovered: a handle, if any. */
function onHandleOf(selected: ID, at: Point): MenuTarget {
  useUI.getState().select({ nodeIds: [selected], edgeIds: [] })
  return targetOf({ nodeId: null, edgeId: null, onSceneObject: true }, at)
}

const of = (id: ID): MenuTarget => ({ type: 'node', id })
const CANVAS: MenuTarget = { type: 'empty' }

/** The kiln's body: its middle where the file has it and where the late phase draws it. */
const KILN_IN_FILE = { x: 500, y: 450 }
const KILN_AS_LATE = { x: 500, y: 120 }
/** 30 px outside a corner of the kiln's frame, at each of the two places: within the reach of a handle of the one, far from the other. */
const BY_KILN_IN_FILE = { x: 610, y: 520 }
const BY_KILN_AS_LATE = { x: 610, y: 50 }
/** 50 px south of the rack as the late phase draws it, 100 px south of the rack of the file. */
const BY_LARGER_RACK = { x: 150, y: 240 }
/** The middle of the frame round the wheel and the kiln, at each of the kiln's two places. */
const BOTH_IN_FILE = { x: 325, y: 375 }
const BOTH_AS_LATE = { x: 325, y: 210 }
/** The line of the file from the wheel to the kiln: a point of its stretch between the two bends, and its middle. */
const ON_LINE_IN_FILE = { x: 325, y: 375 }
const MIDDLE_OF_LINE_IN_FILE = { x: 325, y: 438 }

/** The middle of the line to the kiln in a drawing whose file has it so. */
function middleOfLineIn(how: 'late in the file' | 'without phases'): Point {
  open(pottery(how), null)
  return byKey([], [TO_KILN])!.at
}

describe('with a later phase shown, the right-click menu goes by the shape where that phase draws it', () => {
  it('opens by its key at the middle of the selected shape as drawn', () => {
    open(pottery('in phases'), LATE)
    expect(byKey([KILN])).toEqual({ target: of(KILN), at: KILN_AS_LATE })
  })

  it('opens by its key at the middle of the frame round several selected shapes as drawn', () => {
    open(pottery('in phases'), LATE)
    expect(byKey([KILN, WHEEL])).toEqual({ target: of(KILN), at: BOTH_AS_LATE })
  })

  it('opens by its key at the middle of a selected connector as its line is drawn to the shape that stands elsewhere', () => {
    const asDrawn = middleOfLineIn('late in the file')
    expect(asDrawn).not.toEqual(middleOfLineIn('without phases'))
    open(pottery('in phases'), LATE)
    expect(byKey([], [TO_KILN])).toEqual({ target: { type: 'edge', id: TO_KILN }, at: asDrawn })
  })

  it('takes a right click by the frame as drawn for one on a handle, and one by the place of the file for the canvas', () => {
    open(pottery('in phases'), LATE, 1)
    expect(onHandleOf(KILN, BY_KILN_AS_LATE)).toEqual(of(KILN))
    expect(onHandleOf(KILN, BY_KILN_IN_FILE)).toEqual(CANVAS)
  })

  it('takes a right click by the larger frame of a shape that is larger in that phase for one on a handle', () => {
    open(pottery('in phases'), LATE, 1)
    expect(onHandleOf(RACK, BY_LARGER_RACK)).toEqual(of(RACK))
  })

  it('finds under a finger the shape at its body as drawn, and nothing where the file has it', () => {
    open(pottery('in phases'), LATE)
    expect(pointedAt(KILN_AS_LATE)).toEqual({ nodeId: KILN, edgeId: null, onSceneObject: true })
    expect(pointedAt(KILN_IN_FILE)).toEqual({ nodeId: null, edgeId: null, onSceneObject: false })
  })

  it('finds under a finger the connector on its line as drawn, and none on the line of the file', () => {
    const asDrawn = middleOfLineIn('late in the file')
    const inFile = middleOfLineIn('without phases')
    open(pottery('in phases'), LATE)
    expect(pointedAt(asDrawn).edgeId).toBe(TO_KILN)
    expect(pointedAt(inFile).edgeId).toBeNull()
  })

  it('opens the menu of the shape for a long press on its body as drawn', () => {
    open(pottery('in phases'), LATE)
    expect(targetOf(pointedAt(KILN_AS_LATE), KILN_AS_LATE)).toEqual(of(KILN))
  })
})

/** Every answer above, asked of the stage as it stands. */
function answers() {
  return {
    one: byKey([KILN]),
    several: byKey([KILN, WHEEL]),
    line: byKey([], [TO_KILN]),
    byFrameInFile: onHandleOf(KILN, BY_KILN_IN_FILE),
    byFrameAsLate: onHandleOf(KILN, BY_KILN_AS_LATE),
    byLargerFrame: onHandleOf(RACK, BY_LARGER_RACK),
    fingerInFile: pointedAt(KILN_IN_FILE),
    fingerAsLate: pointedAt(KILN_AS_LATE),
    fingerOnLine: pointedAt(ON_LINE_IN_FILE).edgeId,
    longPress: targetOf(pointedAt(KILN_IN_FILE), KILN_IN_FILE),
  }
}

/** What the file says: the kiln south of the wheel's row, the rack at its small size, the line with its two bends. */
const OF_THE_FILE: ReturnType<typeof answers> = {
  one: { target: of(KILN), at: KILN_IN_FILE },
  several: { target: of(KILN), at: BOTH_IN_FILE },
  line: { target: { type: 'edge', id: TO_KILN }, at: MIDDLE_OF_LINE_IN_FILE },
  byFrameInFile: of(KILN),
  byFrameAsLate: CANVAS,
  byLargerFrame: CANVAS,
  fingerInFile: { nodeId: KILN, edgeId: null, onSceneObject: true },
  fingerAsLate: { nodeId: null, edgeId: null, onSceneObject: false },
  fingerOnLine: TO_KILN,
  longPress: of(KILN),
}

describe('where no later phase is shown, the right-click menu goes by the file', () => {
  it.each([
    { stage: 'no phase shown', how: 'in phases', phase: null },
    { stage: 'the first phase shown', how: 'in phases', phase: EARLY },
    { stage: 'a drawing without phases', how: 'without phases', phase: null },
  ] as const)('with $stage', ({ how, phase }) => {
    open(pottery(how), phase, 1)
    expect(answers()).toEqual(OF_THE_FILE)
  })

  it('moves no frame for a look that a story has a shape wear', () => {
    open(pottery('in phases'), null, 1)
    const bare = answers()
    wearOnStage(new Map([[KILN, { label: 'Fired', style: { fill: '#aa5500' } }]]))
    expect(answers()).toEqual(bare)
  })
})

describe('what stays as it is with a later phase shown', () => {
  it('asks the router with one drawing for a hundred askings of the menu by its key', () => {
    open(pottery('in phases'), LATE)
    useUI.getState().select({ nodeIds: [], edgeIds: [TO_KILN] })
    routed.of.length = 0
    for (let asking = 0; asking < 100; asking++) targetByKey()
    expect(routed.of).toHaveLength(100)
    expect(new Set(routed.of).size).toBe(1)
  })

  it('selects with a shape the group that a press on it picks', () => {
    const drawing = pottery('in phases')
    group(drawing, [KILN, WHEEL], 'u_fire')
    open(drawing, LATE)
    selectTarget(of(KILN))
    expect([...useUI.getState().selection.nodeIds].sort()).toEqual([KILN, WHEEL])
  })

  it('answers a selected shape that is gone from the phase shown where the file has it', () => {
    open(pottery('in phases'), LATE, 1)
    expect(byKey([SHED])).toEqual({ target: of(SHED), at: { x: 680, y: 300 } })
    expect(onHandleOf(SHED, { x: 790, y: 370 })).toEqual(of(SHED))
  })
})
