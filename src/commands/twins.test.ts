import { afterEach, describe, expect, it } from 'vitest'
import { splitDefs } from './meta'
import { liveChord, registerCommands, unregisterCommands } from './registry'
import type { Command } from './registry'
import { twinChords, withTwins } from './twins'

const run = () => {}
const COMMANDS: Command[] = [
  { id: 'run.stepForward', title: 'Next step', group: 'Factory', keys: ["'"], run },
  { id: 'run.stepForward.page', title: 'Next step', group: 'Factory', keys: ['PageDown'], hidden: true, run },
  { id: 'help.palette', title: 'Find a command', group: 'Help', keys: ['Mod+K', '/'], run },
  { id: 'help.palette.fromField', title: 'Find a command', group: 'Help', keys: ['mod+k'], hidden: true, run },
  // Not twins: another title, another group, a base that is itself hidden, no base at all, not hidden.
  { id: 'edit.undo', title: 'Undo', group: 'Edit', keys: ['Mod+Z'], run },
  { id: 'edit.undo.other', title: 'Undo something else', group: 'Edit', keys: ['F9'], hidden: true, run },
  { id: 'edit.undo.elsewhere', title: 'Undo', group: 'View', keys: ['F8'], hidden: true, run },
  { id: 'secret', title: 'Secret', group: 'Edit', keys: ['F7'], hidden: true, run },
  { id: 'secret.twin', title: 'Secret', group: 'Edit', keys: ['F6'], hidden: true, run },
  { id: 'orphan.twin', title: 'Orphan', group: 'Edit', keys: ['F5'], hidden: true, run },
  { id: 'edit.redo', title: 'Redo', group: 'Edit', keys: ['Mod+Y'], run },
  { id: 'edit.redo.again', title: 'Redo', group: 'Edit', keys: ['F4'], run },
]

describe('hidden twins', () => {
  const twins = twinChords(COMMANDS)

  it('gives a listed command the keys of its hidden twin', () => {
    expect([...twins.keys()]).toEqual(['run.stepForward', 'help.palette'])
    expect(withTwins(COMMANDS[0], twins)).toEqual(["'", 'PageDown'])
  })

  it('lists a chord once, however it is written, the command’s own chords first', () => {
    expect(withTwins(COMMANDS[2], twins)).toEqual(['Mod+K', '/'])
  })

  it('leaves alone a command that has no twin', () => {
    expect(withTwins(COMMANDS[4], twins)).toEqual(['Mod+Z'])
    expect(withTwins(COMMANDS[10], twins)).toEqual(['Mod+Y'])
    expect(withTwins({ id: 'no.keys', title: 'No keys', group: 'Edit', run }, twins)).toEqual([])
  })
})

describe('the keys of presenting beside the Page twins (docs/design/ai-factory-spec.md, 2.8)', () => {
  /*
   * While presenting, the arrows, Enter, Backspace, Home and Esc step and end: hidden commands named like twins
   * (`run.stepForward.present` beside `run.stepForward.page`) that have titles of their own. A twin is folded
   * into a command only when it shares the command's title, so those keys are printed with no command: they
   * work only while presenting, and the toast of presenting is what teaches them.
   */
  const PLAYBACK: Command[] = [
    { id: 'factory.present', title: 'Present', group: 'Factory', keys: ['Shift+5'], run },
    { id: 'factory.present.end', title: 'Stop presenting', group: 'Factory', keys: ['Escape'], hidden: true, run },
    { id: 'run.stepForward', title: 'Next step', group: 'Factory', keys: ["'"], run },
    { id: 'run.stepForward.page', title: 'Next step', group: 'Factory', keys: ['PageDown'], hidden: true, run },
    { id: 'run.stepForward.present', title: 'Next step while presenting', group: 'Factory', keys: ['ArrowRight', 'ArrowDown', 'Enter'], hidden: true, run },
    { id: 'run.stepBack', title: 'Previous step', group: 'Factory', keys: [';'], run },
    { id: 'run.stepBack.page', title: 'Previous step', group: 'Factory', keys: ['PageUp'], hidden: true, run },
    { id: 'run.stepBack.present', title: 'Previous step while presenting', group: 'Factory', keys: ['ArrowLeft', 'ArrowUp', 'Backspace'], hidden: true, run },
    { id: 'run.restart', title: 'Back to the start', group: 'Factory', keys: ['Shift+P'], run },
    { id: 'run.restart.present', title: 'Back to the start while presenting', group: 'Factory', keys: ['Home'], hidden: true, run },
  ]
  const byId = (id: string) => PLAYBACK.find((command) => command.id === id)!

  it('folds the Page twin, which shares its command’s title, and not the one for presenting, which has its own', () => {
    const twins = twinChords(PLAYBACK)
    expect(Object.fromEntries(twins)).toEqual({ 'run.stepForward': ['PageDown'], 'run.stepBack': ['PageUp'] })
    expect(withTwins(byId('run.stepForward'), twins)).toEqual(["'", 'PageDown'])
    expect(withTwins(byId('run.stepBack'), twins)).toEqual([';', 'PageUp'])
    // Back to the start and Present keep their own chord alone: Home and Esc are not theirs to print.
    expect(withTwins(byId('run.restart'), twins)).toEqual(['Shift+P'])
    expect(withTwins(byId('factory.present'), twins)).toEqual(['Shift+5'])
  })

  it('would fold one that took its command’s title: the title is what keeps a key off the lists', () => {
    const mistaken = PLAYBACK.map((command) => (command.id === 'run.stepForward.present' ? { ...command, title: 'Next step' } : command))
    expect(withTwins(byId('run.stepForward'), twinChords(mistaken))).toEqual(["'", 'PageDown', 'ArrowRight', 'ArrowDown', 'Enter'])
  })
})

describe('a command whose keys rest (`keyRests` of its meta: another command leads on them there)', () => {
  const RESTS = ['rests', 'rests.page']
  let resting = true
  afterEach(() => {
    unregisterCommands(RESTS)
    resting = true
  })

  it('shows no key and lists none, its own or its hidden twin’s, while they rest; and shows and lists them again when they do not: the word is read each time a key is printed', () => {
    const commands = splitDefs([
      { id: 'rests', title: 'Rests', group: 'Edit', keys: ['Enter'], run, meta: { keyRests: () => resting } },
      { id: 'rests.page', title: 'Rests', group: 'Edit', keys: ['PageDown'], hidden: true, run },
    ])
    registerCommands(commands)
    const printed = () => [liveChord('rests'), withTwins(commands[0], twinChords(commands))]
    expect(printed()).toEqual([undefined, []])
    resting = false
    expect(printed()).toEqual(['Enter', ['Enter', 'PageDown']])
  })

  it('a command that says no such word shows and lists its keys (a guard)', () => {
    const commands = splitDefs([{ id: 'rests', title: 'Rests', group: 'Edit', keys: ['Enter'], run, meta: { hint: 'A second line' } }])
    registerCommands(commands)
    expect([liveChord('rests'), withTwins(commands[0], twinChords(commands))]).toEqual(['Enter', ['Enter']])
  })
})
