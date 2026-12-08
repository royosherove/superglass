import { beforeEach, describe, expect, it } from 'vitest'
import { phasesFixture } from '../../../model/phasesFixture'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { boxCorners, fitBox, shapesBox } from '../bounds'
import { BAR_ROOM, FIT_PADDING, FULL_TAN, ISO_AZIMUTH, ISO_POLAR, MAX_FIT_SCALE } from '../constants'
import { fitRoom, viewProjector } from '../math'
import type { StagePart } from '../math'
import { frameContent } from './framing'

/**
 * The room in which a fit was said to stand the drawing low in 3D: the view "Phases"
 * at 1280 x 720 with its dock open, the example in three phases at its phase "Scale". Everything is in pixels
 * of the stage, from its top left-hand corner.
 */
const STAGE = { width: 932, height: 414 }
const SHOWN_AT_SCALE = ['n_ticket', 'n_build', 'n_reviewer_agent', 'n_review', 'n_deploy_pipeline', 'n_production']
const PARTS: Record<string, StagePart | null> = {
  'the part beside the view’s card, under the phases’ bar': { x: 372, y: 138, width: 560, height: 154 },
  'the left half of the stage': { x: 0, y: 0, width: 466, height: 414 },
  'the whole stage': null,
}
const VIEWS = {
  flat: { spatial: false, lens: false, azimuth: 0, polar: 0 },
  'in 3D through the lens': { spatial: true, lens: true, azimuth: ISO_AZIMUTH, polar: ISO_POLAR },
  'in 3D without a lens': { spatial: true, lens: false, azimuth: ISO_AZIMUTH, polar: ISO_POLAR },
}
/** What a projected corner may be out by: the framing is worked in floating point. */
const HAIR = 0.5

beforeEach(() => {
  useDoc.getState().setDocument(phasesFixture())
  useUI.setState({ selection: { nodeIds: [], edgeIds: [] }, showUI: true, exporting: false, dive: true, shownNodeIds: SHOWN_AT_SCALE })
})

interface Drawn {
  left: number
  right: number
  top: number
  foot: number
}

/** Where a fit of everything into `part` draws what it frames: each shape that is shown with the name under it, and the whole subject with its lines. */
function drawnBy(view: (typeof VIEWS)[keyof typeof VIEWS], part: StagePart | null): { scale: number; shapes: Drawn[]; subject: Drawn } {
  const framing = frameContent('all', view.azimuth, view.polar, STAGE, { spatial: view.spatial, lens: view.lens, free: part })
  if (!framing) throw new Error('the stage has a size')
  const project = viewProjector({ ...framing, azimuth: view.azimuth, polar: view.polar }, STAGE, view.lens ? FULL_TAN : null)
  const span = (box: Parameters<typeof boxCorners>[0]): Drawn => {
    const at = boxCorners(box).map((corner) => {
      const point = project(corner)
      if (!point) throw new Error('a corner stands behind the lens')
      return point
    })
    return {
      left: Math.min(...at.map((p) => p.x)),
      right: Math.max(...at.map((p) => p.x)),
      top: Math.min(...at.map((p) => p.y)),
      foot: Math.max(...at.map((p) => p.y)),
    }
  }
  const doc = useDoc.getState().doc
  return {
    scale: framing.scale,
    shapes: SHOWN_AT_SCALE.map((id) => span(shapesBox(doc, [id], view.spatial))),
    subject: span(fitBox(doc, undefined, view.spatial, new Set(SHOWN_AT_SCALE))),
  }
}

describe('a fit stands what it frames whole in the part it is given, in 3D as flat', () => {
  for (const [where, part] of Object.entries(PARTS)) {
    for (const [how, view] of Object.entries(VIEWS)) {
      it(`${how}, into ${where}: every shape’s box with its name is inside, as large as the part allows`, () => {
        const room = fitRoom(STAGE, part, BAR_ROOM)
        const { scale, shapes, subject } = drawnBy(view, part)
        for (const box of shapes) {
          expect(box.left).toBeGreaterThanOrEqual(room.x - HAIR)
          expect(box.right).toBeLessThanOrEqual(room.x + room.width + HAIR)
          expect(box.top).toBeGreaterThanOrEqual(room.y - HAIR)
          expect(box.foot).toBeLessThanOrEqual(room.y + room.height + HAIR)
        }
        // No larger than any fit of everything may be, and no smaller than the room asks: what is framed
        // reaches across the room or down it, less the fit's own air.
        expect(scale).toBeLessThanOrEqual(MAX_FIT_SCALE)
        const filled = Math.max((subject.right - subject.left) / room.width, (subject.foot - subject.top) / room.height)
        expect(filled).toBeGreaterThan(1 / (1 + 2 * FIT_PADDING.content) - 0.01)
        expect(filled).toBeLessThanOrEqual(1 + HAIR / room.height)
      })
    }
  }
})
