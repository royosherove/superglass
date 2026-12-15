// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../../commands/defs'
import { doc, position, resetApp, select, toasts } from '../../../commands/defs/testkit'
import { runCommand } from '../../../commands/registry'
import { thereIn } from '../../../model/phases'
import { FIXTURE_MOVED, FIXTURE_PHASES, phasesFixture, phasesFixtureMoved } from '../../../model/phasesFixture'
import type { ArchDocument } from '../../../model/types'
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

/** The press wrote nothing, left no step of Undo and said where the shape is moved. */
function refused(before: ArchDocument, told: string): void {
  expect(doc(), told).toBe(before)
  expect(steps(), told).toBe(0)
  expect(toasts(), told).toEqual([SAYS])
}

afterEach(() => hold(null))

describe('Arrange the shapes while a shape stands in another place from a later phase on', () => {
  it.each(FOUR)('%s writes nothing while a shape it would arrange is drawn in that place, and says where it is moved', (id) => {
    for (const phase of [PILOT, SCALE]) {
      for (const ids of [[], [REVIEW, 'n_build', 'n_ticket']]) {
        const before = open(phasesFixtureMoved(), phase, ids)
        runCommand(id)
        refused(before, `${phase} ${ids.join(' ')}`)
      }
    }
  })

  it.each(LAYER)('%s arranges the whole layer whatever is selected: it writes nothing while the shape is not selected either', (id) => {
    const before = open(phasesFixtureMoved(), PILOT, ['n_build'])
    runCommand(id)
    refused(before, id)
  })

  it('a locked shape that is drawn in that place is not what the others are set down clear of: nothing is written', () => {
    const made = phasesFixtureMoved()
    made.nodes[REVIEW].locked = true
    const before = open(made, PILOT)
    runCommand('arrange.shapes.right')
    refused(before, 'locked')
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
