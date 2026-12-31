// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerEveryCommand } from '../../commands/defs/everyCommand'
import { resetApp } from '../../commands/defs/testkit'
import { FACTORY_ONLY } from '../../commands/interface'
import { commandUnavailable } from '../../commands/meta'
import { listed } from '../../commands/palette/testkit'
import { allCommands, getCommand, isEnabled, runCommand } from '../../commands/registry'
import { useRun } from '../../factory'
import { useUI } from '../../store/uiStore'
import { BREAKPOINT, CLEAR_ALL, TO_BREAKPOINT } from '../breakpoints/ids'
import { WATCH, WATCH_AWAY } from './commands'
import { useWatchWindow } from './windowKept'

const page = vi.hoisted(() => ({ stands: false }))
vi.mock('../../factory/breakStop', async (original) => ({ ...(await original<typeof import('../../factory/breakStop')>()), runStandsAtStop: () => page.stands }))
vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

/** The watch window's two commands on the real registry, with every command of the app and of the five views beside them. */

const command = (id: string) => getCommand(id)!
const enabled = (id: string): boolean => isEnabled(command(id))
/** The ids the list of commands answers with for these words, the first row first. */
const found = (typed: string): string[] => listed(allCommands(), typed).map((row) => row.command.id)

beforeAll(async () => {
  await registerEveryCommand()
}, 240_000)

beforeEach(() => {
  resetApp()
  useUI.setState({ appMode: 'factory', showUI: true, presenting: false, exporting: false })
  useWatchWindow.setState({ away: true, at: null })
  useRun.setState({ playing: false })
  page.stands = false
})

describe('“Watch this stop” and “Put the watch window away”', () => {
  it('are named by what each will do, are of the group Factory, and have no key', () => {
    expect(command(WATCH).title).toBe('Watch this stop')
    expect(command(WATCH_AWAY).title).toBe('Put the watch window away')
    expect([command(WATCH).group, command(WATCH_AWAY).group]).toEqual(['Factory', 'Factory'])
    expect([command(WATCH).keys ?? [], command(WATCH_AWAY).keys ?? []]).toEqual([[], []])
  })

  it('with no run at a stop both are greyed, and each says why', () => {
    expect([enabled(WATCH), enabled(WATCH_AWAY)]).toEqual([false, false])
    expect(commandUnavailable(WATCH)).toBe('Pause a run at a breakpoint first')
    expect(commandUnavailable(WATCH_AWAY)).toBe('The watch window is not in sight')
    runCommand(WATCH)
    expect(useWatchWindow.getState().away).toBe(true)
  })

  it('at a stop the first can run and the second cannot; after it the other way round, and each says why', () => {
    page.stands = true
    expect([enabled(WATCH), enabled(WATCH_AWAY)]).toEqual([true, false])
    expect(commandUnavailable(WATCH_AWAY)).toBe('The watch window is not in sight')
    runCommand(WATCH)
    expect(useWatchWindow.getState().away).toBe(false)
    expect([enabled(WATCH), enabled(WATCH_AWAY)]).toEqual([false, true])
    expect(commandUnavailable(WATCH)).toBe('The watch window is in sight already')
    runCommand(WATCH_AWAY)
    expect(useWatchWindow.getState().away).toBe(true)
    expect([enabled(WATCH), enabled(WATCH_AWAY)]).toEqual([true, false])
  })

  it('a window that is wanted comes by itself at the next stop: between two stops the first says to pause a run', () => {
    page.stands = true
    runCommand(WATCH)
    page.stands = false
    expect([enabled(WATCH), enabled(WATCH_AWAY)]).toEqual([false, false])
    expect(commandUnavailable(WATCH)).toBe('Pause a run at a breakpoint first')
  })

  it('while the run plays neither can run, also in its first frames, in which the playhead still stands at the stop', () => {
    page.stands = true
    runCommand(WATCH)
    useRun.setState({ playing: true })
    expect([enabled(WATCH), enabled(WATCH_AWAY)]).toEqual([false, false])
    expect(commandUnavailable(WATCH)).toBe('Pause a run at a breakpoint first')
    expect(commandUnavailable(WATCH_AWAY)).toBe('The watch window is not in sight')
  })

  it('while presenting neither can run: the window is not shown before a room, and the first says so', () => {
    page.stands = true
    useUI.setState({ presenting: true })
    expect([enabled(WATCH), enabled(WATCH_AWAY)]).toEqual([false, false])
    expect(commandUnavailable(WATCH)).toBe('The watch window is not shown while presenting')
    expect(commandUnavailable(WATCH_AWAY)).toBe('The watch window is not in sight')
  })

  it('in Basic both are greyed with the interface’s sentence, and both stay registered', () => {
    page.stands = true
    useUI.setState({ appMode: 'basic' })
    expect([enabled(WATCH), enabled(WATCH_AWAY)]).toEqual([false, false])
    expect([commandUnavailable(WATCH), commandUnavailable(WATCH_AWAY)]).toEqual([FACTORY_ONLY, FACTORY_ONLY])
    expect(allCommands().map((one) => one.id)).toEqual(expect.arrayContaining([WATCH, WATCH_AWAY]))
  })
})

describe('the words that find them in the list of commands', () => {
  it('“watch” leads with the one that can run: at a stop “Watch this stop”, with the window in sight “Put the watch window away”', () => {
    page.stands = true
    expect(found('watch')[0]).toBe(WATCH)
    runCommand(WATCH)
    expect(found('watch')[0]).toBe(WATCH_AWAY)
  })

  it('“debug” finds the breakpoints’ three and the two, the breakpoints’ first: a watch is “a debug window” too', () => {
    expect(found('debug').slice(0, 3)).toEqual(expect.arrayContaining([BREAKPOINT, CLEAR_ALL, TO_BREAKPOINT]))
    expect(found('debug')).toEqual(expect.arrayContaining([WATCH, WATCH_AWAY]))
    expect(found('debug window')).toEqual(expect.arrayContaining([WATCH, WATCH_AWAY]))
  })

  it('“debug window” at a stop with the window away leads with the one that can run, the greyed one right under it', () => {
    page.stands = true
    expect(found('debug window').slice(0, 2)).toEqual([WATCH, WATCH_AWAY])
    for (const typed of ['window debug', 'window values']) expect(found(typed).slice(0, 2), typed).toEqual([WATCH, WATCH_AWAY])
  })

  it('“debug window” with the window in sight leads with the one that puts it away; with no run at a stop the two stand greyed as they stood', () => {
    expect(found('debug window').slice(0, 2)).toEqual([WATCH_AWAY, WATCH])
    page.stands = true
    runCommand(WATCH)
    expect(found('debug window').slice(0, 2)).toEqual([WATCH_AWAY, WATCH])
  })

  it('at a stop, with the window away and with it in sight, “window” leads with what it led with before the two could step aside, and “stop” with the rows that have that word', () => {
    page.stands = true
    for (const inSight of [false, true]) {
      if (inSight) runCommand(WATCH)
      expect(found('window').slice(0, 3), String(inSight)).toEqual(['view.windowBack', 'focus.next', 'focus.previous'])
      expect(found('stop').slice(0, 2), String(inSight)).toEqual(['agent.stop', 'view.stopMoving'])
    }
  })

  it('no word of showing finds the one that puts it away, and no word of putting away the one that shows', () => {
    for (const typed of ['inspect', 'open watch']) expect(found(typed), typed).not.toContain(WATCH_AWAY)
    for (const typed of ['hide watch', 'close watch']) expect(found(typed), typed).not.toContain(WATCH)
  })
})
