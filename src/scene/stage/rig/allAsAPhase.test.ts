import { beforeEach, describe, expect, it, vi } from 'vitest'
import { phasesFixture } from '../../../model/phasesFixture'
import { loadSample } from '../../../samples'
import type { Declared } from '../../../stageRoom'
import { PHASES_BAR } from '../../../stageRoom/testkit'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { ISO_AZIMUTH, ISO_POLAR } from '../constants'
import { frameContent } from './framing'

const told = vi.hoisted(() => ({ things: null as readonly unknown[] | null }))
vi.mock('../../stageRoom/room', () => ({ room: { last: () => (told.things ? { input: { things: told.things }, places: new Map() } : null) } }))

/*
 * "All phases at once" in the view "Phases": the stage at 1280 x 720 with the dock open,
 * the part the room's sum leaves, the example in three phases. In pixels of the stage.
 */
const STAGE = { width: 932, height: 414 }
const PART = { x: 372, y: 138, width: 560, height: 154 }
const SHOWN_AT_SCALE = ['n_ticket', 'n_build', 'n_reviewer_agent', 'n_review', 'n_deploy_pipeline', 'n_production']
const VIEWS = {
  flat: { spatial: false, lens: false, azimuth: 0, polar: 0 },
  'in 3D': { spatial: true, lens: true, azimuth: ISO_AZIMUTH, polar: ISO_POLAR },
}

/**
 * A fit of everything on a drawing with layers ("Layered system") as it stood before the view "Phases" said
 * anything to the rig (the line's tip 719a2882), to the last digit: flat, in 3D through the lens, without a lens
 * and from the north, into the whole stage 1440 x 720 and into the part 300,0 1140 x 674.
 */
const WIDE = { width: 1440, height: 720 }
const BESIDE_A_CARD = { x: 300, y: 0, width: 1140, height: 674 }
const SEEN = {
  flat: { spatial: false, lens: false, azimuth: 0, polar: 0 },
  lens: { spatial: true, lens: true, azimuth: ISO_AZIMUTH, polar: ISO_POLAR },
  noLens: { spatial: true, lens: false, azimuth: ISO_AZIMUTH, polar: ISO_POLAR },
  north: { spatial: true, lens: true, azimuth: ISO_AZIMUTH + Math.PI, polar: ISO_POLAR },
}
const AS_IT_WAS: Array<{ how: keyof typeof SEEN; where: 'whole' | 'part'; scale: number; target: number[] }> = [
  { how: 'flat', where: 'whole', scale: 0.7102803738317758, target: [5.783500000000004, 16.19999999999999, -8] },
  { how: 'flat', where: 'part', scale: 0.7102803738317757, target: [-205.4007105263158, 16.19999999999999, -8] },
  { how: 'lens', where: 'whole', scale: 0.4223722463132661, target: [41.12110005817856, -110.54198488930635, 86.54518291351623] },
  { how: 'lens', where: 'part', scale: 0.4223722463132661, target: [-233.93069099163162, -110.54198488930635, 279.13852040467526] },
  { how: 'noLens', where: 'whole', scale: 0.4223852167414675, target: [3.108624468950438e-14, 16.200000000000003, 7.00000000000003] },
  { how: 'noLens', where: 'part', scale: 0.42238521674146745, target: [-290.9022422500086, 16.200000000000003, 210.69194290556317] },
  { how: 'north', where: 'whole', scale: 0.42237224631326614, target: [-41.12110005817859, -110.54198488930636, -106.54518291351626] },
  { how: 'north', where: 'part', scale: 0.42237224631326614, target: [233.9306909916315, -110.54198488930636, -299.1385204046753] },
]

const says = (things: readonly Declared[] | null) => {
  told.things = things
}

/** The scale of a fit of everything into the part, with these shapes shown alone or with every shape on the stage. */
function scaleOfAll(view: (typeof VIEWS)[keyof typeof VIEWS], shownNodeIds: string[] | null): number {
  useUI.setState({ shownNodeIds })
  return frameContent('all', view.azimuth, view.polar, STAGE, { spatial: view.spatial, lens: view.lens, free: PART })!.scale
}

beforeEach(() => {
  useDoc.getState().setDocument(phasesFixture())
  useUI.setState({ selection: { nodeIds: [], edgeIds: [] }, showUI: true, exporting: false, dive: true })
})

describe('where a view frames the drawing itself, every phase at once is framed as one phase is', () => {
  for (const [how, view] of Object.entries(VIEWS)) {
    it(`${how}: the seven shapes of all phases stand no smaller than the six of “Scale” less a tenth`, () => {
      says([PHASES_BAR])
      expect(scaleOfAll(view, null)).toBeGreaterThanOrEqual(scaleOfAll(view, SHOWN_AT_SCALE) * 0.9)
    })
  }

  it('in every other view everything in 3D is the layers’ sheets too, as it was: a smaller drawing than the shapes alone', () => {
    says(null)
    const whole = scaleOfAll(VIEWS['in 3D'], null)
    says([PHASES_BAR])
    expect(whole).toBeLessThan(scaleOfAll(VIEWS['in 3D'], null))
  })

  for (const [how, view] of Object.entries(VIEWS)) {
    it(`${how}: a fit asked of the drawing itself is the fit of every phase at once, whichever phase is shown alone and before the view has said a word to the room`, () => {
      says([PHASES_BAR])
      const atOnce = scaleOfAll(view, null)
      const itself = (shownNodeIds: string[] | null) => {
        useUI.setState({ shownNodeIds })
        return frameContent('all', view.azimuth, view.polar, STAGE, { spatial: view.spatial, lens: view.lens, free: PART, itself: true })!.scale
      }
      expect(itself(SHOWN_AT_SCALE)).toBe(atOnce)
      says(null)
      expect(itself(SHOWN_AT_SCALE)).toBe(atOnce)
      expect(itself(null)).toBe(atOnce)
    })
  }

  for (const [who, things] of [['nothing is declared to the room (Build, Basic)', null], ['what is declared keeps no fit out', [{ ...PHASES_BAR, fit: 'over' }]]] as const) {
    it(`where ${who} a fit of everything answers what it always did, to the last digit: flat and in 3D, a drawing with layers`, () => {
      says(things)
      useDoc.getState().setDocument(loadSample('layered-system')!)
      useUI.setState({ shownNodeIds: null })
      const now = AS_IT_WAS.map(({ how, where }) => {
        const view = SEEN[how]
        const framing = frameContent('all', view.azimuth, view.polar, WIDE, { spatial: view.spatial, lens: view.lens, free: where === 'part' ? BESIDE_A_CARD : null })!
        return { how, where, scale: framing.scale, target: framing.target.toArray() }
      })
      expect(now).toEqual(AS_IT_WAS)
    })
  }
})
