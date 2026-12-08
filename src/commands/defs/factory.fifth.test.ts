// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument } from '../../model/defaults'
import { FACTORY_VIEWS, useUI } from '../../store/uiStore'
import { registryLookup, resolveMenu } from '../../ui/chrome/menuModel'
import type { MenuRow } from '../../ui/chrome/menuModel'
import { FACTORY_MENUS } from '../../ui/chrome/menuSpec'
import { bottleneckCommands, NONE_NAMED } from '../../ui/factory/bottleneck/commands'
import { registerFactoryView } from '../../ui/factory/slots'
import { viewHasTab } from '../../ui/factory/views'
import { shortcutSections } from '../cheatsheet/model'
import { commandUnavailable } from '../meta'
import { paletteRows } from '../palette/model'
import type { PaletteItem } from '../palette/model'
import { allCommands, chordConflicts, commandsForChord, getCommand, installHotkeys, isEnabled, runCommand, shortcutLabel } from '../registry'
import { registerViewCommands, viewOfCommand } from './factory'
import { registerAllCommands } from './index'
import { press, resetApp } from './testkit'
import { waitForCard } from '../../ui/factory/viewsTestkit'

// `needsCard` has left the table of views: the fifth view is in the first paint, as the
// four are. This file holds what the registry does for a view that
// waits for its card (T9.8, item 4), so it makes the view wait itself, before the registry is made.
waitForCard('bottleneck')

/*
 * The fifth view, Bottleneck, as the registry has it (ai-factory-toc.md, T7.1 and T9.8, item 4). A view has a
 * tab from the moment it has registered a card (`viewHasTab` in src/ui/factory/views.ts), and with the tab come
 * the command that opens it, its chord, its rows in the palette, the cheat sheet and the Factory menu, and the
 * view's own commands. Until then the command stands in the registry, in its place after the four, and is
 * nobody's: nothing a person can see or press has changed.
 *
 * ./factory.test.ts holds the app as it is with no card; ./views.test.ts, ./registration.test.ts and
 * ../cheatsheet/sheet.test.ts hold the fifth view, on the strip, to everything the four are held to.
 */

vi.mock('../../export', async () => (await import('./standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('./standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('./standIns')).interactionStandIn())

const OPENS = 'factory.view.bottleneck'
const CHORD = 'Alt+Shift+5'
const SomeCard = () => null

let uninstall = () => {}
const takeBack: Array<() => void> = []

beforeAll(() => {
  registerAllCommands()
  // As the view's own folder does when the app has loaded it (src/ui/factory/bottleneck/index.ts).
  registerViewCommands('bottleneck', bottleneckCommands())
  uninstall = installHotkeys(window)
})
afterAll(() => uninstall())

beforeEach(() => {
  resetApp()
})
afterEach(() => {
  for (const undo of takeBack.splice(0)) undo()
})

/** The view registers what it does today: what it plays, and no card. */
const withoutCard = () => takeBack.push(registerFactoryView('bottleneck', { part: 'load', needsRun: true }))
/** The view registers a card, as it will once its card is built. */
const withCard = () => takeBack.push(registerFactoryView('bottleneck', { part: 'load', needsRun: true, Card: SomeCard }))

const ui = () => useUI.getState()
const found = (query: string): string[] =>
  paletteRows(allCommands(), query)
    .flatMap((row) => (row.type === 'command' ? [row.command.id] : []))
    .filter((id) => id === OPENS || viewOfCommand(id) === 'bottleneck')
const onSheet = (appMode: 'factory' | 'basic', singleKeys = true): string[] => {
  useUI.setState({ appMode })
  return shortcutSections(allCommands(), singleKeys, { appMode, factoryView: 'build' })
    .flatMap((section) => section.rows)
    .map((row) => row.key)
    .filter((key) => key === OPENS || key.startsWith('bottleneck.'))
}
const titlesIn = (rows: MenuRow[]): string[] => rows.flatMap((row) => (row.type === 'command' ? [row.title] : row.type === 'submenu' ? [row.title, ...titlesIn(row.rows)] : []))
const factoryMenu = (): string[] => {
  const spec = FACTORY_MENUS.find((menu) => menu.id === 'factory')!
  return titlesIn(resolveMenu(spec.entries, { lookup: registryLookup, doc: createDocument(), viewMode: '2d' }))
}
const viewCommandIds = (): string[] => allCommands().map((command) => command.id).filter((id) => id.startsWith('factory.view.'))

describe('the fifth view before it has a card', () => {
  it.each([['has registered nothing', () => {}], ['has registered what it plays, and no card', withoutCard]])('is not on the strip while it %s', (_state, register) => {
    register()
    expect(viewHasTab('bottleneck')).toBe(false)
    for (const view of FACTORY_VIEWS.filter((one) => one !== 'bottleneck')) expect(viewHasTab(view), view).toBe(true)
  })

  it('has its command in the registry, after the four, where nobody finds it: hidden, with no key, and it cannot run', () => {
    withoutCard()
    expect(viewCommandIds()).toEqual(['factory.view.build', 'factory.view.story', 'factory.view.simulate', 'factory.view.observe', OPENS, 'factory.view.movie', 'factory.view.phases'])
    const command = getCommand(OPENS)!
    expect(command).toMatchObject({ title: 'Go to Bottleneck', group: 'Factory', hidden: true })
    expect(command.keys).toBeUndefined()
    expect(shortcutLabel(OPENS)).toBeUndefined()
    expect(isEnabled(command)).toBe(false)
    expect(commandsForChord(CHORD)).toEqual([])
    expect(chordConflicts().filter((conflict) => conflict.ids.includes(OPENS))).toEqual([])
    // The four are what they were: their own keys, never hidden, always able to run.
    for (const [view, key] of [['build', 'Shift+1'], ['story', 'Shift+2'], ['simulate', 'Shift+3'], ['observe', 'Shift+4']]) {
      const one = getCommand(`factory.view.${view}`)!
      expect(one.keys, view).toEqual([key])
      expect(one.hidden, view).toBeUndefined()
      expect(one.enabled, view).toBeUndefined()
    }
  })

  it('does nothing when it is asked for: not by its chord, not by its command, from AI factory or from Basic', () => {
    withoutCard()
    for (const appMode of ['factory', 'basic'] as const) {
      useUI.setState({ appMode, factoryView: 'story' })
      // A US keyboard types "%" there. No command is on the chord: the press is left alone, as before there was
      // a fifth view.
      expect(press(CHORD, document.body, { key: '%' }).defaultPrevented, appMode).toBe(false)
      // A keyboard that keeps its digits behind Shift (a French one) sends the digit: the press is Alt and the
      // digit, which goes to saved view 5 as it always did, and to no view of the AI factory.
      press(CHORD)
      expect(runCommand(OPENS), appMode).toBe(false)
      expect(ui(), appMode).toMatchObject({ appMode, factoryView: 'story' })
    }
  })

  it('is in no list a person reads: not the palette by any of its words, not the cheat sheet, not the Factory menu', () => {
    withoutCard()
    for (const query of ['bottleneck', 'toc', 'theory of constraints', 'constraint', 'throughput', 'blocked', 'Go to Bottleneck', 'Go to the bottleneck']) {
      expect(found(query), query).toEqual([])
    }
    useUI.setState({ appMode: 'basic' })
    expect(found('bottleneck')).toEqual([])
    expect(onSheet('factory')).toEqual([])
    expect(onSheet('factory', false)).toEqual([])
    expect(onSheet('basic')).toEqual([])
    useUI.setState({ appMode: 'factory' })
    const menu = factoryMenu()
    expect(menu).toContain('Observe view')
    expect(menu.filter((title) => /bottleneck/i.test(title))).toEqual([])
  })

  it('keeps the view’s own commands in the registry and out of sight', () => {
    withoutCard()
    const own = getCommand('bottleneck.go')!
    expect(own).toMatchObject({ title: 'Go to the bottleneck', group: 'Factory', keys: ['Shift+Y'], hidden: true })
    expect(isEnabled(own)).toBe(false)
    expect(found('Go to the bottleneck')).toEqual([])
  })
})

describe('the fifth view from the moment it has registered a card', () => {
  it('is on the strip, and its command has its chord and can run, in the place it had', () => {
    withCard()
    expect(viewHasTab('bottleneck')).toBe(true)
    const command = getCommand(OPENS)!
    expect(command).toMatchObject({ title: 'Go to Bottleneck', group: 'Factory', keys: [CHORD] })
    expect(command.hidden).toBeFalsy()
    expect(isEnabled(command)).toBe(true)
    expect(commandsForChord(CHORD).map((one) => one.id)).toEqual([OPENS])
    expect(viewCommandIds()).toEqual(['factory.view.build', 'factory.view.story', 'factory.view.simulate', 'factory.view.observe', OPENS, 'factory.view.movie', 'factory.view.phases'])
    // No other command is on the chord, in either interface.
    expect(chordConflicts().filter((conflict) => conflict.ids.includes(OPENS))).toEqual([])
  })

  it('opens with Alt+Shift+5, from AI factory and from Basic alike', () => {
    withCard()
    for (const appMode of ['factory', 'basic'] as const) {
      // On a US keyboard, which types "%" there, and on one that keeps its digits behind Shift, which sends the digit.
      for (const key of ['%', '5']) {
        useUI.setState({ appMode, factoryView: 'story' })
        const event = press(CHORD, document.body, { key })
        expect(event.defaultPrevented, `${appMode}, ${key}`).toBe(true)
        expect(ui(), `${appMode}, ${key}`).toMatchObject({ appMode: 'factory', factoryView: 'bottleneck' })
        expect(getCommand(OPENS)!.checked?.(), `${appMode}, ${key}`).toBe(true)
      }
    }
    // Shift+5 still presents: the fifth view is not on the fifth digit with Shift alone.
    expect(commandsForChord('Shift+5').map((one) => one.id)).toEqual(['factory.present'])
  })

  it('is found by its name and by the theory’s words, is on the cheat sheet, and has its rows in the Factory menu', () => {
    withCard()
    for (const query of ['bottleneck', 'toc', 'theory of constraints', 'throughput', 'blocking']) expect(found(query), query).toContain(OPENS)
    expect(onSheet('factory')).toContain(OPENS)
    expect(onSheet('basic')).toEqual([OPENS])
    useUI.setState({ appMode: 'factory' })
    const menu = factoryMenu()
    expect(menu.slice(0, 6)).toEqual(['Views', 'Build view', 'Story view', 'Simulate view', 'Observe view', 'Bottleneck view'])
    // The view's own commands, under its name at the foot of the menu: every one the view has registered that is
    // not hidden, by its own title (the list is the view's, ../../ui/factory/bottleneck/commands.ts), with those
    // beyond the first fifteen that have no key under "More".
    const own = allCommands().filter((command) => command.id.startsWith('bottleneck.') && !command.hidden).map((command) => command.title)
    expect(own).toContain('Go to the bottleneck')
    const foot = menu.slice(menu.indexOf('Bottleneck'))
    expect(foot[0]).toBe('Bottleneck')
    expect(foot.slice(1).filter((title) => title !== 'More').sort()).toEqual([...own].sort())
  })

  it('typed "toc", the owner’s word for the view, its command is the first row and Enter opens the view; the word is on no row', () => {
    withCard()
    const rows = (query: string): PaletteItem[] => paletteRows(allCommands(), query).filter((row): row is PaletteItem => row.type === 'command')
    // From another view, with the view open, and from Basic (where the command is bound too): the first row, which
    // is the one Enter runs. Commands whose titles only carry t, o, c as the initials of their words ("this … of …
    // colour") are still found, under it.
    for (const [appMode, factoryView] of [['factory', 'build'], ['factory', 'bottleneck'], ['basic', 'build']] as const) {
      useUI.setState({ appMode, factoryView })
      for (const query of ['toc', 'TOC', ' toc ']) {
        const ids = rows(query).map((row) => row.command.id)
        expect(ids[0], `${appMode}, ${factoryView}, "${query}"`).toBe(OPENS)
        expect(ids.indexOf('diagram.applySimilar.colour'), `${appMode}, ${factoryView}, "${query}"`).toBeGreaterThan(0)
      }
    }
    useUI.setState({ appMode: 'factory', factoryView: 'build' })
    const [first] = rows('toc')
    expect(first.enabled).toBe(true)
    // A search word, never a word on screen (the chapter's head): the row says the view's name and its line.
    expect(first.command.title).toBe('Go to Bottleneck')
    expect(first.hint).toBe('Find the bottleneck and try the playbook on it')
    expect([first.command.title, first.hint, first.groupName].join(' ')).not.toMatch(/toc/i)
    runCommand(first.command.id)
    expect(ui()).toMatchObject({ appMode: 'factory', factoryView: 'bottleneck' })
    // The word typed out whole is what stands for the view: on the way to it the row is where its other words put it.
    expect(rows('to')[0].command.id).not.toBe(OPENS)
    // No other view is asked for by it.
    for (const view of FACTORY_VIEWS) if (view !== 'bottleneck') expect(rows('toc').map((row) => row.command.id), view).not.toContain(`factory.view.${view}`)
  })

  it('brings the view’s own commands with it: they are found, and say where to go from another view', () => {
    withCard()
    const own = getCommand('bottleneck.go')!
    expect(own.hidden).toBeFalsy()
    useUI.setState({ appMode: 'factory', factoryView: 'build' })
    expect(found('Go to the bottleneck')).toContain('bottleneck.go')
    expect(commandUnavailable('bottleneck.go')).toMatch(/^Go to Bottleneck first \(.+\)$/)
    // In its own view the foundation's one command says why it cannot run yet.
    useUI.setState({ factoryView: 'bottleneck' })
    expect(isEnabled(own)).toBe(false)
    expect(commandUnavailable('bottleneck.go')).toBe(NONE_NAMED)
  })

  it('is nobody’s again when the card is taken back', () => {
    const undo = registerFactoryView('bottleneck', { Card: SomeCard })
    expect(getCommand(OPENS)!.keys).toEqual([CHORD])
    undo()
    expect(viewHasTab('bottleneck')).toBe(false)
    expect(getCommand(OPENS)).toMatchObject({ hidden: true })
    expect(getCommand(OPENS)!.keys).toBeUndefined()
    expect(getCommand('bottleneck.go')).toMatchObject({ hidden: true })
    expect(found('bottleneck')).toEqual([])
    expect(commandsForChord(CHORD)).toEqual([])
    expect(viewCommandIds()[4]).toBe(OPENS)
  })
})
