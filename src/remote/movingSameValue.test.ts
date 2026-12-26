// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerEveryCommand } from '../commands/defs/everyCommand'
import { MOTION_HELD_COMMAND } from '../commands/defs/motionHeldWords'
import { runCommand } from '../commands/registry'
import { useMotionHeld } from '../store/motionHeld'
import { useUI } from '../store/uiStore'
import { SWITCH_READS, SWITCH_REST_MS, SWITCH_SAID } from './switchAsked'
import { applyAndTell } from './uiActions'

/*
 * The rest of the fourth switch begins where the switch turns: a write of its store that lays the value that
 * stood is no turn. Counted by the reads of a clock that the rows hand: none waits.
 */

vi.mock('../export', async () => (await import('../commands/defs/standIns')).exportStandIn())
vi.mock('../persistence', async (original) => ({ ...(await original<Record<string, unknown>>()), ...(await import('../commands/defs/standIns')).persistenceStandIn() }))
vi.mock('../samples', async () => (await import('../persistence/testing/app')).fakeSamplesModule())
vi.mock('../scene/interaction', async () => (await import('../commands/defs/standIns')).interactionStandIn())

const ask = async (action: object): Promise<string> => (await applyAndTell([action]))[0].did
const pageReads = { ...SWITCH_READS }
let thousandths = 0
let clockRead = 0
const startUi = useUI.getState()

beforeAll(() => registerEveryCommand())
beforeEach(() => {
  SWITCH_READS.now = () => (clockRead++, thousandths)
  SWITCH_READS.ofPerson = () => true
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Shift' }))
  SWITCH_READS.ofPerson = () => false
  useUI.setState({ appMode: 'factory', factoryView: 'build', toasts: [], presenting: false, exporting: false, dialog: null, editing: null, gesture: null, showUI: true })
  useMotionHeld.setState({ held: false })
  thousandths += SWITCH_REST_MS
})
afterEach(() => {
  useMotionHeld.setState({ held: false })
  useUI.setState(startUi, true)
  Object.assign(SWITCH_READS, pageReads)
})

describe('a write of the store of the fourth switch', () => {
  it('reads the clock not once where it lays the value that stood, and the next ask of a program is done', async () => {
    const before = clockRead
    for (let at = 0; at < 5; at++) useMotionHeld.setState({ held: false })
    expect(clockRead).toBe(before)
    expect(await ask({ type: 'view', moving: false })).toBe(SWITCH_SAID.doneHere('the page holds dashes and glows still'))
  })

  it('reads the clock once where it turns the switch, and an ask of a program at that moment is too soon', async () => {
    const before = clockRead
    expect(runCommand(MOTION_HELD_COMMAND)).toBe(true)
    expect(clockRead).toBe(before + 1)
    expect(await ask({ type: 'view', moving: true })).toBe(SWITCH_SAID.soon)
  })
})
