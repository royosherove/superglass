// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { bridge } from '../bridge'
import { standInStage } from '../overlay/testing/fakeStage'
import { CUBE_CORNER } from '../stage/constants'
import type { StagePart } from '../stage/math'
import { followActiveLayer } from '../stage/sheets/pulse'
import { actIsOver } from '../stage/sheets/pulseTesting'
import { followLayerMotion } from './follow'

/**
 * A landing place behind something that stands on the stage: the view follows wherever the place is not whole
 * where a thing can be seen. Everything between the send and the camera is the app's own here (./follow.ts,
 * ./landing.ts, stage/freeNow.ts, stage/freePart.ts, the rig's corners); the page's boxes, the stage's size and
 * the camera are this test's. The cases are generated: every thing that can cover a landing place, a landing
 * box under it, half under it over each of its edges, and beside it on each of its sides.
 */

/** The stage of a window of 1280 x 720 px with the side panel open, and what stands on it there, in the stage's pixels. */
const STAGE = { width: 932, height: 614 }
const PLAYBACK = { x: 393, y: 564, width: 146, height: 38 }
const PRESENTING = { x: 588, y: 564, width: 68, height: 38 }
const CAMERA = { x: 662, y: 520, width: 258, height: 38 }
const ZOOM = { x: 662, y: 564, width: 258, height: 38 }
const LEGEND = { x: 12, y: 522, width: 154, height: 34 }
const BARS = [PLAYBACK, PRESENTING, CAMERA, ZOOM, LEGEND]
/** The open view's card hangs from the top along the left; a shape's card can stand along the right, under the view cube. */
const CARD_LEFT = { x: 12, y: 12, width: 320, height: 400 }
const CARD_RIGHT = { x: 600, y: 130, width: 320, height: 300 }
/** The view cube is the scene's own drawing: the corner it keeps as it turns. */
const CUBE = { x: STAGE.width - CUBE_CORNER.width, y: 0, ...CUBE_CORNER }

/** The landing box: the body of the one shape, as this test's stage draws it (a unit of the ground is a pixel, seen from above). */
const BODY = { width: 24, depth: 20 }
/** How far beside a thing a landing box stands: the air a bar or a card keeps round itself. */
const AIR = 16

type Side = 'above' | 'below' | 'left' | 'right'
const SIDES: readonly Side[] = ['above', 'below', 'left', 'right']

const middleOf = (thing: StagePart) => ({ x: thing.x + thing.width / 2, z: thing.y + thing.height / 2 })

/** The middle of a landing box on that side of a thing: its near edge `gap` px off the thing, or, with no gap said, its middle on the thing's edge (half under it). */
function beside(thing: StagePart, side: Side, gap?: number): { x: number; z: number } {
  const middle = middleOf(thing)
  const reach = gap === undefined ? 0 : gap + (side === 'above' || side === 'below' ? BODY.depth : BODY.width) / 2
  if (side === 'above') return { ...middle, z: thing.y - reach }
  if (side === 'below') return { ...middle, z: thing.y + thing.height + reach }
  return side === 'left' ? { ...middle, x: thing.x - reach } : { ...middle, x: thing.x + thing.width + reach }
}

const page = vi.hoisted(() => ({ asked: [] as string[][], boxes: [] as { x: number; y: number; width: number; height: number }[] }))

vi.mock('../../commands/context', async (original) => ({ ...(await original<object>()), revealNodes: (ids: readonly string[]) => page.asked.push([...ids]) }))
vi.mock('../factory/stageText', async (original) => ({ ...(await original<object>()), stageBars: () => page.boxes }))
vi.mock('../stage/Rig', () => ({ drawnAtRest: () => null }))
vi.mock('../bridge', async (original) => ({
  ...(await original<object>()),
  stageOnPage: () => ({ width: 932, height: 614, toPage: (x: number, y: number) => ({ x, y }) }),
  worldToScreen: (point: { x: number; z: number }) => ({ x: point.x, y: point.z, behind: false }),
}))

describe('a landing place behind something that stands on the stage', () => {
  let stopActs: () => void
  let stop: () => void
  let base: string
  let upper: string

  beforeEach(() => {
    useDoc.getState().newDocument('covered')
    base = useDoc.getState().doc.layers[0].id
    upper = useDoc.getState().addLayer({ relativeTo: base, where: 'above' })
    // A layer that loses its last shape goes by itself, as a step of its own (model/layersLeft.ts): that is not what this holds, so a shape stays on the layer the others leave.
    useDoc.getState().addNode({ id: 'stays', layerId: base })
    useUI.setState({ appMode: 'factory', viewMode: '3d', showUI: true, exporting: false, presenting: false, diagramTransition: null })
    standInStage({ size: STAGE })
    Object.assign(page, { asked: [], boxes: BARS })
    stopActs = followActiveLayer(() => {})
    stop = followLayerMotion(() => {})
  })

  afterEach(() => {
    stop()
    stopActs()
    bridge.store = null
  })

  /** Whether the camera is asked for a shape that a hand sends up a layer and that lands with its body's middle there. */
  const followsAt = async (at: { x: number; z: number }) => {
    page.asked = []
    const id = useDoc.getState().addNode({ layerId: base, x: at.x, z: at.z, size: { ...BODY, height: 10 } })
    await actIsOver()
    window.dispatchEvent(new Event('keydown'))
    useDoc.getState().moveNodesToLayer([id], upper)
    await actIsOver()
    return page.asked.length > 0
  }

  /** The sides of a thing on which a landing box that stands beside it is left where it landed. */
  const sidesLeftAlone = async (thing: StagePart) => {
    const left: Side[] = []
    for (const side of SIDES) if (!(await followsAt(beside(thing, side, AIR)))) left.push(side)
    return left
  }

  it('leaves the view where the landing place is whole in the free part of the stage', async () => {
    expect(await followsAt({ x: 466, z: 300 })).toBe(false)
  })

  describe.each<[string, StagePart, StagePart[], Side[]]>([
    // What stands there, the boxes on the page with it, and the sides on which a place beside it can be seen whole.
    ['the playback bar', PLAYBACK, BARS, ['above']],
    ['the bar of "Full screen and presenting"', PRESENTING, BARS, ['above']],
    ['the Camera bar', CAMERA, BARS, ['above', 'left']],
    // In the view buttons' corner under the Camera bar, with the bar of "Full screen and presenting" on its left.
    ['the bar of "Zoom and grid"', ZOOM, BARS, []],
    ['the legend', LEGEND, BARS, ['above', 'right']],
    ['the view cube', CUBE, BARS, ['below', 'left']],
    // A card takes its side of the stage whole: over it and under it nothing is in the free part.
    ['the open view\'s card along the left', CARD_LEFT, [...BARS, CARD_LEFT], ['right']],
    ['a card along the right', CARD_RIGHT, [...BARS, CARD_RIGHT], ['left']],
  ])('%s', (_name, thing, boxes, seenBeside) => {
    beforeEach(() => {
      page.boxes = boxes
    })

    it('is followed by the view where the landing place lies under it', async () => {
      expect(await followsAt(middleOf(thing))).toBe(true)
    })

    it.each(SIDES)('is followed by the view where the landing place lies half under it, over its edge %s', async (side) => {
      expect(await followsAt(beside(thing, side))).toBe(true)
    })

    it('leaves the view where the landing place stands beside it and can be seen whole', async () => {
      expect(await sidesLeftAlone(thing)).toEqual(seenBeside)
    })
  })

  it('counts no bar and no card while the interface is hidden: nothing floats there, and the view cube alone keeps its corner', async () => {
    useUI.setState({ showUI: false })
    expect(await followsAt(middleOf(PLAYBACK))).toBe(false)
    expect(await followsAt(middleOf(CAMERA))).toBe(false)
    expect(await followsAt(middleOf(CUBE))).toBe(true)
  })
})
