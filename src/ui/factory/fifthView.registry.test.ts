// @vitest-environment jsdom
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { shortcutSections } from '../../commands/cheatsheet/model'
import { registerAllCommands } from '../../commands/defs/index'
import { press, resetApp } from '../../commands/defs/testkit'
import { commandUnavailable } from '../../commands/meta'
import { paletteRows } from '../../commands/palette/model'
import { allCommands, chordConflicts, commandsForChord, getCommand, installHotkeys, isEnabled, shortcutLabel } from '../../commands/registry'
import { NO_LOAD_TO_PLAY } from '../../factory/words/loadTitles'
import { FACTORY_VIEWS, useUI } from '../../store/uiStore'
import { factoryViewParts } from './slots'
import { FACTORY_VIEW_INFO, viewHasTab } from './views'

/*
 * The fifth view in the first paint, as the registry has it: with the app's own
 * commands made and NOTHING registered by the view's folder yet, which is how every page starts, the command
 * that opens Bottleneck has its chord, can run and is found, exactly as the four views' are, so that the fifth
 * tab is never greyed and never without its key. No view is made to wait here: this is the table as it ships.
 * What the registry does for a view that waits for its card is held in src/commands/defs/factory.fifth.test.ts.
 */

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

const OPENS = 'factory.view.bottleneck'
const CHORD = 'Alt+Shift+5'

let uninstall = () => {}

beforeAll(() => {
  registerAllCommands()
  uninstall = installHotkeys(window)
})
afterAll(() => uninstall())

beforeEach(() => {
  resetApp()
})

const ui = () => useUI.getState()

describe('the fifth view when the page starts: its folder has registered nothing yet', () => {
  it('is on the strip, with no card and no part registered', () => {
    expect(factoryViewParts('bottleneck')).toEqual({})
    expect(FACTORY_VIEW_INFO.bottleneck.needsCard).toBeUndefined()
    for (const view of FACTORY_VIEWS) expect(viewHasTab(view), view).toBe(true)
  })

  it('has its command as the four have theirs: its chord, never hidden, able to run, alone on its chord', () => {
    const command = getCommand(OPENS)!
    expect(command).toMatchObject({ title: 'Go to Bottleneck', group: 'Factory', keys: [CHORD] })
    expect(command.hidden).toBeFalsy()
    expect(isEnabled(command)).toBe(true)
    expect(commandUnavailable(OPENS)).toBeUndefined()
    expect(shortcutLabel(OPENS)).toBeDefined()
    expect(commandsForChord(CHORD).map((one) => one.id)).toEqual([OPENS])
    expect(chordConflicts().filter((conflict) => conflict.ids.includes(OPENS))).toEqual([])
    // After the four, in the order of the tabs.
    expect(allCommands().map((one) => one.id).filter((id) => id.startsWith('factory.view.'))).toEqual(FACTORY_VIEWS.map((view) => `factory.view.${view}`))
  })

  it('opens with Alt+Shift+5 from AI factory and from Basic, before the view’s folder has loaded', () => {
    for (const appMode of ['factory', 'basic'] as const) {
      // On a US keyboard, which types "%" there, and on one that keeps its digits behind Shift, which sends the digit.
      for (const key of ['%', '5']) {
        useUI.setState({ appMode, factoryView: 'story' })
        expect(press(CHORD, document.body, { key }).defaultPrevented, `${appMode}, ${key}`).toBe(true)
        expect(ui(), `${appMode}, ${key}`).toMatchObject({ appMode: 'factory', factoryView: 'bottleneck' })
        expect(getCommand(OPENS)!.checked?.(), `${appMode}, ${key}`).toBe(true)
      }
    }
    // Shift+5 still presents: the fifth view is not on the fifth digit with Shift alone.
    expect(commandsForChord('Shift+5').map((one) => one.id)).toEqual(['factory.present'])
  })

  it('is found in the palette by its name and is on the cheat sheet, in AI factory and in Basic', () => {
    const found = (query: string): string[] => paletteRows(allCommands(), query).flatMap((row) => (row.type === 'command' ? [row.command.id] : []))
    const onSheet = (appMode: 'factory' | 'basic'): string[] => {
      useUI.setState({ appMode })
      return shortcutSections(allCommands(), true, { appMode, factoryView: 'build' })
        .flatMap((section) => section.rows)
        .map((row) => row.key)
    }
    for (const query of ['bottleneck', 'toc', 'theory of constraints']) expect(found(query), query).toContain(OPENS)
    expect(onSheet('factory')).toContain(OPENS)
    expect(onSheet('basic')).toContain(OPENS)
  })

  it('offers playing all the work at once: in the registry, not hidden, and it says why where the scenario has no load', () => {
    const stream = getCommand('factory.stream')!
    expect(stream).toBeDefined()
    expect(stream.hidden).toBeFalsy()
    // The scenario in hand after a reset is the built-in working day, which has a load.
    const reason = commandUnavailable('factory.stream')
    expect(reason === undefined || reason === NO_LOAD_TO_PLAY).toBe(true)
    expect(isEnabled(stream)).toBe(reason === undefined)
  })
})
