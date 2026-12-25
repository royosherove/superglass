// @vitest-environment jsdom
import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import { registerEveryCommand } from '../commands/defs/everyCommand'
import { useUI } from '../store/uiStore'
import { press } from './speedAsked'
import { applySwitch, SWITCH_READS, SWITCH_REST_MS, SWITCH_SAID } from './switchAsked'

/*
 * A page on which no program has asked for a switch yet: the turn of the person themselves is heard from the
 * moment the page is loaded. One row, the first ask of the file, with a clock that the row hands.
 */

vi.mock('../export', async () => (await import('../commands/defs/standIns')).exportStandIn())
vi.mock('../persistence', async (original) => ({ ...(await original<Record<string, unknown>>()), ...(await import('../commands/defs/standIns')).persistenceStandIn() }))
vi.mock('../samples', async () => (await import('../persistence/testing/app')).fakeSamplesModule())
vi.mock('../scene/interaction', async () => (await import('../commands/defs/standIns')).interactionStandIn())

const pageNow = SWITCH_READS.now
let thousandths = 0

beforeAll(() => {
  registerEveryCommand()
  SWITCH_READS.now = () => thousandths
})
afterAll(() => {
  SWITCH_READS.now = pageNow
})

it('holds a program off the switch that the person turned before any program asked, until two seconds have gone', () => {
  const asked = { type: 'view', theme: useUI.getState().theme }
  expect(press('view.theme')).toBe(true)
  expect(useUI.getState().theme).not.toBe(asked.theme)
  thousandths += SWITCH_REST_MS - 1
  expect(applySwitch(asked)).toBe(SWITCH_SAID.soon)
  thousandths += 1
  expect(applySwitch(asked)).toMatch(/^done; the page is /)
  expect(useUI.getState().theme).toBe(asked.theme)
})
