// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { BENT, bentFixture, PILOT, showPhase, TODAY } from '../scene/handles/bentTestkit'
import { useUI } from '../store/uiStore'
import { registerAllCommands } from './defs/index'
import { resetApp, select, toasts } from './defs/testkit'
import { reverseConnectors } from './reverseConnectors'

/*
 * What a turn says of the line of a connector while a phase is shown that draws the connector on another route
 * than the file's. The model answers here of every turn that the line left its place and that its first end
 * was written on a side, so that both sentences of a line are there to be said.
 */
vi.mock('../model/reverse', async (original) => {
  const real = await original<typeof import('../model/reverse')>()
  return { ...real, leftTheirLine: (_doc: unknown, turns: ReadonlyMap<string, unknown>) => [...turns.keys()], sidesWritten: () => ['source'] }
})
vi.mock('../export', async () => (await import('./defs/standIns')).exportStandIn())
vi.mock('../persistence', async () => (await import('./defs/standIns')).persistenceStandIn())

const OF_THE_LINE = /Its line could not stay where it was\. Its end at Manual deploy no longer attaches automatically, so that its line stays/

/** Turns the bent connector with that phase shown, and answers the message of the turn. */
function turned(phase: string): string {
  resetApp(bentFixture())
  useUI.setState({ appMode: 'factory', factoryView: 'phases' })
  select([], [BENT])
  showPhase(phase)
  expect(useUI.getState().phaseHolds?.phase).toBe(phase)
  reverseConnectors()
  return toasts()[0]
}

beforeAll(() => registerAllCommands())
afterEach(() => showPhase(null))

describe('what "Reverse connector direction" says of the line of a connector', () => {
  it('says that the line moved and that an end was written on a side where the phase shown draws the line of the file', () => {
    expect(turned(TODAY)).toMatch(OF_THE_LINE)
  })

  it('says what was turned and the way back, and nothing of a line that the stage does not draw', () => {
    const said = turned(PILOT)
    expect(said).toMatch(/^Reversed: it now goes from Manual deploy to Review\. /)
    expect(said).toMatch(/ turns it back\.$/)
    expect(said).not.toMatch(/line|attaches/)
  })
})
