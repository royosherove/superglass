// @vitest-environment jsdom
import { act } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { filterSections, shortcutSections } from '../../commands/cheatsheet/model'
import { registerViewCommands } from '../../commands/defs/factory'
import { commandHint, commandMeta } from '../../commands/meta'
import { paletteRows } from '../../commands/palette/model'
import { allCommands, getCommand, isEnabled, runCommand } from '../../commands/registry'
import { applyUiActions, nameAddedViewsBy } from '../../remote/uiActions'
import { useDoc } from '../../store/docStore'
import { FACTORY_VIEWS, useUI } from '../../store/uiStore'
import { inHandSentence } from '../agent/context'
import { announcement } from '../chrome/announce'
import type { StageFacts } from '../chrome/announce'
import { registryLookup, resolveMenu } from '../chrome/menuModel'
import type { MenuContext, MenuRow } from '../chrome/menuModel'
import { menusFor, VIEWS_MENU } from '../chrome/menuSpec'
import { add, drawStrip, FIVE, onTheShell, row, selected, SomeCard, tabs, undo, words } from './addedViewsTesting'
import { registerFactoryView } from './slots'
import { registerViewRow, replaceViewRow } from './viewList'
import { MORE_VIEWS, viewName, viewsSentence, viewsWithTab } from './views'

/*
 * A view that is added while the app runs, as the shell shows it (a person can ask for a new kind of view and gets
 * it beside the five): a sixth tab after Bottleneck, the command that opens it, its row of the Factory menu, and
 * its name wherever the open view is named. The five are what they were at each step. How such a view comes, is
 * changed and goes is AddedLifecycle.test.tsx; when its tab is first drawn, addedTabsSheet.test.tsx.
 */

vi.mock('../../export', () => ({ quickExport: vi.fn(async () => {}), copyImageToClipboard: vi.fn(async () => {}) }))
vi.mock('../../persistence', () => ({
  startNewDocument: vi.fn(),
  openFromFile: vi.fn(async () => {}),
  saveToFile: vi.fn(),
  saveRunToFile: vi.fn(async () => true),
}))
vi.mock('../../scene/interaction', () => ({ cancelActiveGesture: vi.fn(() => false), onStageClick: vi.fn(() => () => {}) }))

onTheShell()

describe('the strip', () => {
  it('draws the five as it always did while nothing is added: the same words, the same order, the same chords', () => {
    drawStrip()
    expect(words()).toEqual(FIVE)
    expect(selected()).toEqual(['Build'])
    expect(tabs().map((tab) => tab.getAttribute('aria-keyshortcuts'))).toEqual(['Shift+1', 'Shift+2', 'Shift+3', 'Shift+4', 'Alt+Shift+5', null, null])
  })

  it('has a sixth tab the moment a view is added, after Bottleneck, with no chord; the five have not changed', () => {
    drawStrip()
    const before = tabs().map((tab) => tab.outerHTML)
    act(() => void add(row('x-look', 'Look')))
    expect(words()).toEqual([...FIVE, 'Look'])
    expect(tabs().slice(0, 7).map((tab) => tab.outerHTML)).toEqual(before)
    const sixth = tabs()[7]
    expect(sixth.getAttribute('aria-keyshortcuts')).toBeNull()
    expect(sixth.querySelector('svg')).not.toBeNull()
    expect(sixth.hasAttribute('disabled')).toBe(false)
  })

  it('says an added view’s name before what it is for under the pointer: a tab that has lost its word shows the name nowhere else', async () => {
    drawStrip()
    // What the view is for begins with the letters of its name: the name is said all the same.
    act(() => void add(row('x-cost', 'Cost', { about: 'Costs of each shape in a run.' })))
    act(() => void tabs()[7].dispatchEvent(new MouseEvent('pointerover', { bubbles: true })))
    // The kit shows a tooltip after the pointer has rested for a moment.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 600))
    })
    expect(document.querySelector('[role="tooltip"]')?.textContent).toBe('Cost: Costs of each shape in a run.')
  })

  it('opens the added view by its tab, and the five by theirs afterwards', () => {
    drawStrip()
    act(() => void add(row('x-look', 'Look')))
    act(() => tabs()[7].click())
    expect(useUI.getState().factoryView).toBe('x-look')
    expect(selected()).toEqual(['Look'])
    act(() => tabs()[2].click())
    expect(useUI.getState().factoryView).toBe('simulate')
    expect(selected()).toEqual(['Simulate'])
  })

  it('stands the added views in the order they came, renames one where it stands, and drops one that is taken back', () => {
    drawStrip()
    let takeTokens = () => {}
    act(() => {
      add(row('x-costs', 'Costs'))
      takeTokens = add(row('x-tokens', 'Tokens'))
      add(row('x-lead', 'Lead time'))
    })
    expect(words()).toEqual([...FIVE, 'Costs', 'Tokens', 'Lead time'])
    act(() => void undo.push(replaceViewRow(row('x-costs', 'Spend'))))
    expect(words()).toEqual([...FIVE, 'Spend', 'Tokens', 'Lead time'])
    act(() => takeTokens())
    expect(words()).toEqual([...FIVE, 'Spend', 'Lead time'])
  })

  it('has no tab for a view that waits for its card until the card is there', () => {
    drawStrip()
    act(() => void undo.push(registerViewRow(row('x-wait', 'Waiting', { needsCard: true }))))
    expect(words()).toEqual(FIVE)
    act(() => void undo.push(registerFactoryView('x-wait', { Card: SomeCard })))
    expect(words()).toEqual([...FIVE, 'Waiting'])
  })
})

describe('the command that opens an added view', () => {
  it('is there with the row, titled and grouped as the five’s are, with no chord, and gone with the row', () => {
    expect(getCommand('factory.view.x-look')).toBeUndefined()
    const take = add(row('x-look', 'Look', { about: 'A look of my own.' }))
    const command = getCommand('factory.view.x-look')
    expect(command).toMatchObject({ id: 'factory.view.x-look', title: 'Go to Look', group: 'Factory' })
    expect(command?.keys ?? []).toEqual([])
    expect(command?.hidden ?? false).toBe(false)
    expect(commandMeta('factory.view.x-look')?.names).toEqual(['Look'])
    expect(commandHint('factory.view.x-look')).toBe('A look of my own')
    // As the five's: "Go to Simulate", Factory.
    expect(getCommand('factory.view.simulate')).toMatchObject({ title: 'Go to Simulate', group: 'Factory', keys: ['Shift+3'] })
    take()
    expect(getCommand('factory.view.x-look')).toBeUndefined()
    expect(commandMeta('factory.view.x-look')).toBeUndefined()
  })

  it('opens the view from Build and from Basic, and is ticked while the view is open', () => {
    add(row('x-look', 'Look'))
    expect(getCommand('factory.view.x-look')?.checked?.()).toBe(false)
    expect(runCommand('factory.view.x-look')).toBe(true)
    expect(useUI.getState()).toMatchObject({ appMode: 'factory', factoryView: 'x-look' })
    expect(getCommand('factory.view.x-look')?.checked?.()).toBe(true)
    useUI.getState().setAppMode('basic')
    useUI.getState().setFactoryView('story')
    expect(runCommand('factory.view.x-look')).toBe(true)
    expect(useUI.getState()).toMatchObject({ appMode: 'factory', factoryView: 'x-look' })
  })

  it('is named anew when the row is replaced, and the palette finds the view by its name', () => {
    add(row('x-look', 'Look'))
    const found = (query: string) => paletteRows(allCommands(), query).flatMap((one) => (one.type === 'command' ? [one.command.id] : []))
    expect(found('Look')[0]).toBe('factory.view.x-look')
    undo.push(replaceViewRow(row('x-look', 'Glance')))
    expect(getCommand('factory.view.x-look')).toMatchObject({ title: 'Go to Glance' })
    expect(found('Glance')[0]).toBe('factory.view.x-look')
    expect(found('Go to Look')).not.toContain('factory.view.x-look')
  })

  it('is hidden and cannot run while the view is off the strip, and comes with the card', () => {
    undo.push(registerViewRow(row('x-wait', 'Waiting', { needsCard: true })))
    const waiting = getCommand('factory.view.x-wait')
    expect(waiting?.hidden).toBe(true)
    expect(waiting && isEnabled(waiting)).toBe(false)
    undo.push(registerFactoryView('x-wait', { Card: SomeCard }))
    const there = getCommand('factory.view.x-wait')
    expect(there?.hidden ?? false).toBe(false)
    expect(there && isEnabled(there)).toBe(true)
  })

  it('leaves the registry as it was once the view is gone: the same commands, in the same order', () => {
    const before = allCommands().map((command) => command.id)
    const take = add(row('x-look', 'Look'))
    expect(allCommands().map((command) => command.id)).toEqual([...before, 'factory.view.x-look'])
    take()
    expect(allCommands().map((command) => command.id)).toEqual(before)
  })

  it('refuses commands of an added view’s own in a sentence', () => {
    add(row('x-look', 'Look'))
    expect(() => registerViewCommands('x-look', [{ id: 'x-look.next', title: 'Next', run: () => {} }])).toThrow('An added view has no commands of its own yet.')
    expect(getCommand('x-look.next')).toBeUndefined()
  })
})

describe('the Factory menu', () => {
  const rows = (): MenuRow[] => {
    const ui = useUI.getState()
    const ctx: MenuContext = {
      lookup: registryLookup,
      doc: useDoc.getState().doc,
      viewMode: ui.viewMode,
      recent: [],
      factory: { appMode: ui.appMode, view: ui.factoryView, lens: ui.lens[ui.factoryView], dockOpen: ui.dock[ui.factoryView].open, presenting: ui.presenting },
    }
    return resolveMenu(menusFor('factory').find((spec) => spec.id === 'factory')!.entries, ctx)
  }
  const titles = (list: MenuRow[]) => list.map((one) => (one.type === 'separator' ? '-' : one.title))
  const ticked = (list: MenuRow[]) => list.flatMap((one) => (one.type === 'command' && one.checked ? [one.title] : []))
  /** The rows of the submenu "Views", at the head of the Factory menu. */
  const views = (): MenuRow[] => {
    const first = rows()[0]
    if (first.type !== 'submenu' || first.title !== VIEWS_MENU) throw new Error('The first row is not the submenu "Views"')
    return first.rows
  }
  /** The rows of the submenu "More views", which stands after the six's rows inside "Views". */
  const more = (): MenuRow[] => {
    const seventh = views()[7]
    if (seventh?.type !== 'submenu' || seventh.title !== MORE_VIEWS) throw new Error('The row of "Views" after the seven views is not the submenu "More views"')
    return seventh.rows
  }

  it('has the five’s rows and no row "More views" while nothing is added', () => {
    expect(titles(rows()).slice(0, 3)).toEqual([VIEWS_MENU, 'Phases', '-'])
    expect(titles(views())).toEqual(['Build view', 'Story view', 'Simulate view', 'Observe view', 'Bottleneck view', 'Movie view', 'Phases view'])
  })

  it('has ONE row more while a view is added, "More views" after the five: a submenu with a row for each added view', () => {
    const before = titles(views())
    const menu = titles(rows())
    add(row('x-costs', 'Costs'))
    add(row('x-tokens', 'Tokens'))
    expect(titles(views())).toEqual([...before, MORE_VIEWS])
    expect(titles(rows())).toEqual(menu)
    expect(titles(more())).toEqual(['Costs', 'Tokens'])
  })

  it('ticks the open added view in the submenu, and none of the five then', () => {
    add(row('x-costs', 'Costs'))
    add(row('x-tokens', 'Tokens'))
    expect(ticked(more())).toEqual([])
    useUI.getState().setFactoryView('x-tokens')
    expect(ticked(more())).toEqual(['Tokens'])
    expect(ticked(views())).toEqual([])
  })

  it('has no row for an added view that is off the strip: one that waits for its card', () => {
    add(row('x-look', 'Look'))
    undo.push(registerViewRow(row('x-wait', 'Waiting', { needsCard: true })))
    expect(titles(more())).toEqual(['Look'])
  })

  it('drops the row of a view that is taken back, and is what it was once the last is gone', () => {
    const before = titles(views())
    const takeCosts = add(row('x-costs', 'Costs'))
    add(row('x-tokens', 'Tokens'))
    takeCosts()
    expect(titles(more())).toEqual(['Tokens'])
    for (const take of undo.splice(0).reverse()) take()
    expect(titles(views())).toEqual(before)
  })
})

describe('what names the open view', () => {
  const facts = (patch: Partial<StageFacts>): StageFacts => ({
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
  })

  it('a screen reader hears an added view by its row’s name when it opens, as it hears the five', () => {
    add(row('x-look', 'Look'))
    expect(announcement(facts({}), facts({ factoryView: 'x-look' }))).toBe('Look view')
    expect(announcement(facts({}), facts({ factoryView: 'simulate' }))).toBe('Simulate view')
  })

  it('the cheat sheet heads no section with an added view’s id: the view has no commands of its own', () => {
    add(row('x-look', 'Look'))
    const titles = shortcutSections(allCommands(), true, { appMode: 'factory', factoryView: 'x-look', digitsBehindShift: false }).map((section) => section.title)
    expect(titles).toContain('Factory')
    expect(titles).not.toContain('x-look')
  })

  it('the welcome card says the five to the letter while nothing is added', () => {
    expect(viewsSentence(FACTORY_VIEWS)).toBe('Seven views of this diagram: Build, Story, Simulate, Observe, Bottleneck, Movie, Phases. Shift+1 to Shift+4 and Alt+Shift+5 move between the first five; Movie and Phases are in the strip of tabs and in Factory, Views.')
  })

  it('the welcome card says the added views in a sentence of their own after the five’s: one by "one", more by their number', () => {
    add(row('x-look', 'Look'))
    expect(viewsSentence(viewsWithTab())).toBe(
      'Seven views of this diagram: Build, Story, Simulate, Observe, Bottleneck, Movie, Phases. Shift+1 to Shift+4 and Alt+Shift+5 move between the first five; Movie and Phases are in the strip of tabs and in Factory, Views. And one of your own: Look.',
    )
    add(row('x-tokens', 'Tokens'))
    expect(viewsSentence(viewsWithTab())).toBe(
      'Seven views of this diagram: Build, Story, Simulate, Observe, Bottleneck, Movie, Phases. Shift+1 to Shift+4 and Alt+Shift+5 move between the first five; Movie and Phases are in the strip of tabs and in Factory, Views. And 2 of your own: Look, Tokens.',
    )
  })

  it('says an added view by its tab’s word in the toast of what the agent opened, once the app’s start has said who names it', async () => {
    add(row('x-costs', 'Costs'))
    const opened = async (): Promise<string[]> => {
      useUI.setState({ appMode: 'basic', factoryView: 'x-costs', toasts: [] })
      await applyUiActions([{ type: 'factory', mode: 'factory' }])
      return useUI.getState().toasts.map((toast) => toast.message)
    }
    expect(await opened()).toEqual([expect.stringMatching(/^The agent opened .+ in x-costs\.$/)])
    nameAddedViewsBy(viewName)
    expect(await opened()).toEqual([expect.stringMatching(/^The agent opened .+ in Costs\.$/)])
  })

  it('tells the agent what an added view’s row says is in hand, and nothing where it says nothing or throws', () => {
    add(row('x-look', 'Look', { inHand: () => 'Reviewer costs the most: 41 dollars a day.' }))
    add(row('x-quiet', 'Quiet'))
    add(
      row('x-broken', 'Broken', {
        inHand: () => {
          throw new Error('no')
        },
      }),
    )
    useUI.getState().setFactoryView('x-look')
    expect(inHandSentence('a picked row', 'a bottleneck')).toBe('Reviewer costs the most: 41 dollars a day.')
    useUI.getState().setFactoryView('x-quiet')
    expect(inHandSentence('a picked row', 'a bottleneck')).toBeNull()
    useUI.getState().setFactoryView('x-broken')
    expect(inHandSentence('a picked row', 'a bottleneck')).toBeNull()
  })
})

describe.each(['factory', 'basic'] as const)('the cheat sheet’s section "More views", opened in %s', (appMode) => {
  const sheet = () => shortcutSections(allCommands(), true, { appMode, factoryView: 'build', digitsBehindShift: false })
  const moreViews = () => sheet().filter((section) => section.title === MORE_VIEWS)
  const addThree = (): void => {
    add(row('x-look', 'Look'))
    add(row('x-tokens', 'Tokens'))
    // Off the strip: it waits for a card that never comes.
    add(row('x-wait', 'Waiting', { needsCard: true }), {})
  }

  it('has a row for each added view that is on the strip, with no key', () => {
    addThree()
    expect(moreViews().map((section) => section.rows.map((one) => [one.title, one.chords]))).toEqual([
      [
        ['Go to Look', []],
        ['Go to Tokens', []],
      ],
    ])
  })

  it('stands directly after the Factory group and is no part of the band, nor is anything after it', () => {
    addThree()
    const now = sheet()
    const at = now.findIndex((section) => section.title === MORE_VIEWS)
    expect(now[at - 1]?.title).toBe('Factory')
    expect(now[at].band).toBeUndefined()
    expect(now.slice(at).some((section) => section.band)).toBe(false)
  })

  it('leaves the rest of the sheet what it was', () => {
    const before = sheet()
    addThree()
    expect(sheet().filter((section) => section.title !== MORE_VIEWS)).toEqual(before)
  })

  it('is found by the filter by a view’s name', () => {
    addThree()
    expect(filterSections(sheet(), 'Look').flatMap((section) => section.rows.map((one) => one.title))).toContain('Go to Look')
  })
})
