// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { thereIn } from '../../model/phases'
import { FIXTURE_MOVED, FIXTURE_PHASES, phasesFixture, phasesFixtureMoved } from '../../model/phasesFixture'
import type { ArchDocument, ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import * as bounds from './bounds'
import { viewHoldsNodes } from './rig/framing'
import { mount, stageForEachCase, text, TO_REST } from './testing/keptViewStage'
import type { Kit } from './testing/keptViewStage'

/*
 * The camera under a phase from which on a shape stands in another place: it frames, follows and keeps that
 * shape where the stage draws it. Each case holds the drawing that says the place of a later phase against its
 * twin, whose file has the shape at that place: under the same phase the camera stands the same for both.
 */

stageForEachCase()

const REVIEW = FIXTURE_MOVED.shape
const AGENT = 'n_reviewer_agent'
const FAR = { x: 2400, z: 1800 }

/**
 * That drawing with a shape at another place: said of a phase on (`from`), or in the file itself, where the
 * connectors at that shape are without their bend points, as the stage draws them when an end stands elsewhere.
 */
function moved(shape: ID, to: { x: number; z: number }, from: ID | null): ArchDocument {
  const doc = phasesFixture()
  if (from !== null) {
    doc.nodes[shape].later = [{ from, position: { ...to } }]
    return doc
  }
  doc.nodes[shape].position = { ...to }
  for (const connector of Object.values(doc.edges)) if (connector.source.nodeId === shape || connector.target.nodeId === shape) delete connector.waypoints
  return doc
}

const hold = (phase: ID | null): void => {
  const { doc } = useDoc.getState()
  useUI.getState().holdPhase(phase === null ? null : { phase, ...thereIn(doc, phase, null) })
}

/** A stage with that drawing on it and that phase shown, after `act` and at rest. */
function staged(doc: ArchDocument, phase: ID | null, mode: '2d' | '3d', act: (made: Kit) => void): Kit {
  const made = mount(mode)
  useDoc.getState().setDocument(doc)
  hold(phase)
  act(made)
  made.frames(TO_REST)
  return made
}

/** Where the camera stands then, with what it keeps between its near and its far edge. */
function stands(doc: ArchDocument, phase: ID | null, mode: '2d' | '3d', act: (made: Kit) => void): string {
  const made = staged(doc, phase, mode, act)
  const { near, far } = (made.inside.camera as unknown as { active: { near: number; far: number } }).active
  const said = `${text(made.cam.getPose())} keeps ${Math.round(near)} to ${Math.round(far)}`
  made.rig.dispose()
  hold(null)
  return said
}

const fit = (made: Kit): void => made.cam.fit('all')
/** A view that a person placed after Fit, closed in on the middle of the drawing, and then `act`. */
const closedIn =
  (act: (made: Kit) => void) =>
  (made: Kit): void => {
    fit(made)
    made.frames(TO_REST)
    made.cam.zoomBy(3, { animate: false })
    made.frames(TO_REST)
    act(made)
  }

describe.each(['2d', '3d'] as const)('the camera under a phase from which on a shape stands in another place, in %s', (mode) => {
  it('Fit frames the drawing with that shape where it is drawn, and keeps it between its near and its far edge', () => {
    const drawn = stands(phasesFixtureMoved(), FIXTURE_PHASES.pilot, mode, fit)
    expect(drawn).toBe(stands(moved(REVIEW, FIXTURE_MOVED.later[0].position, null), FIXTURE_PHASES.pilot, mode, fit))
    expect(drawn).not.toBe(stands(phasesFixture(), FIXTURE_PHASES.pilot, mode, fit))
  })

  it.each([
    ['no phase', null],
    ['the first phase', FIXTURE_PHASES.today],
  ])('with %s shown Fit frames it where the file has it', (_, phase) => {
    expect(stands(phasesFixtureMoved(), phase, mode, fit)).toBe(stands(phasesFixture(), phase, mode, fit))
  })

  it('the least move for that shape goes to where it is drawn', () => {
    const toIt = closedIn((made) => made.cam.fit([REVIEW], { least: true }))
    const drawn = stands(moved(REVIEW, FAR, FIXTURE_PHASES.pilot), FIXTURE_PHASES.pilot, mode, toIt)
    expect(drawn).toBe(stands(moved(REVIEW, FAR, null), FIXTURE_PHASES.pilot, mode, toIt))
    expect(drawn).not.toBe(stands(phasesFixture(), FIXTURE_PHASES.pilot, mode, toIt))
  })

  it('a shape that a press on a phase brings in is brought into view where that phase draws it', () => {
    const comesIn = closedIn((made) => made.cam.fit([AGENT], { least: true, arriving: true }))
    const drawn = stands(moved(AGENT, FAR, FIXTURE_PHASES.scale), FIXTURE_PHASES.scale, mode, comesIn)
    expect(drawn).toBe(stands(moved(AGENT, FAR, null), FIXTURE_PHASES.scale, mode, comesIn))
    expect(drawn).not.toBe(stands(phasesFixture(), FIXTURE_PHASES.scale, mode, comesIn))
  })
})

describe('what the camera asks of the drawing, frame after frame', () => {
  /** The drawings that the camera's clip was asked of over ten frames at rest. */
  function askedOf(phase: ID | null): ArchDocument[] {
    const made = staged(phasesFixtureMoved(), phase, '3d', fit)
    const asked = vi.spyOn(bounds, 'clipVolume')
    made.frames(10)
    const drawings = asked.mock.calls.map(([drawing]) => drawing)
    asked.mockRestore()
    hold(null)
    return drawings
  }

  it('with no phase shown it is the very drawing of the store', () => {
    const drawings = askedOf(null)
    expect(drawings.length).toBeGreaterThan(0)
    expect(drawings.every((drawing) => drawing === useDoc.getState().doc)).toBe(true)
  })

  it('with a later phase shown it is one drawing for every frame: no shape is laid anew for a frame', () => {
    const drawings = askedOf(FIXTURE_PHASES.pilot)
    expect(new Set(drawings).size).toBe(1)
    expect(drawings[0]).not.toBe(useDoc.getState().doc)
  })
})

describe('whether a view holds a shape that stands in another place from a later phase on', () => {
  it('is asked of the shape where the phase shown draws it', () => {
    const made = staged(moved(REVIEW, FAR, FIXTURE_PHASES.pilot), FIXTURE_PHASES.today, '2d', fit)
    const view = (made.inside.motion.goal as () => Parameters<typeof viewHoldsNodes>[1])()
    const viewport = { width: 1250, height: 930 }
    expect(viewHoldsNodes([REVIEW], view, viewport, false)).toBe(true)
    hold(FIXTURE_PHASES.pilot)
    expect(viewHoldsNodes([REVIEW], view, viewport, false)).toBe(false)
    hold(null)
  })
})
