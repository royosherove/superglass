// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { resetApp, select } from '../../commands/defs/testkit'
import { commandHint, commandUnavailable } from '../../commands/meta'
import { getCommand, isEnabled, runCommand } from '../../commands/registry'
import { useUI } from '../../store/uiStore'
import { WHAT_IS_OPEN } from '../whatIs/commands'
import { closeCard, useOpenCard } from '../whatIs/open'

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

/*
 * The command that opens a card, with ONE CONNECTOR selected, on the commands' small document (a to b, b to
 * c): in AI factory every connector has a card, so the row is lit and its second line says what that card
 * holds. Basic's row for a connector is ../whatIs/commands.test.ts's.
 */

const enabled = () => isEnabled(getCommand(WHAT_IS_OPEN)!)

beforeAll(() => registerAllCommands())
beforeEach(() => {
  resetApp()
  closeCard()
  useUI.setState({ appMode: 'factory' })
})

describe('the command that opens a card, with one connector selected in AI factory', () => {
  it('is lit for a connector that shows no explanation, and opens its card by keys', () => {
    select([], ['ab'])
    expect(enabled()).toBe(true)

    runCommand(WHAT_IS_OPEN)

    expect(useOpenCard.getState().item).toEqual({ connector: 'ab' })
    expect(useOpenCard.getState().by).toBe('keys')
  })

  it('says under its title what the card holds and where Enter leads', () => {
    select([], ['ab'])

    expect(commandHint(WHAT_IS_OPEN)).toBe('Opens its card: what the connector is and the two shapes it joins. Enter goes where it leads')
  })

  it('says what it said for a shape, with a shape selected and with nothing selected', () => {
    const forShape = 'Opens its card. Travel by what comes in and goes out: Enter goes to one'
    expect(commandHint(WHAT_IS_OPEN)).toBe(forShape)

    select(['a'])
    expect(commandHint(WHAT_IS_OPEN)).toBe(forShape)
  })

  it('waits for ONE item: with a connector and a shape selected it says so', () => {
    select(['a'], ['ab'])

    expect(enabled()).toBe(false)
    expect(commandUnavailable(WHAT_IS_OPEN)).toBe('Select one shape first')
  })
})
