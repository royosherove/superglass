// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { withShapesAsOf } from '../../model/phases'
import { FIXTURE_MOVED, FIXTURE_PHASES, phasesFixture, phasesFixtureMoved } from '../../model/phasesFixture'
import { movedShapesFromPhaseOnBreaks } from '../../model/testing/placesByPhase'
import type { ArchDocument, ID, Vec2 } from '../../model/types'
import { movedShapeSays } from '../../scene/handles/bendRemoval'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { READ_AS_WRITTEN, readAgain } from '../../testing/readAgain'
import { pressPhase } from '../phaseShownTestkit'
import { runCommand } from '../registry'
import { registerAllCommands } from './index'
import { doc, position, resetApp, select, toasts } from './testkit'

vi.mock('../../export', async () => (await import('./standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('./standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('./standIns')).interactionStandIn())

beforeAll(() => registerAllCommands())

const { today: TODAY, pilot: PILOT, scale: SCALE } = FIXTURE_PHASES
/** The shape that stands in another place from Pilot on. */
const REVIEW = FIXTURE_MOVED.shape
const WITH_REVIEW = [REVIEW, 'n_build', 'n_ticket']
const SAYS = 'From \u201cPilot\u201d on this shape stands in another place. Show an earlier phase to arrange it.'
/** Align, six ways, and Space evenly, two ways. */
const LINING_UP = ['alignLeft', 'alignRight', 'alignTop', 'alignBottom', 'alignCenterX', 'alignCenterZ', 'distributeX', 'distributeZ'].map((name) => `arrange.${name}`)

const steps = () => useDoc.getState().past.length
const undo = () => useDoc.getState().undo()
const redo = () => useDoc.getState().redo()
/** Where that phase draws these shapes. */
const drawnIn = (phase: string, ids: readonly ID[]): Record<ID, Vec2> => Object.fromEntries(ids.map((id) => [id, { ...withShapesAsOf(doc(), phase).nodes[id].position }]))
/** The left edge of each of these shapes as that phase draws it. */
const leftEdgesIn = (phase: string, ids: readonly ID[]): number[] => ids.map((id) => withShapesAsOf(doc(), phase).nodes[id]).map(({ position: at, size }) => at.x - size.width / 2)
/** Of these shapes, those that the phase draws at another place than `stood`, each with its place. */
function movedSince(stood: Record<ID, Vec2>, phase: string): Record<ID, Vec2> {
  const now = drawnIn(phase, Object.keys(stood))
  return Object.fromEntries(Object.entries(now).filter(([id, at]) => at.x !== stood[id].x || at.z !== stood[id].z))
}
/** Where every shape of the file stands. */
const places = () => Object.fromEntries(Object.keys(doc().nodes).map((id) => [id, { ...position(id) }]))

/**
 * The drawing in three phases with Build off its row and out of step, so that each of the eight commands has a
 * shape to move. `moved`: Review stands in another place from Pilot on.
 */
function drawing(moved: boolean): ArchDocument {
  const made = moved ? phasesFixtureMoved() : phasesFixture()
  made.nodes.n_build.position = { x: -300, z: 60 }
  return made
}

/** Opens a drawing in the view "Phases" with these shapes selected and that phase shown; null shows no phase. */
function open(made: ArchDocument, phase: string | null, ids: string[]): ArchDocument {
  resetApp(made)
  useUI.setState({ appMode: 'factory', factoryView: 'phases' })
  select(ids)
  pressPhase(phase)
  return doc()
}

afterEach(() => pressPhase(null))

describe('Align and Space evenly while a shape stands in another place from a later phase on', () => {
  it('Align of a zone in which such a shape rides, while the stage holds that phase and none is in hand, changes nothing and says the sentence', () => {
    const made = drawing(true)
    made.nodes.n_zone = { ...made.nodes.n_build, id: 'n_zone', kind: 'zone', concept: undefined, position: { ...made.nodes[REVIEW].position }, size: { width: 400, depth: 400, height: 0 } }
    const before = open(made, PILOT, ['n_zone', 'n_ticket'])
    useDoc.getState().setPhaseForNew(null)
    runCommand('arrange.alignLeft')
    expect(doc()).toBe(before)
    expect(toasts()).toEqual([SAYS])
  })

  it.each(LINING_UP)('%s moves the shapes from the phase shown on: earlier phases draw every shape where they did and the phase shown where the command left them, in one step of Undo; nothing is refused', (id) => {
    for (const moved of [true, false]) {
      for (const phase of [PILOT, SCALE]) {
        const told = `${moved} ${phase}`
        const was = open(drawing(moved), phase, WITH_REVIEW)
        const stood = drawnIn(phase, WITH_REVIEW)
        runCommand(id)
        const to = movedSince(stood, phase)
        expect(Object.keys(to), told).not.toEqual([])
        expect(movedShapesFromPhaseOnBreaks(was, doc(), phase, to), told).toEqual([])
        expect(toasts(), told).toEqual([])
        expect(steps(), told).toBe(1)
        const left = doc()
        undo()
        expect(doc(), told).toBe(was)
        redo()
        expect(doc(), told).toBe(left)
      }
    }
  })

  it('Align left lines the shapes up as the phase shown draws them, on the edge that is seen there', () => {
    for (const phase of [PILOT, SCALE]) {
      open(drawing(true), phase, WITH_REVIEW)
      const edge = Math.min(...leftEdgesIn(phase, WITH_REVIEW))
      runCommand('arrange.alignLeft')
      expect(leftEdgesIn(phase, WITH_REVIEW), phase).toEqual([edge, edge, edge])
    }
  })

  it.each(LINING_UP)('%s writes the places of the file as it does in a drawing with no such place, and no place of a later phase: with no phase shown and with Today shown', (id) => {
    for (const phase of [null, TODAY]) {
      open(drawing(false), phase, WITH_REVIEW)
      const before = places()
      runCommand(id)
      expect(steps(), `${phase}`).toBe(1)
      const plain = places()
      expect(plain, `${phase}`).not.toEqual(before)
      open(drawing(true), phase, WITH_REVIEW)
      runCommand(id)
      expect(steps(), `${phase}`).toBe(1)
      expect(places(), `${phase}`).toEqual(plain)
      expect(doc().nodes[REVIEW].later, `${phase}`).toEqual(FIXTURE_MOVED.later)
      expect(WITH_REVIEW.filter((shape) => shape !== REVIEW).map((shape) => doc().nodes[shape].later), `${phase}`).toEqual([undefined, undefined])
      expect(toasts(), `${phase}`).toEqual([])
    }
  })

  it('a locked shape that is drawn in that place is the edge the others line up with, where it is seen; earlier phases keep them where they were', () => {
    const locked = (): ArchDocument => {
      const made = drawing(true)
      made.nodes[REVIEW].locked = true
      return made
    }
    const before = open(locked(), PILOT, WITH_REVIEW)
    const [edge] = leftEdgesIn(PILOT, [REVIEW])
    const today = drawnIn(TODAY, WITH_REVIEW)
    runCommand('arrange.alignLeft')
    expect(leftEdgesIn(PILOT, WITH_REVIEW)).toEqual([edge, edge, edge])
    expect(doc().nodes[REVIEW]).toBe(before.nodes[REVIEW])
    expect(drawnIn(TODAY, WITH_REVIEW)).toEqual(today)
    expect(steps()).toBe(1)
    expect(toasts()).toEqual([])
    // With Today shown it stands where the file has it, and the others line up with it.
    open(locked(), TODAY, WITH_REVIEW)
    runCommand('arrange.alignLeft')
    expect(steps()).toBe(1)
    expect(position(REVIEW)).toEqual(before.nodes[REVIEW].position)
    expect(position('n_build').x).not.toBe(before.nodes.n_build.position.x)
  })

  it('shapes that are lined up already as the phase shown draws them are no step of Undo', () => {
    open(drawing(true), PILOT, WITH_REVIEW)
    runCommand('arrange.alignLeft')
    const left = doc()
    runCommand('arrange.alignLeft')
    expect(doc()).toBe(left)
    expect(steps()).toBe(1)
  })

  it('lined up onto the very place that a later phase says, the file reads back with no repair as the same text, in the one step of Undo', () => {
    const made = phasesFixture()
    const { position: at, size } = made.nodes[REVIEW]
    const ticket = made.nodes.n_ticket
    const to = { x: ticket.position.x - ticket.size.width / 2 + size.width / 2, z: at.z }
    made.nodes[REVIEW].later = [{ from: SCALE, position: { ...to } }]
    const was = open(made, PILOT, [REVIEW, 'n_ticket'])
    runCommand('arrange.alignLeft')
    expect(drawnIn(PILOT, [REVIEW])).toEqual({ [REVIEW]: to })
    expect(movedShapesFromPhaseOnBreaks(was, doc(), PILOT, { [REVIEW]: to })).toEqual([])
    expect(readAgain(doc())).toMatchObject(READ_AS_WRITTEN)
    expect(steps()).toBe(1)
    undo()
    expect(doc()).toBe(was)
  })

  it('leaves the bend points of the file as they are and says of none that it was given back; with the first phase shown the same command gives one back and says so', () => {
    /** "Build" to "Review" with one bend point by hand where Align left with "Ticket" sets "Review", which moves alone. */
    const bent = (): ArchDocument => {
      const made = phasesFixture()
      const { position: at, size } = made.nodes[REVIEW]
      const ticket = made.nodes.n_ticket
      Object.assign(made.edges.e_build_review, { routing: 'orthogonal', waypoints: [{ x: ticket.position.x - ticket.size.width / 2 + size.width / 2, z: at.z }] })
      return made
    }
    open(bent(), PILOT, [REVIEW, 'n_ticket'])
    const bends = doc().edges.e_build_review.waypoints
    runCommand('arrange.alignLeft')
    expect(doc().edges.e_build_review.waypoints).toBe(bends)
    expect(toasts()).toEqual([])

    open(bent(), TODAY, [REVIEW, 'n_ticket'])
    runCommand('arrange.alignLeft')
    expect(toasts()).toEqual([movedShapeSays(1)])
  })
})
