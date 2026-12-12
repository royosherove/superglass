// @vitest-environment jsdom
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { doors } from '../../tutorials/doors'
import type { Tutorial } from '../../tutorials/types'
import { BROWSER_KEYS } from '../browserKeys'
import { allCommands, canonicalChord, commandsForChord, getCommand, installHotkeys, IS_MAC, isFunctionKey, keysOn, registerCommands, shortcutLabel, shownChord, unregisterCommands } from '../registry'
import type { Command, Platform } from '../registry'
import { registerEveryCommand } from './everyCommand'
import * as kit from './testkit'

vi.mock('../../export', async () => (await import('./standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('./standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('./standIns')).interactionStandIn())

/*
 * A command's chords on a Mac and on Windows and Linux. One rule covers nearly all of them: `keys` is pressed with
 * Cmd on a Mac and with Ctrl everywhere else. A command whose chords differ off a Mac says so with `keysElsewhere`.
 * These tests run as Windows and Linux do; what a Mac does is asked of a registry that is loaded as a Mac loads it.
 */

const PLATFORMS: Platform[] = ['mac', 'other']
const command = (id: string, more: Partial<Command> = {}): Command => ({ id, title: id, group: 'Help', run: () => {}, ...more })
const idsOn = (chord: string, registry: Pick<typeof import('../registry'), 'commandsForChord'> = { commandsForChord }): string[] =>
  registry.commandsForChord(chord).map((one) => one.id)

/** Runs `run` with the registry, and whatever it loads after it, as a Mac loads them: the registry asks once which computer it is on. */
async function onAMac<T>(run: (registry: typeof import('../registry')) => T | Promise<T>): Promise<T> {
  const platform = vi.spyOn(navigator, 'platform', 'get').mockReturnValue('MacIntel')
  vi.resetModules()
  try {
    const registry = await import('../registry')
    expect(registry.IS_MAC).toBe(true)
    return await run(registry)
  } finally {
    platform.mockRestore()
    vi.resetModules()
  }
}

beforeAll(async () => {
  expect(IS_MAC).toBe(false)
  await registerEveryCommand()
}, 240_000)

describe('a command that names other chords for Windows and Linux', () => {
  const BOTH = command('t.platform.both', { keys: ['Alt+Shift+F7', 'Alt+Shift+F8'], keysElsewhere: ['Alt+Shift+F8', 'Alt+Shift+F9'] })
  const PLAIN = command('t.platform.plain', { keys: ['Alt+Shift+F7'] })
  const NO_KEYS = command('t.platform.none')

  it('is heard and shown by that list off a Mac', () => {
    registerCommands([BOTH])
    try {
      expect([idsOn('Alt+Shift+F7'), idsOn('Alt+Shift+F8'), idsOn('Alt+Shift+F9')]).toEqual([[], [BOTH.id], [BOTH.id]])
      expect(getCommand(BOTH.id)?.keys).toEqual(BOTH.keysElsewhere)
      expect(shortcutLabel(BOTH.id)).toBe('Alt+Shift+F8')
    } finally {
      unregisterCommands([BOTH.id])
    }
  })

  it('is heard and shown by its keys on a Mac', async () => {
    await onAMac((mac) => {
      mac.registerCommands([BOTH])
      expect([idsOn('Alt+Shift+F7', mac), idsOn('Alt+Shift+F8', mac), idsOn('Alt+Shift+F9', mac)]).toEqual([[BOTH.id], [BOTH.id], []])
      expect(mac.getCommand(BOTH.id)).toBe(BOTH)
      expect(mac.shortcutLabel(BOTH.id)).toBe('⌥⇧F7')
    })
  })

  it('says what was declared for each platform, whichever computer asks', async () => {
    const declared = { mac: BOTH.keys, other: BOTH.keysElsewhere }
    registerCommands([BOTH])
    try {
      expect({ mac: keysOn(BOTH.id, 'mac'), other: keysOn(BOTH.id, 'other') }).toEqual(declared)
    } finally {
      unregisterCommands([BOTH.id])
    }
    await onAMac((mac) => {
      mac.registerCommands([BOTH])
      expect({ mac: mac.keysOn(BOTH.id, 'mac'), other: mac.keysOn(BOTH.id, 'other') }).toEqual(declared)
    })
  })

  it('leaves a command without such a list as the object that was registered, with the same chords on both platforms', () => {
    registerCommands([PLAIN, NO_KEYS])
    try {
      expect([getCommand(PLAIN.id), getCommand(NO_KEYS.id)]).toEqual([PLAIN, NO_KEYS])
      expect(getCommand(PLAIN.id)).toBe(PLAIN)
      expect(getCommand(NO_KEYS.id)).toBe(NO_KEYS)
      expect(PLATFORMS.map((platform) => [keysOn(PLAIN.id, platform), keysOn(NO_KEYS.id, platform)])).toEqual([
        [PLAIN.keys, []],
        [PLAIN.keys, []],
      ])
    } finally {
      unregisterCommands([PLAIN.id, NO_KEYS.id])
    }
  })

  it('is forgotten with its chords when the command is unregistered, and follows a command that is registered again', () => {
    registerCommands([BOTH])
    registerCommands([{ ...BOTH, keys: ['Alt+Shift+F7'], keysElsewhere: undefined }])
    expect(PLATFORMS.map((platform) => keysOn(BOTH.id, platform))).toEqual([['Alt+Shift+F7'], ['Alt+Shift+F7']])
    unregisterCommands([BOTH.id])
    expect(PLATFORMS.map((platform) => keysOn(BOTH.id, platform))).toEqual([[], []])
    expect(idsOn('Alt+Shift+F7')).toEqual([])
  })
})

describe('the chords of every command, on a Mac and on Windows and Linux', () => {
  const withChords = (platform: Platform): string[] =>
    allCommands()
      .filter((one) => keysOn(one.id, platform).length > 0)
      .map((one) => one.id)

  it('give every command that has a chord on a Mac one off a Mac, and the other way', () => {
    expect(withChords('mac').length).toBeGreaterThan(100)
    expect(withChords('other')).toEqual(withChords('mac'))
  })

  it('show a chord that is no function key, on both platforms', () => {
    const taughtByFunctionKey = PLATFORMS.flatMap((platform) =>
      withChords(platform)
        .filter((id) => isFunctionKey(shownChord(keysOn(id, platform)) ?? ''))
        .map((id) => `${id} on ${platform}`),
    )
    expect(taughtByFunctionKey).toEqual([])
  })

  it('write the key that is Ctrl off a Mac as Mod: a chord that names Ctrl is never heard there', () => {
    const namesCtrl = allCommands().filter((one) => keysOn(one.id, 'other').some((chord) => chord.split('+').includes('Ctrl')))
    expect(namesCtrl.map((one) => one.id)).toEqual([])
  })

  /** The commands that stand on each chord on a platform, by what they declared for it. */
  function standingOn(platform: Platform): Map<string, string[]> {
    const ids = new Map<string, string[]>()
    for (const one of allCommands())
      for (const chord of keysOn(one.id, platform).map(canonicalChord)) ids.set(chord, [...(ids.get(chord) ?? []), one.id])
    return ids
  }
  /** What stands on the chord of every row of the table that says `page`, on both platforms. */
  const onRowsThatSay = (...page: string[]) =>
    PLATFORMS.flatMap((platform) => {
      const standing = standingOn(platform)
      return BROWSER_KEYS[platform].filter((row) => page.includes(row.page)).map((row) => ({ row, platform, ids: standing.get(row.chord) ?? [] }))
    })
  const place = ({ row, platform }: { row: { chord: string; where?: string }; platform: Platform }): string =>
    `${row.chord} (${row.where ?? platform})`

  it('are never one that the page does not hear or one that is left to the browser', () => {
    const kept = onRowsThatSay('never', 'leave').flatMap((one) => one.ids.map((id) => `${id} on ${place(one)}: ${one.row.use}`))
    expect(kept).toEqual([])
  })

  it('are one that a system takes on some computers only for the commands the table names there', () => {
    const lost = onRowsThatSay('loss')
    expect(lost.length).toBeGreaterThan(10)
    expect(Object.fromEntries(lost.map((one) => [place(one), one.ids]))).toEqual(Object.fromEntries(lost.map((one) => [place(one), one.row.only])))
  })

  it('are one that the app takes from the browser on every chord the table says it takes', () => {
    const taken = onRowsThatSay('take')
    expect(taken.length).toBeGreaterThan(40)
    expect(taken.filter((one) => one.ids.length === 0).map(place)).toEqual([])
  })

  it('differ off a Mac for Redo alone: a new exception is written here', () => {
    const exceptions = allCommands().flatMap((one) => (one.keysElsewhere ? [[one.id, one.keysElsewhere] as const] : []))
    expect(Object.fromEntries(exceptions)).toEqual({ 'edit.redo': ['Mod+Y', 'Shift+Mod+Z'] })
  })

  it('differ for no command that a lesson films: one film is shown on both platforms', async () => {
    // One lesson after another, as the tests of the tutorials load them: lessons loaded side by side after the
    // registry was loaded anew can meet a module of the table that is still loading.
    const lessons: Tutorial[] = []
    for (const door of doors()) if (door.load) lessons.push(await door.load())
    expect(lessons.length).toBeGreaterThan(5)
    const filmed = new Set(lessons.flatMap((lesson) => lesson.tasks.flatMap((task) => task.keys.flatMap((act) => ('run' in act ? [act.run] : [])))))
    expect(filmed.size).toBeGreaterThan(20)
    expect([...filmed].filter((id) => getCommand(id)?.keysElsewhere)).toEqual([])
  })
})

describe('Redo', () => {
  /** An arrow moves a shape, Undo takes the move back: whether the chord then lays it again. */
  function redoes(chord: string, registry: Pick<typeof import('../registry'), 'installHotkeys'>, { press, resetApp, select, position }: typeof kit): boolean {
    const uninstall = registry.installHotkeys(window)
    try {
      resetApp()
      select(['a'])
      press('ArrowRight')
      press('Mod+Z')
      expect(position('a')).toEqual({ x: 0, z: 0 })
      press(chord)
      return position('a')?.x === 20
    } finally {
      uninstall()
    }
  }

  it('shows Ctrl+Y on Windows and Linux, and Ctrl+Y and Ctrl+Shift+Z both redo there', () => {
    expect(shortcutLabel('edit.redo')).toBe('Ctrl+Y')
    expect(getCommand('edit.redo')?.keys).toEqual(['Mod+Y', 'Shift+Mod+Z'])
    expect([redoes('Mod+Y', { installHotkeys }, kit), redoes('Shift+Mod+Z', { installHotkeys }, kit)]).toEqual([true, true])
  })

  it('shows Shift+Cmd+Z on a Mac as it did, and Shift+Cmd+Z and Cmd+Y both redo there', async () => {
    await onAMac(async (mac) => {
      const { registerAllCommands } = await import('./index')
      const macKit = await import('./testkit')
      registerAllCommands()
      expect(mac.shortcutLabel('edit.redo')).toBe('⇧⌘Z')
      expect(mac.getCommand('edit.redo')?.keys).toEqual(['Shift+Mod+Z', 'Mod+Y'])
      expect([redoes('Shift+Mod+Z', mac, macKit), redoes('Mod+Y', mac, macKit)]).toEqual([true, true])
    })
  }, 240_000)
})
