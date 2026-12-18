// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { startShell } from '../../store/shellChoice'
import { atEveryPlace } from '../letterPlacesTestkit'
import { commandHint, splitDefs } from '../meta'
import { registerCommands, setSingleKeysEnabled } from '../registry'
import { helpCommands } from './help'

/* The second line of "Use single-key shortcuts" in the list of commands: what the switch is at, and what a letter does while it is on. */

const SWITCH = 'help.singleKeys'
const ON = 'On. Turn off if you dictate or keys get pressed by accident'

beforeAll(() => registerCommands(splitDefs(helpCommands().filter((def) => def.id === SWITCH))))

afterEach(() => {
  setSingleKeysEnabled(true)
  startShell('full')
})

describe('the second line of the switch of single-key shortcuts', () => {
  it('says what a letter opens before its advice: the list of shapes where a typed letter adds a shape, “Go to” where it finds one; elsewhere the advice alone', () => {
    startShell('lean')
    const met = atEveryPlace((letterDoes, where) =>
      expect(commandHint(SWITCH), where).toBe(
        letterDoes === 'name'
          ? 'On. A letter opens the list of shapes. Turn off if you dictate or keys get pressed by accident'
          : letterDoes === 'find'
            ? 'On. A letter opens “Go to”. Turn off if you dictate or keys get pressed by accident'
            : ON,
      ),
    )
    expect(new Set(met)).toEqual(new Set(['name', 'find', 'shortcut']))
  })

  it('is as it was with the switch off, and in the advanced UI', () => {
    startShell('lean')
    setSingleKeysEnabled(false)
    atEveryPlace((_, where) => expect(commandHint(SWITCH), where).toBe('Off: only chords and named keys run commands'))
    setSingleKeysEnabled(true)
    startShell('full')
    atEveryPlace((_, where) => expect(commandHint(SWITCH), where).toBe(ON))
  })
})
