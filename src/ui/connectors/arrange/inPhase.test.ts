// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../../commands/defs'
import { doc, position, resetApp, select, toasts } from '../../../commands/defs/testkit'
import { runCommand } from '../../../commands/registry'
import { thereIn } from '../../../model/phases'
import { FIXTURE_MOVED, FIXTURE_PHASES, phasesFixture, phasesFixtureMoved } from '../../../model/phasesFixture'
import type { ArchDocument } from '../../../model/types'
import { BENDS, BENT, bentFixture, BESIDE } from '../../../scene/handles/bentTestkit'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'

vi.mock('../../../export', async () => (await import('../../../commands/defs/standIns')).exportStandIn())
vi.mock('../../../persistence', async () => (await import('../../../commands/defs/standIns')).persistenceStandIn())
/** No canvas is mounted here: there is no stage to look at. */
vi.mock('../../../scene/layerMotion/seen', () => ({ stageSeen: () => null }))

beforeAll(() => registerAllCommands())

const { today: TODAY, pilot: PILOT, scale: SCALE } = FIXTURE_PHASES
/** The shape that stands in another place from Pilot on. */
const REVIEW = FIXTURE_MOVED.shape
const SAYS = 'From \u201cPilot\u201d on this shape stands in another place. Show an earlier phase to arrange it.'
/** "Arrange the shapes" and "Arrange this layer", each left to right and top to bottom. */
const SHAPES = ['arrange.shapes.right', 'arrange.shapes.down']
const LAYER = ['arrange.layer.right', 'arrange.layer.down']
const FOUR = [...SHAPES, ...LAYER]

const steps = () => useDoc.getState().past.length
/** Where every shape of the file stands. */
const places = () => Object.fromEntries(Object.keys(doc().nodes).map((id) => [id, { ...position(id) }]))

function hold(phase: string | null): void {
  useUI.getState().showPhase(phase)
  useUI.getState().holdPhase(phase === null ? null : { phase, ...thereIn(doc(), phase, null) })
}

/** Opens a drawing in the view "Phases" with these shapes selected and that phase shown; null shows no phase. */
function open(made: ArchDocument, phase: string | null, ids: string[] = []): ArchDocument {
  resetApp(made)
  useUI.setState({ appMode: 'factory', factoryView: 'phases' })
  select(ids)
  hold(phase)
  return doc()
}

/** The press arranged from the phase shown on, in one step of Undo: the file keeps the place of every shape that an earlier phase draws, and no sentence names an earlier phase. */
function arrangedFromPhaseOn(before: ArchDocument, phase: string, told: string): void {
  expect(steps(), told).toBe(1)
  const earlier = thereIn(before, TODAY, null).shapes
  for (const id of earlier) expect(position(id), `${told} ${id}`).toEqual(before.nodes[id].position)
  expect(earlier.some((id) => doc().nodes[id].later?.some((entry) => entry.from === phase && entry.position)), told).toBe(true)
  expect(toasts(), told).not.toContain(SAYS)
}

afterEach(() => hold(null))

describe('Arrange the shapes while a shape stands in another place from a later phase on', () => {
  it.each(FOUR)('%s arranges from the phase shown on while a shape it arranges is drawn in that place, and names no earlier phase', (id) => {
    for (const phase of [PILOT, SCALE]) {
      for (const ids of [[], [REVIEW, 'n_build', 'n_ticket']]) {
        const before = open(phasesFixtureMoved(), phase, ids)
        runCommand(id)
        arrangedFromPhaseOn(before, phase, `${phase} ${ids.join(' ')}`)
      }
    }
  })

  it.each(LAYER)('%s arranges the whole layer whatever is selected: so too while the shape is not selected', (id) => {
    const before = open(phasesFixtureMoved(), PILOT, ['n_build'])
    runCommand(id)
    arrangedFromPhaseOn(before, PILOT, id)
  })

  it('a locked shape that is drawn in that place stays, and the others are arranged from the phase shown on', () => {
    const made = phasesFixtureMoved()
    made.nodes[REVIEW].locked = true
    const before = open(made, PILOT)
    runCommand('arrange.shapes.right')
    arrangedFromPhaseOn(before, PILOT, 'locked')
    expect(doc().nodes[REVIEW]).toBe(before.nodes[REVIEW])
  })

  it.each(FOUR)('%s arranges as it does in a drawing with no such place: with no phase shown and with Today shown', (id) => {
    for (const phase of [null, TODAY]) {
      open(phasesFixture(), phase)
      runCommand(id)
      expect(steps(), String(phase)).toBe(1)
      const plain = places()
      open(phasesFixtureMoved(), phase)
      runCommand(id)
      expect(steps(), String(phase)).toBe(1)
      expect(places(), String(phase)).toEqual(plain)
      expect(toasts(), String(phase)).not.toContain(SAYS)
    }
  })

  it.each(SHAPES)('%s arranges a selection that the shape is not among', (id) => {
    const ids = ['n_build', 'n_ticket']
    open(phasesFixture(), PILOT, ids)
    runCommand(id)
    expect(steps()).toBe(1)
    const plain = places()
    open(phasesFixtureMoved(), PILOT, ids)
    runCommand(id)
    expect(steps()).toBe(1)
    expect(places()).toEqual(plain)
    expect(toasts()).not.toContain(SAYS)
  })

  it.each(FOUR)('%s arranges under a later phase where no shape stands in another place', (id) => {
    open(phasesFixture(), PILOT)
    runCommand(id)
    expect(steps()).toBe(1)
    expect(toasts()).not.toContain(SAYS)
  })
})

describe('Arrange the shapes while a bent connector of a shape it would arrange is drawn without its bend points', () => {
  /** Two shapes that stand where the file has them in every phase; the bent connector from "Review" ends on the first. */
  const TWO = ['n_manual_deploy', 'n_production']

  it.each(SHAPES)('%s arranges under Pilot from that phase on and leaves the bent connector to the file; under Today it arranges as in a drawing with no such connector', (id) => {
    const before = open(bentFixture(), PILOT, TWO)
    runCommand(id)
    arrangedFromPhaseOn(before, PILOT, id)
    expect(doc().edges[BENT]).toBe(before.edges[BENT])
    open(phasesFixtureMoved(), TODAY, TWO)
    runCommand(id)
    const [plain, plainSteps] = [places(), steps()]
    open(bentFixture(), TODAY, TWO)
    runCommand(id)
    expect(places()).toEqual(plain)
    expect(steps()).toBe(plainSteps)
    expect(toasts()).not.toContain(SAYS)
  })
})

describe('Tidy the connectors while a connector it would tidy has an end that stands elsewhere', () => {
  const TIDY = 'arrange.tidyConnectors'
  const TIDY_SAYS = 'From \u201cPilot\u201d on an end of a connector stands elsewhere. Show an earlier phase to tidy them.'
  /** What is selected: nothing, the bent connector, a shape at an end of it, and a connector that is not bent with an end on the shape that stands elsewhere. */
  const SELECTIONS: [string[], string[]][] = [[[], []], [[], [BENT]], [['n_manual_deploy'], []], [[], ['e_reviewer_agent_review']]]

  it('writes nothing, leaves no step of Undo and says once which phase to show', () => {
    for (const phase of [PILOT, SCALE]) {
      for (const [nodeIds, edgeIds] of SELECTIONS.slice(phase === SCALE ? 3 : 0)) {
        const before = open(bentFixture(), phase)
        select(nodeIds, edgeIds)
        runCommand(TIDY)
        const told = `${phase} ${[...nodeIds, ...edgeIds].join(' ')}`
        expect(doc(), told).toBe(before)
        expect(steps(), told).toBe(0)
        expect(toasts(), told).toEqual([TIDY_SAYS])
      }
    }
  })

  it('tidies a selection of which no connector has such an end', () => {
    open(bentFixture([BESIDE]), PILOT)
    select([], [BESIDE])
    runCommand(TIDY)
    expect(toasts()).not.toContain(TIDY_SAYS)
    expect(doc().edges[BENT].waypoints).toEqual(BENDS)
  })

  it('tidies with no phase shown and with Today shown as it does in a drawing with no such place', () => {
    for (const phase of [null, TODAY]) {
      open(phasesFixture(), phase)
      runCommand(TIDY)
      const [plain, plainSteps, plainSaid] = [structuredClone(doc().edges), steps(), toasts()]
      open(phasesFixtureMoved(), phase)
      runCommand(TIDY)
      expect(doc().edges, String(phase)).toEqual(plain)
      expect(steps(), String(phase)).toBe(plainSteps)
      expect(toasts(), String(phase)).toEqual(plainSaid)
    }
  })
})
