// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { FIXTURE_PHASES, phasesFixture } from '../../model/phasesFixture'
import { budget } from '../../model/testing/sankeys'
import { drawnSized, sizedFromPhaseOnBreaks } from '../../model/testing/sizesByPhase'
import type { ArchDocument, Size3 } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { READ_AS_WRITTEN, readAgain } from '../../testing/readAgain'
import { endBurst } from '../burst'
import { pressPhase } from '../phaseShownTestkit'
import { runCommand } from '../registry'
import { registerAllCommands } from './index'
import { doc, resetApp, select } from './testkit'

vi.mock('../../export', async () => (await import('./standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('./standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('./standIns')).interactionStandIn())

beforeAll(() => registerAllCommands())

const { today: TODAY, pilot: PILOT, scale: SCALE } = FIXTURE_PHASES
/** Two shapes that the first phase draws. */
const [REVIEW, BUILD] = ['n_review', 'n_build']

const steps = () => useDoc.getState().past.length
const sizeAt = (phase: string, id: string): Size3 => drawnSized(doc(), phase, id).size

/** Opens a drawing in the view "Phases" with these shapes selected and that phase shown; null shows no phase. */
function open(made: ArchDocument, phase: string | null, ids: string[]): ArchDocument {
  resetApp(made)
  useUI.setState({ appMode: 'factory', factoryView: 'phases' })
  select(ids)
  pressPhase(phase)
  endBurst()
  return doc()
}

afterEach(() => pressPhase(null))

describe('Make taller and Make shorter with a later phase shown', () => {
  it.each([
    ['arrange.taller', 1],
    ['arrange.shorter', -1],
  ] as const)('%s changes the height from that phase on: earlier phases draw every shape as they did, and a run of presses is one step of Undo', (command, way) => {
    for (const phase of [PILOT, SCALE]) {
      const was = open(phasesFixture(), phase, [REVIEW])
      const before = sizeAt(phase, REVIEW).height
      runCommand(command)
      runCommand(command)
      expect(Math.sign(sizeAt(phase, REVIEW).height - before), phase).toBe(way)
      expect(sizedFromPhaseOnBreaks(was, doc(), phase, [REVIEW]), phase).toEqual([])
      expect(steps(), phase).toBe(1)
      expect(readAgain(doc()), phase).toMatchObject(READ_AS_WRITTEN)
      useDoc.getState().undo()
      expect(doc(), phase).toBe(was)
    }
  })

  it('a press that brings the height back to what the phase before draws takes away what the shape says of the phase', () => {
    const was = open(phasesFixture(), PILOT, [REVIEW])
    runCommand('arrange.taller')
    expect(doc().nodes[REVIEW].later).toHaveLength(1)
    endBurst()
    runCommand('arrange.shorter')
    expect(doc().nodes[REVIEW]).toEqual(was.nodes[REVIEW])
  })

  it('with no phase shown and with the first phase shown the height is that of the file', () => {
    for (const phase of [null, TODAY]) {
      const was = open(phasesFixture(), phase, [REVIEW])
      runCommand('arrange.taller')
      expect(doc().nodes[REVIEW].size.height, `${phase}`).toBeGreaterThan(was.nodes[REVIEW].size.height)
      expect(doc().nodes[REVIEW].later, `${phase}`).toBeUndefined()
    }
  })

  it('a bar of a Sankey is made taller in every phase: it says nothing of a later phase', () => {
    const made = { ...budget(), phases: phasesFixture().phases }
    const [bar] = Object.keys(made.nodes)
    const was = open(made, PILOT, [bar])
    runCommand('arrange.taller')
    expect(doc().nodes[bar].size.height).toBeGreaterThan(was.nodes[bar].size.height)
    expect(doc().nodes[bar].later).toBeUndefined()
  })
})

describe('Make the same size with a later phase shown', () => {
  it('gives the later shapes the size that the phase draws of the first, from that phase on, in one step of Undo', () => {
    const made = phasesFixture()
    made.nodes[REVIEW].later = [{ from: PILOT, size: { width: 222, depth: 111 } }]
    const was = open(made, PILOT, [REVIEW, BUILD])
    runCommand('arrange.matchSize')
    expect(sizeAt(PILOT, BUILD)).toMatchObject({ width: 222, depth: 111 })
    expect(sizedFromPhaseOnBreaks(was, doc(), PILOT, [BUILD])).toEqual([])
    expect(steps()).toBe(1)
    expect(readAgain(doc())).toMatchObject(READ_AS_WRITTEN)
    useDoc.getState().undo()
    expect(doc()).toBe(was)
  })

  it('with the first phase shown the size is that of the file', () => {
    const made = phasesFixture()
    made.nodes[REVIEW].size = { ...made.nodes[REVIEW].size, width: 222 }
    open(made, TODAY, [REVIEW, BUILD])
    runCommand('arrange.matchSize')
    expect(doc().nodes[BUILD].size.width).toBe(222)
    expect(doc().nodes[BUILD].later).toBeUndefined()
  })
})
