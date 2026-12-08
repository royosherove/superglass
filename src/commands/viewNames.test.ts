// @vitest-environment jsdom
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument } from '../model/defaults'
import { FACTORY_VIEWS, useUI } from '../store/uiStore'
import { announcement } from '../ui/chrome/announce'
import type { StageFacts } from '../ui/chrome/announce'
import { registryLookup, resolveMenu } from '../ui/chrome/menuModel'
import type { MenuRow } from '../ui/chrome/menuModel'
import { menusFor, PHASES_MENU, STEPPING_MENU, VIEWS_MENU } from '../ui/chrome/menuSpec'
import { registerFactoryView } from '../ui/factory/slots'
import { SHAPES_SHOW } from '../ui/factory/shellWords'
import { FACTORY_VIEW_INFO } from '../ui/factory/views'
import { shortcutSections } from './cheatsheet/model'
import { registerViewCommands } from './defs/factory'
import { registerAllCommands } from './defs/index'
import { resetApp } from './defs/testkit'
import { commandHint, commandMeta, commandUnavailable } from './meta'
import { paletteRows } from './palette/model'
import { allCommands, getCommand } from './registry'

/*
 * A view is named in one place: the table of names, `FACTORY_VIEW_INFO` in src/ui/factory/views.ts, the word on
 * its tab (docs/design/ai-factory-toc.md, T3.1: "the palette and the cheat sheet print the name from the table
 * of names, no longer the id with a capital"; T13, row 2: to rename the fifth view is "one row of
 * FACTORY_VIEW_INFO"). Here the fifth view is called "Improve" in that table, the second choice of T13, and its id
 * stays `bottleneck`: the palette, the cheat sheet, the menu, the titles and reasons of the commands and what a
 * screen reader hears must all say "Improve", and none of them the id with a capital.
 */

vi.mock('../ui/factory/views', async (original) => {
  const real = await original<typeof import('../ui/factory/views')>()
  return { ...real, FACTORY_VIEW_INFO: { ...real.FACTORY_VIEW_INFO, bottleneck: { ...real.FACTORY_VIEW_INFO.bottleneck, name: 'Improve' } } }
})
vi.mock('../export', async () => (await import('./defs/standIns')).exportStandIn())
vi.mock('../persistence', async () => (await import('./defs/standIns')).persistenceStandIn())
vi.mock('../scene/interaction', async () => (await import('./defs/standIns')).interactionStandIn())

let takeBack = () => {}

beforeAll(() => {
  registerAllCommands()
  // On the strip, with two commands of its own: one on a chord of the grammar, one with none.
  takeBack = registerFactoryView('bottleneck', { part: 'load', needsRun: true, Card: () => null })
  registerViewCommands('bottleneck', [
    { id: 'bottleneck.go', title: 'Go to the bottleneck', keys: ['Shift+Y'], run: () => {} },
    { id: 'bottleneck.prove', title: 'Prove it', run: () => {} },
  ])
})
afterAll(() => takeBack())

beforeEach(() => {
  resetApp()
  useUI.setState({ appMode: 'factory', factoryView: 'build' })
})

const paletteRow = (id: string) => {
  const row = paletteRows(allCommands(), getCommand(id)!.title).find((one) => one.type === 'command' && one.command.id === id)
  if (!row || row.type !== 'command') throw new Error(`${id} is not in the palette`)
  return row
}

function facts(patch: Partial<StageFacts>): StageFacts {
  return {
    documentId: 'd',
    documentName: 'D',
    depth: 0,
    inside: null,
    viewMode: '2d',
    layer: null,
    selectedNodes: 0,
    selectedEdges: 0,
    selectionKey: '',
    shape: null,
    connector: null,
    showing: null,
    playing: false,
    appMode: 'factory',
    factoryView: 'build',
    running: false,
    keeping: null,
    ...patch,
  }
}

describe('the fifth view, renamed in the one table of names', () => {
  it('is renamed there and nowhere else: its id is what it was', () => {
    expect(FACTORY_VIEW_INFO.bottleneck.name).toBe('Improve')
    expect(FACTORY_VIEWS[4]).toBe('bottleneck')
    for (const view of ['build', 'story', 'simulate', 'observe'] as const) expect(FACTORY_VIEW_INFO[view].name.toLowerCase(), view).toBe(view)
  })

  it('the command that opens it, the stream and a command of its own say the name', () => {
    expect(getCommand('factory.view.bottleneck')).toMatchObject({ title: 'Go to Improve', keys: ['Alt+Shift+5'] })
    // The name of the table, then the word the view began with, "TOC": a word the palette is
    // searched by, printed nowhere, which stays whatever the tab is called.
    expect(commandMeta('factory.view.bottleneck')?.names).toEqual(['Improve', 'TOC'])
    for (const view of FACTORY_VIEWS.slice(0, 4)) expect(commandMeta(`factory.view.${view}`)?.names, view).toEqual([FACTORY_VIEW_INFO[view].name])
    expect(commandHint('factory.stream')).toBe('Opens Improve with all the work at its start')
    // A view's own command says where to go first while its view is not the open one.
    expect(commandUnavailable('bottleneck.prove')).toMatch(/^Go to Improve first( \(.+\))?$/)
    // The other four read as they did.
    expect(FACTORY_VIEWS.slice(0, 4).map((view) => getCommand(`factory.view.${view}`)?.title)).toEqual(['Go to Build', 'Go to Story', 'Go to Simulate', 'Go to Observe'])
  })

  it('the palette calls the group of its commands by the name, and finds the view by it', () => {
    expect(paletteRow('bottleneck.prove')).toMatchObject({ groupName: 'Improve', showGroup: true })
    expect(paletteRow('bottleneck.go').groupName).toBe('Improve')
    const first = paletteRows(allCommands(), 'improve').find((row) => row.type === 'command')
    expect(first?.type === 'command' && first.command.id).toBe('factory.view.bottleneck')
    // Every other command keeps its group, and every other view its name.
    expect(paletteRow('factory.waits').groupName).toBe('Factory')
  })

  it('the cheat sheet heads the view’s commands with the name while it is open', () => {
    const titles = shortcutSections(allCommands(), true, { appMode: 'factory', factoryView: 'bottleneck' }).map((section) => section.title)
    expect(titles.slice(0, 2)).toEqual(['Factory', 'Improve'])
    expect(titles).not.toContain('Bottleneck')
    const improve = shortcutSections(allCommands(), true, { appMode: 'factory', factoryView: 'bottleneck' }).find((section) => section.title === 'Improve')!
    expect(improve.rows.map((row) => [row.key, row.title, row.chords])).toEqual([['bottleneck.go', 'Go to the bottleneck', ['Shift+Y']]])
  })

  it('the Factory menu words its row and its submenu with the name', () => {
    const factory = menusFor('factory').find((menu) => menu.id === 'factory')!
    const rows = resolveMenu(factory.entries, { lookup: registryLookup, doc: createDocument(), viewMode: '2d' })
    // The views' rows stand one level down, in "Views".
    const views = rows.find((one): one is Extract<MenuRow, { type: 'submenu' }> => one.type === 'submenu' && one.title === VIEWS_MENU)
    const row = views?.rows.find((one) => one.type === 'command' && one.id === 'factory.view.bottleneck')
    expect(row).toMatchObject({ title: 'Improve view', chord: 'Alt+Shift+5' })
    const submenus = rows.filter((one): one is Extract<MenuRow, { type: 'submenu' }> => one.type === 'submenu').map((one) => one.title)
    // Of the five views only this one has brought commands here: its submenu closes the menu, under its name.
    // ("Build" stands before it for the start point's and the end point's rows at its foot.)
    expect(submenus).toEqual([VIEWS_MENU, PHASES_MENU, 'Scenario', 'This run', 'Breakpoints', STEPPING_MENU, SHAPES_SHOW, 'Build', 'Improve'])
  })

  it('a screen reader hears the name when the view opens', () => {
    expect(announcement(facts({}), facts({ factoryView: 'bottleneck' }))).toBe('Improve view')
    expect(announcement(facts({ appMode: 'basic' }), facts({ factoryView: 'bottleneck' }))).toBe('AI factory interface, Improve view')
  })

  it('nothing that names the view says its id with a capital', () => {
    const said = [
      getCommand('factory.view.bottleneck')!.title,
      commandHint('factory.stream'),
      commandUnavailable('bottleneck.prove'),
      paletteRow('bottleneck.prove').groupName,
      ...shortcutSections(allCommands(), true, { appMode: 'factory', factoryView: 'bottleneck' }).map((section) => section.title),
    ]
    for (const words of said) expect(words).not.toMatch(/Bottleneck/)
  })
})
