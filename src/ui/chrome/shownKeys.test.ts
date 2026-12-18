// @vitest-environment jsdom
import { readdirSync, readFileSync } from 'node:fs'
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { atEveryPlace } from '../../commands/letterPlacesTestkit'
import { keysRest } from '../../commands/meta'
import { allCommands, getCommand, isSingleKey, liveChord, registerCommands, setSingleKeysEnabled, shownChord } from '../../commands/registry'
import type { Command } from '../../commands/registry'
import { startShell } from '../../store/shellChoice'
import { chooseTypedLetters, resetTypedLetters } from '../../store/typedLetters'
import { shellCommand } from '../factory/useShellCommand'
import { chordOf as chordOfInspector } from '../inspector/bind'
import { chordOf as chordOfRail } from '../rail/run'
import { letterDoesHere } from './leanPlace'
import { commandSnapshot, useLiveChord } from './useCommand'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

/**
 * The key that a button shows, in its tip or as a key cap, is a key that runs its command when it is pressed now.
 * Every control asks one answer of the registry (`liveChord`), by one of the roads below; no file outside
 * src/commands reads the first key of a command by itself.
 */

/** The roads by which a control asks for the key of its command. */
const ROADS: Record<string, (id: string) => string | undefined> = {
  'the state of a command (useCommand)': (id) => commandSnapshot(id).chord,
  'the state of a control of the factory shell (useShellCommand)': (id) => shellCommand(id).chord,
  'chordOf of the inspector': chordOfInspector,
  'chordOf of the rail': chordOfRail,
}

const BARE_LETTER = /^\p{L}$/u
const made = (id: string, key: string): Command => ({ id, title: `Made for a key: ${id}`, group: 'Edit', keys: [key], run: () => {} })

/** A command that an extension might bring, on a letter of another alphabet (written by its number, never typed). */
const ON_ANOTHER_ALPHABET = made('test.shownKeys.zhe', String.fromCodePoint(0x436))
/** Keys that are no bare letter: each runs its command wherever a letter starts a name. */
const NO_LETTERS = [made('test.shownKeys.digit', '7'), made('test.shownKeys.sign', ';'), made('test.shownKeys.shift', 'Shift+Q'), made('test.shownKeys.named', 'Home'), made('test.shownKeys.chord', 'Mod+Alt+Q')]

/** Commands of the app that buttons of the simple UI show, each on a bare letter first. */
const ON_BUTTONS = ['agent.chat', 'flow.burst', 'run.sendOne', 'factory.dock', 'layer.addAbove', 'view.grid']

const onALetter = (): Command[] => allCommands().filter((command) => !command.hidden && BARE_LETTER.test(command.keys?.[0] ?? '') && !keysRest(command.id))
const keysOf = (id: string): string[] => getCommand(id)?.keys ?? []

beforeAll(() => {
  registerAllCommands()
  registerCommands([ON_ANOTHER_ALPHABET, ...NO_LETTERS])
})

afterEach(() => {
  setSingleKeysEnabled(true)
  resetTypedLetters()
  startShell('full')
})

describe('the key that a button shows', () => {
  it('is no bare letter where a typed letter starts the name of a shape, to add one or to go to one: the other key of the command or none; where letters run shortcuts it is the letter', () => {
    const ids = onALetter().map((command) => command.id)
    expect(ids).toEqual(expect.arrayContaining([...ON_BUTTONS, ON_ANOTHER_ALPHABET.id]))
    startShell('lean')
    const met = atEveryPlace((letterDoes, where) => {
      for (const [road, shown] of Object.entries(ROADS)) {
        for (const id of ids) {
          const runs = letterDoes === 'shortcut' ? keysOf(id) : keysOf(id).filter((key) => !BARE_LETTER.test(key))
          expect(shown(id), `${road}: ${id}, ${where}`).toBe(shownChord(runs))
        }
      }
    })
    expect(new Set(met)).toEqual(new Set(['name', 'find', 'shortcut']))
  })

  it('is the other key of the chat, with Ctrl or Cmd, where its letter starts a name, and nothing for a command whose letter is its only key', () => {
    startShell('lean')
    chooseTypedLetters('shape')
    expect(letterDoesHere(true)).toBe('name')
    const other = keysOf('agent.chat').find((key) => !isSingleKey(key))
    expect(other).toBeDefined()
    expect(shellCommand('agent.chat').chord).toBe(other)
    for (const id of ['flow.burst', 'factory.dock', 'layer.addAbove', ON_ANOTHER_ALPHABET.id]) {
      for (const [road, shown] of Object.entries(ROADS)) expect(shown(id), `${road}: ${id}`).toBeUndefined()
    }
  })

  it('is a digit, a sign, Shift with a letter, a named key or a chord at every place, as the command has it', () => {
    startShell('lean')
    atEveryPlace((_, where) => {
      for (const [road, shown] of Object.entries(ROADS)) for (const { id, keys } of NO_LETTERS) expect(shown(id), `${road}: ${id}, ${where}`).toBe(keys![0])
    })
  })

  it('is the first key of every command in the advanced UI, or its other key where the first is a function key; there the keys of no command rest', () => {
    startShell('full')
    const resting = new Set<string>()
    atEveryPlace((_, where) => {
      // The commands of a place come and go with it: each place is asked for its own.
      for (const { id, keys } of allCommands().filter((command) => (command.keys?.length ?? 0) > 0)) {
        expect(liveChord(id), `${id}, ${where}`).toBe(keysRest(id) ? undefined : shownChord(keys))
        if (keysRest(id)) resting.add(id)
      }
    })
    expect([...resting]).toEqual([])
    for (const [road, shown] of Object.entries(ROADS)) for (const { id } of onALetter()) expect(shown(id), `${road}: ${id}`).toBe(keysOf(id)[0])
  })

  it('is no key of one character while single-key shortcuts are off, in the simple UI and in the advanced UI', () => {
    const ids = [...onALetter(), ...NO_LETTERS].map((command) => command.id)
    for (const shell of ['lean', 'full'] as const) {
      startShell(shell)
      setSingleKeysEnabled(false)
      atEveryPlace((_, where) => {
        for (const [road, shown] of Object.entries(ROADS)) {
          for (const id of ids) expect(shown(id), `${road}: ${id}, ${shell}, ${where}`).toBe(shownChord(keysOf(id).filter((key) => !isSingleKey(key))))
        }
      })
      setSingleKeysEnabled(true)
    }
  })

  it('of a control of the factory shell is one of the own keys of its command: the key of a hidden twin is shown by the control that knows whether the twin can run', () => {
    const [step, twin] = ['run.stepForward', 'run.stepForward.page']
    expect(getCommand(twin)?.title).toBe(getCommand(step)?.title)
    setSingleKeysEnabled(false)
    expect(liveChord(step)).toBe(keysOf(twin)[0])
    expect(shellCommand(step).chord).toBeUndefined()
    expect(shellCommand(twin).chord).toBe(keysOf(twin)[0])
  })

  it('is drawn again the moment the letters are given to the shortcuts and taken back, and when single-key shortcuts are switched', () => {
    startShell('lean')
    chooseTypedLetters('shape')
    const drawn: Array<string | undefined> = []
    const Probe = () => {
      drawn.push(useLiveChord('agent.chat'))
      return null
    }
    const root = createRoot(document.createElement('div'))
    act(() => root.render(createElement(Probe)))
    act(() => chooseTypedLetters('shortcuts'))
    act(() => chooseTypedLetters('shape'))
    act(() => setSingleKeysEnabled(false))
    act(() => root.unmount())
    const [letter, other] = keysOf('agent.chat')
    expect(drawn.filter((chord, index) => chord !== drawn[index - 1])).toEqual([other, letter, other])
  })
})

describe('the sources', () => {
  const read = readdirSync('src', { recursive: true, encoding: 'utf8' })
    .map((file) => file.replaceAll('\\', '/'))
    .filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file) && !file.startsWith('commands/'))
  const linesWith = (pattern: RegExp): string[] =>
    read.flatMap((file) =>
      readFileSync(`src/${file}`, 'utf8')
        .split('\n')
        .flatMap((line, index) => (pattern.test(line) ? [`src/${file}:${index + 1}`] : [])),
    )

  it('read the first key of a command nowhere outside src/commands: a control asks the registry which key runs its command now', () => {
    expect(read.length).toBeGreaterThan(1000)
    expect(linesWith(/keys\?\.\[0\]/)).toEqual([])
  })

  it('keep the rule of single keys beside the keys of a command in one file outside src/commands, the rows of the right-click menu', () => {
    expect([...new Set(linesWith(/\bisSingleKey\b/).map((line) => line.split(':')[0]))]).toEqual(['src/scene/overlay/menuRows.ts'])
  })
})
