// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { chordTokens, registerCommands, unregisterCommands } from '../commands/registry'
import type { Command } from '../commands/registry'
import { createDocument, createEdge, createNode } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { capsOf, CLIP_THEMES, clipDigests, clipFile, clipsOf } from './clips'
import type { Task, Tutorial } from './types'

/*
 * The digest in a clip's name, on a made-up tutorial over made-up commands: it moves when the picture would and
 * only then. And the caps a film draws for a chord, the same on every machine.
 */

const command = (id: string, title: string, keys?: string[]): Command => ({ id, title, group: 'Help', keys, run: () => {} })
const MADE_UP = [command('made.grow', 'Grow the drawing', ['=']), command('made.turn', 'Turn it round', ['Mod+Shift+3']), command('made.named', 'Do the unnamed thing'), command('help.palette', 'Find a command', ['Mod+K'])]

beforeEach(() => registerCommands(MADE_UP))
afterEach(() => unregisterCommands(MADE_UP.map((one) => one.id)))

/** Two boxes joined, the second `x` to the right: built anew at each call, with ids of its own. */
function drawing(x = 200): ArchDocument {
  const doc = createDocument('Practice: made up')
  const first = createNode({ layerId: doc.groundLayerId, kind: 'roundedBox', label: 'First', x: 0, z: 0 })
  const second = createNode({ layerId: doc.groundLayerId, kind: 'roundedBox', label: 'Second', x, z: 0 })
  const joined = createEdge({ source: first.id, target: second.id })
  doc.nodes[first.id] = first
  doc.nodes[second.id] = second
  doc.edges[joined.id] = joined
  return doc
}

const task = (id: string, keys: Task['keys'], say = 'Do it.'): Task => ({ id, say, point: { region: 'stage' }, keys, done: () => true })

const TASKS: Task[] = [task('grow', [{ run: 'made.grow' }]), task('mark', [{ select: 'Second' }]), task('turn', [{ run: 'made.turn' }]), task('unnamed', [{ run: 'made.named' }])]

function madeUp(change: Partial<Tutorial> = {}): Tutorial {
  return { id: 'madeUp', title: 'Made up', about: 'A tutorial of a test.', app: 'factory', drawing, opens: { view: 'build', mode: '2d' }, tasks: TASKS, ...change }
}

/** The digests in the order of the tasks. */
const digests = (tutorial: Tutorial): string[] => [...clipDigests(tutorial).values()]

/** Which tasks have another digest than in the tutorial as it is made up, by their place. */
function moved(tutorial: Tutorial): number[] {
  const was = digests(madeUp())
  return digests(tutorial).flatMap((digest, i) => (digest === was[i] ? [] : [i]))
}

const withTask = (at: number, change: Partial<Task>): Tutorial => madeUp({ tasks: TASKS.map((one, i) => (i === at ? { ...one, ...change } : one)) })

describe('the digest of a clip', () => {
  it('is the same for two buildings of the drawing, which have other ids', () => {
    expect(drawing().id).not.toBe(drawing().id)
    expect(digests(madeUp())).toEqual(digests(madeUp()))
    expect(new Set(digests(madeUp())).size).toBe(TASKS.length)
  })

  it('does not hold a task’s id or a sentence: the card is not in the picture', () => {
    expect(moved(withTask(1, { id: 'markIt' }))).toEqual([])
    expect(moved(withTask(1, { say: 'Mark the second shape.', then: 'It is marked.' }))).toEqual([])
    expect(moved(madeUp({ title: 'Another title', about: 'Another line.', end: 'Done with it.' }))).toEqual([])
  })

  it('moves for every task of a tutorial whose drawing, interface or opening changed', () => {
    const all = TASKS.map((_, i) => i)
    expect(moved(madeUp({ drawing: () => drawing(260) }))).toEqual(all)
    expect(moved(madeUp({ drawing: () => ({ ...drawing(), name: 'Practice: another' }) }))).toEqual(all)
    expect(moved(madeUp({ opens: { view: 'build', mode: '3d' } }))).toEqual(all)
    expect(moved(madeUp({ opens: { view: 'build', mode: '2d', scenario: 'A busy day' } }))).toEqual(all)
    expect(moved(madeUp({ app: 'basic' }))).toEqual(all)
  })

  it('moves for a task whose keys or point changed, and for every later one where the keys did', () => {
    expect(moved(withTask(1, { keys: [{ select: 'First' }] }))).toEqual([1, 2, 3])
    expect(moved(withTask(1, { point: { shape: 'Second' } }))).toEqual([1])
  })

  it('moves for the tasks that run a command whose key or title changed in the registry, and for no other', () => {
    /** Which tasks' digests a command registered anew moves. */
    const movedBy = (anew: Command): boolean[] => {
      const was = digests(madeUp())
      registerCommands([anew])
      return digests(madeUp()).map((digest, i) => digest !== was[i])
    }
    expect(movedBy(command('made.grow', 'Grow the drawing', ['Shift+=']))).toEqual([true, false, false, false])
    // A command with no key is filmed by the list of commands: its title is typed there, after the list's own key.
    expect(movedBy(command('made.named', 'Do the thing that has a name now'))).toEqual([false, false, false, true])
    expect(movedBy(command('help.palette', 'Find a command', ['/']))).toEqual([false, false, false, true])
    // The title of a command that has a key is in no picture.
    expect(movedBy(command('made.turn', 'Turn it the other way', ['Mod+Shift+3']))).toEqual([false, false, false, false])
  })

  it('answers a tutorial of Basic a digest and a clip for each of its tasks, with a file in each theme', () => {
    const ofBasic = madeUp({ app: 'basic' })
    expect(clipDigests(ofBasic).size).toBe(TASKS.length)
    const listed = clipsOf(ofBasic)
    expect(listed.map((one) => one.task)).toEqual(TASKS.map((one) => one.id))
    for (const clip of listed) for (const theme of CLIP_THEMES) expect(clip.files[theme]).toBe(clipFile('madeUp', clip.task, theme, clip.digest))
  })
})

describe('a clip’s file', () => {
  it('is named by its tutorial, its task, its theme and its digest', () => {
    expect(clipFile('firstSteps', 'zoom', 'dark', 'abc123')).toBe('firstSteps/zoom.dark.abc123.webm')
  })

  it('is listed for every task in each theme, at the digest of now', () => {
    const listed = clipsOf(madeUp())
    expect(listed.map((one) => one.task)).toEqual(TASKS.map((one) => one.id))
    expect(listed.map((one) => one.digest)).toEqual(digests(madeUp()))
    expect(listed[0].files).toEqual({ dark: `madeUp/grow.dark.${listed[0].digest}.webm`, light: `madeUp/grow.light.${listed[0].digest}.webm` })
  })
})

describe('the caps of a film', () => {
  it('name each held key both ways, in one order on every machine', () => {
    expect(capsOf('Mod+K')).toEqual(['Ctrl / ⌘', 'K'])
    expect(capsOf('Shift+Mod+Z')).toEqual(['Shift ⇧', 'Ctrl / ⌘', 'Z'])
    expect(capsOf('Alt+N')).toEqual(['Alt ⌥', 'N'])
    expect(capsOf('Ctrl+Tab')).toEqual(['Ctrl ⌃', 'Tab'])
  })

  it('put two held keys in the order a card prints their signs in on a Mac', async () => {
    vi.stubGlobal('navigator', { platform: 'MacIntel', userAgent: '' })
    vi.resetModules()
    const onAMac = await import('../commands/registry')
    vi.unstubAllGlobals()
    vi.resetModules()
    for (const chord of ['Mod+Shift+Z', 'Shift+Alt+3', 'Mod+Ctrl+F']) {
      const signs = capsOf(chord).slice(0, -1).map((cap) => cap.at(-1))
      expect(signs, chord).toEqual(onAMac.chordTokens(chord).slice(0, -1))
    }
  })

  it('print the last key as the registry prints it everywhere', () => {
    expect(capsOf('Shift+3')).toEqual(['Shift ⇧', '3'])
    expect(capsOf('=')).toEqual(['='])
    expect(capsOf('ArrowRight')).toEqual(['→'])
    expect(capsOf('Enter')).toEqual(['⏎'])
    expect(capsOf('p')).toEqual(['P'])
  })

  it('a film shows the last key by the same cap on every machine', () => {
    expect([capsOf('Alt+Enter'), capsOf('Backspace')]).toEqual([['Alt ⌥', '⏎'], ['⌫']])
    for (const chord of ['Mod+Enter', 'Alt+Backspace', 'ArrowRight', 'Shift+3']) expect(capsOf(chord).at(-1), chord).toBe(chordTokens(chord, 'mac').at(-1))
  })
})
