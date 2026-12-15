// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { thereIn } from '../../model/phases'
import { FIXTURE_MOVED, FIXTURE_PHASES, phasesFixture, phasesFixtureMoved } from '../../model/phasesFixture'
import type { ArchDocument } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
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
const WITHOUT_REVIEW = ['n_production', 'n_build', 'n_ticket']
const SAYS = 'From \u201cPilot\u201d on this shape stands in another place. Show an earlier phase to arrange it.'
/** Align, six ways, and Space evenly, two ways. */
const LINING_UP = ['alignLeft', 'alignRight', 'alignTop', 'alignBottom', 'alignCenterX', 'alignCenterZ', 'distributeX', 'distributeZ'].map((name) => `arrange.${name}`)

const steps = () => useDoc.getState().past.length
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

function hold(phase: string | null): void {
  useUI.getState().showPhase(phase)
  useUI.getState().holdPhase(phase === null ? null : { phase, ...thereIn(doc(), phase, null) })
}

/** Opens a drawing in the view "Phases" with these shapes selected and that phase shown; null shows no phase. */
function open(made: ArchDocument, phase: string | null, ids: string[]): ArchDocument {
  resetApp(made)
  useUI.setState({ appMode: 'factory', factoryView: 'phases' })
  select(ids)
  hold(phase)
  return doc()
}

afterEach(() => hold(null))

describe('Align and Space evenly while a shape stands in another place from a later phase on', () => {
  it('Align of a zone in which such a shape rides changes nothing and says the sentence', () => {
    const made = drawing(true)
    made.nodes.n_zone = { ...made.nodes.n_build, id: 'n_zone', kind: 'zone', concept: undefined, position: { ...made.nodes[REVIEW].position }, size: { width: 400, depth: 400, height: 0 } }
    const before = open(made, PILOT, ['n_zone', 'n_ticket'])
    runCommand('arrange.alignLeft')
    expect(doc()).toBe(before)
    expect(toasts()).toEqual([SAYS])
  })

  it.each(LINING_UP)('%s writes nothing while a selected shape is drawn in that place, and says where it is moved', (id) => {
    for (const phase of [PILOT, SCALE]) {
      const before = open(drawing(true), phase, WITH_REVIEW)
      runCommand(id)
      expect(doc(), phase).toBe(before)
      expect(steps(), phase).toBe(0)
      expect(toasts(), phase).toEqual([SAYS])
    }
  })

  it.each(LINING_UP)('%s moves the shapes as it does in a drawing with no such place: with no phase shown, with Today shown, and where the shape is not selected', (id) => {
    const cases: Array<[phase: string | null, ids: string[]]> = [
      [null, WITH_REVIEW],
      [TODAY, WITH_REVIEW],
      [PILOT, WITHOUT_REVIEW],
    ]
    for (const [phase, ids] of cases) {
      const told = `${phase} ${ids.join(' ')}`
      open(drawing(false), phase, ids)
      runCommand(id)
      expect(steps(), told).toBe(1)
      const plain = places()
      open(drawing(true), phase, ids)
      runCommand(id)
      expect(steps(), told).toBe(1)
      expect(places(), told).toEqual(plain)
      expect(toasts(), told).not.toContain(SAYS)
    }
  })

  it('a locked shape that is drawn in that place is not the edge the others line up with: nothing is written', () => {
    const locked = (): ArchDocument => {
      const made = drawing(true)
      made.nodes[REVIEW].locked = true
      return made
    }
    const before = open(locked(), PILOT, WITH_REVIEW)
    runCommand('arrange.alignLeft')
    expect(doc()).toBe(before)
    expect(steps()).toBe(0)
    expect(toasts()).toEqual([SAYS])
    // With Today shown it stands where the file has it, and the others line up with it.
    open(locked(), TODAY, WITH_REVIEW)
    runCommand('arrange.alignLeft')
    expect(steps()).toBe(1)
    expect(position(REVIEW)).toEqual(before.nodes[REVIEW].position)
    expect(position('n_build').x).not.toBe(before.nodes.n_build.position.x)
  })
})
