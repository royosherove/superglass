// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { commandHint, splitDefs } from '../../commands/meta'
import { useUI } from '../../store/uiStore'
import { WHAT_IS_OPEN, whatIsCommands } from '../whatIs/commands'

/*
 * The row of "What is this shape?" in the list of commands: its second line names the map and the key that
 * travels where the card that opens has shapes to go to. The card of a connector of Basic has none.
 */
describe('what the row of “What is this shape?” says under its title', () => {
  beforeAll(() => void splitDefs(whatIsCommands()))
  afterEach(() => useUI.setState({ appMode: 'factory', selection: { nodeIds: [], edgeIds: [] } }))

  it('names what comes in and goes out, and the key that goes to one, in AI factory', () => {
    useUI.setState({ appMode: 'factory' })

    expect(commandHint(WHAT_IS_OPEN)).toMatch(/what comes in and goes out.*Enter goes to one/)
  })

  it('names them in Basic too, and for a connector of Basic no map and no key that travels: its card has neither', () => {
    useUI.setState({ appMode: 'basic' })
    expect(commandHint(WHAT_IS_OPEN)).toMatch(/what comes in and goes out.*Enter goes to one/)

    useUI.setState({ selection: { nodeIds: [], edgeIds: ['wire'] } })
    expect(commandHint(WHAT_IS_OPEN)).toBe('Opens the card of what is selected: Tab walks it, Esc closes it')
  })

  it('says “travel” in that line in AI factory, and not among its keywords: a keyword is read in Basic too, where the word plays the data flow', () => {
    useUI.setState({ appMode: 'factory' })

    expect(commandHint(WHAT_IS_OPEN)).toMatch(/\bTravel\b/)
    expect(whatIsCommands()[0].keywords).not.toMatch(/travel/i)
  })
})
