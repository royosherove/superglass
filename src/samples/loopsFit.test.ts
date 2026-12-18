import { describe, expect, it } from 'vitest'
import { PICTURE_SIZE } from '../api/pictureNames'
import { fitFrame, framedPoints } from '../export/capture'
import { layoutHomeLoops } from '../geometry/homeLoopLayout'
import { dropHomeLoops, homeLoopsOf } from '../model/homeLoop'
import type { ArchDocument } from '../model/types'
import { drawLoop, loopsToDraw } from '../scene/homeLoops/sheaves'
import { boxCorners, fitBox } from '../scene/stage/bounds'
import { BAR_ROOM, FIT_PADDING, FULL_TAN, ISO_AZIMUTH, ISO_POLAR } from '../scene/stage/constants'
import { frameCorners, viewProjector } from '../scene/stage/math'
import type { Placement } from '../scene/stage/math'
import { nameTabsOnStage } from '../scene/stage/sheets/nameTabs'
import { shapesShownIn } from '../store/selectors'
import { loadSample, SAMPLES } from './index'

/**
 * "Zoom to fit", the view a drawing opens in and a picture fitted to the drawing take in every loop whole. These
 * rows say which examples that changes: each one whose first view or whose fitted picture is another with its
 * loops counted than without them is named here, so whoever makes a loop reach further says which example moved.
 */

/** The stage that a first view is fitted to. */
const STAGE = { width: 1280, height: 800 }

/** Further apart than this, two numbers of a view or of a frame differ by more than a rounding. */
const ROUNDING = 1e-9

/** The same drawing with no loop, by the model's own way to the loops. */
function withoutLoops(doc: ArchDocument): ArchDocument {
  const copy = structuredClone(doc)
  dropHomeLoops(
    copy,
    homeLoopsOf(copy).map((loop) => loop.id),
  )
  return copy
}

/** The view that fits everything of a drawing into the stage, in the flat view or in 3D as a drawing opens there. */
function fittedView(doc: ArchDocument, spatial: boolean, stage = STAGE): Placement {
  const [azimuth, polar] = spatial ? [ISO_AZIMUTH, ISO_POLAR] : [0, 0]
  const padding = spatial && nameTabsOnStage(doc) ? FIT_PADDING.sheets : FIT_PADDING.content
  return { ...frameCorners(boxCorners(fitBox(doc, undefined, spatial)), azimuth, polar, stage, padding, spatial ? FULL_TAN : null, BAR_ROOM), azimuth, polar }
}

/** The zoom and the shift that fit a picture to a drawing, as a view shows it. */
function fittedFrame(doc: ArchDocument, spatial: boolean, view: Placement) {
  const onScreen = viewProjector(view, PICTURE_SIZE, spatial ? FULL_TAN : null)
  const box = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity }
  for (const point of framedPoints(doc, spatial && nameTabsOnStage(doc))) {
    const at = onScreen(point)
    if (!at) continue
    const [x, y] = [(2 * at.x) / PICTURE_SIZE.width - 1, 1 - (2 * at.y) / PICTURE_SIZE.height]
    box.minX = Math.min(box.minX, x)
    box.maxX = Math.max(box.maxX, x)
    box.minY = Math.min(box.minY, y)
    box.maxY = Math.max(box.maxY, y)
  }
  return fitFrame(box)
}

const apart = (one: readonly number[], other: readonly number[]): boolean => one.some((number, at) => Math.abs(number - other[at]) > ROUNDING * Math.max(1, Math.abs(number)))

/** Every example that holds a loop in the drawing that opens, with how it opens and what its loops move. */
const examples = SAMPLES.flatMap(({ id, opens, unlisted }) => {
  const doc = loadSample(id)
  if (!doc || homeLoopsOf(doc).length === 0) return []
  const bare = withoutLoops(doc)
  const spatial = opens?.mode === '3d'
  const [view, was] = [fittedView(doc, spatial), fittedView(bare, spatial)]
  const [frame, frameWas] = [fittedFrame(doc, spatial, was), fittedFrame(bare, spatial, was)]
  return [
    {
      id,
      listed: !unlisted,
      doc,
      bare,
      keptView: opens?.view !== undefined,
      viewMoves: apart([...view.target.toArray(), view.scale], [...was.target.toArray(), was.scale]),
      pictureMoves: frame === null || frameWas === null ? frame !== frameWas : apart([frame.zoom, frame.x, frame.y], [frameWas.zoom, frameWas.x, frameWas.y]),
    },
  ]
})

const idsOf = (those: typeof examples): string[] => those.map(({ id }) => id)

describe('the examples whose loops reach past everything else of their drawing', () => {
  it('of the examples, these hold a loop in the drawing that opens', () => {
    expect(SAMPLES.length).toBeGreaterThanOrEqual(49)
    expect(idsOf(examples)).toEqual(['five-loops', 'inner-loop', 'failed-run', 'review-by-risk', 'from-production', 'loops', 'loops-nested', 'loops-play', 'loops-two-flows', 'loops-through'])
  })

  it('an example that opens on a view kept with it does not move: these open so', () => {
    expect(idsOf(examples.filter(({ keptView }) => keptView))).toEqual(['from-production'])
  })

  it('the first view of these, fitted to a stage of 1,280 by 800 in the view the example opens in, is another with its loops than without them', () => {
    expect(idsOf(examples.filter(({ keptView, viewMoves }) => !keptView && viewMoves))).toEqual(['loops-nested', 'loops-play', 'loops-through'])
  })

  it('none of them is an example that the browser of examples lists: a person opens every listed example as before', () => {
    expect(idsOf(examples.filter(({ listed, keptView, viewMoves, pictureMoves }) => listed && ((!keptView && viewMoves) || pictureMoves)))).toEqual([])
  })

  it('a picture of 1,600 by 1,000 fitted to these is another with their loops than without them', () => {
    expect(idsOf(examples.filter(({ pictureMoves }) => pictureMoves))).toEqual(['loops-nested', 'loops-play', 'loops-through'])
  })

  it.each(examples)('what is framed of $id holds every point that the flat view draws of its loops, and reaches no further than they and the rest of the drawing do', ({ doc, bare }) => {
    const points = loopsToDraw(doc, layoutHomeLoops(doc, { shown: shapesShownIn(doc, null) }), 12).flatMap((loop) => drawLoop(loop).segments)
    const [framed, rest] = [fitBox(doc, undefined, false), fitBox(bare, undefined, false)]
    for (const side of ['x', 'z'] as const) {
      const drawn = points.map((point) => point[side])
      expect(framed.min[side]).toBeLessThanOrEqual(Math.min(...drawn) + 1e-6)
      expect(framed.max[side]).toBeGreaterThanOrEqual(Math.max(...drawn) - 1e-6)
      expect(framed.min[side]).toBeGreaterThanOrEqual(Math.min(rest.min[side], ...drawn) - 1)
      expect(framed.max[side]).toBeLessThanOrEqual(Math.max(rest.max[side], ...drawn) + 1)
    }
  })
})
