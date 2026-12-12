// @vitest-environment jsdom
import { Gauge } from 'lucide-react'
import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { FACTORY_VIEW_NAMES } from '../../api/view'
import { FACTORY_VIEWS, isAddedView, isBuiltInView, useUI, withView } from '../../store/uiStore'
import type { AnyView } from '../../store/uiStore'
import { factoryViewParts, registerFactoryView } from './slots'
import { addedViewOfCommand, allViews, holdViewRows, onViewRowsChanged, registerViewRow, replaceViewRow, rowRefusal, viewCommandId, viewRow, viewRowsHeld, viewTip } from './viewList'
import type { ViewRow } from './viewList'
import { FACTORY_VIEW_INFO, viewHasTab, viewMotion, viewName, viewsWithTab } from './views'

/*
 * The list of views (./viewList.ts) and the id of a view in the store (src/store/uiStore.ts): the five built-in
 * views are the first five rows of one registry, a view that is added while the app runs is one more row, and
 * the store takes, keeps and gives back an added view's id with its lens and its dock.
 */

const row = (view: string, more: Partial<ViewRow> = {}): ViewRow => ({
  view: view as AnyView,
  name: 'Costs',
  about: 'What each shape costs in a run',
  icon: Gauge,
  command: `factory.view.${view}`,
  motion: 'beats',
  lens: 'none',
  ...more,
})

let undo: Array<() => void> = []

afterEach(() => {
  for (const take of undo.splice(0).reverse()) take()
  useUI.setState(useUI.getInitialState())
  localStorage.clear()
})

describe('the id of a view', () => {
  it('is one of the five, or x- and then lower-case letters, digits and hyphens, 32 characters at most', () => {
    for (const view of FACTORY_VIEWS) {
      expect(isBuiltInView(view), view).toBe(true)
      expect(isAddedView(view), view).toBe(false)
    }
    for (const id of ['x-costs', 'x-a', 'x-9', 'x-lead-time-2', `x-${'a'.repeat(30)}`]) {
      expect(isAddedView(id), id).toBe(true)
      expect(isBuiltInView(id), id).toBe(false)
    }
    for (const id of ['costs', 'x-', 'x--a', 'x-Costs', 'x-a b', 'X-costs', `x-${'a'.repeat(31)}`, '', 'x-a.b', 'build ', null, undefined, 7]) {
      expect(isAddedView(id), String(id)).toBe(false)
      expect(isBuiltInView(id), String(id)).toBe(false)
    }
  })
})

describe('the store', () => {
  it('leaves the view as it is for a text that is neither one of the five nor an added view’s id, and keeps nothing of it', () => {
    useUI.getState().setFactoryView('story')
    const before = useUI.getState()
    const heard: string[] = []
    const stop = useUI.subscribe((state) => heard.push(state.factoryView))
    for (const text of ['look', 'x-', 'x-Look', 'Build', '']) useUI.getState().setFactoryView(text as AnyView)
    stop()
    expect(heard).toEqual([])
    expect(useUI.getState()).toBe(before)
    expect(localStorage.getItem('superglass.factoryView')).toBe('story')
  })

  it('takes an added view by the setter, with a lens and a dock for it in the same set, and keeps the id', () => {
    const seen: Array<{ view: string; lens: unknown; dock: unknown }> = []
    const stop = useUI.subscribe((state) => seen.push({ view: state.factoryView, lens: state.lens[state.factoryView], dock: state.dock[state.factoryView] }))
    useUI.getState().setFactoryView('x-costs')
    stop()
    // One set: no state in which the view is open and its lens or its dock is not there.
    expect(seen).toEqual([{ view: 'x-costs', lens: 'none', dock: { open: false, height: 240 } }])
    const ui = useUI.getState()
    expect(ui.factoryView).toBe('x-costs')
    expect(ui.dock[ui.factoryView].open).toBe(false)
    expect(ui.lens[ui.factoryView]).toBe('none')
    expect(localStorage.getItem('superglass.factoryView')).toBe('x-costs')
    // The five's are what they were.
    expect(ui.lens).toMatchObject(useUI.getInitialState().lens)
    expect(ui.dock).toMatchObject(useUI.getInitialState().dock)
  })

  it('keeps what an added view has when it is opened again: its lens and its dock are the person’s', () => {
    useUI.getState().setFactoryView('x-costs')
    useUI.getState().setLens('cost')
    useUI.getState().setDock({ open: true, height: 300 })
    useUI.getState().setFactoryView('build')
    useUI.getState().setFactoryView('x-costs')
    const ui = useUI.getState()
    expect(ui.lens[ui.factoryView]).toBe('cost')
    expect(ui.dock[ui.factoryView]).toEqual({ open: true, height: 300 })
    // What the browser keeps of the docks stays the five's.
    expect(Object.keys(JSON.parse(localStorage.getItem('superglass.dock.2') ?? '{}') as object).filter((key) => !isBuiltInView(key))).toEqual([])
  })

  it('answers the three keys for a place that sets the view round the setter (withView), and keeps nothing', () => {
    useUI.setState(withView('x-tokens'))
    const ui = useUI.getState()
    expect(ui.factoryView).toBe('x-tokens')
    expect(ui.dock[ui.factoryView].open).toBe(false)
    expect(ui.dock[ui.factoryView].height).toBe(240)
    expect(ui.lens[ui.factoryView]).toBe('none')
    expect(localStorage.getItem('superglass.factoryView')).toBeNull()
    // For one of the five it changes the view alone: the same lens and docks, the very objects.
    const five = withView('simulate')
    expect(five).toEqual({ factoryView: 'simulate', lens: ui.lens, dock: ui.dock })
    expect(five.lens).toBe(ui.lens)
    expect(five.dock).toBe(ui.dock)
  })

  it('starts on an added view this browser kept, with its lens and its dock, and on Build for a kept text that is no view', async () => {
    localStorage.setItem('superglass.factoryView', 'x-kept')
    vi.resetModules()
    const kept = (await import('../../store/uiStore')).useUI.getState()
    expect(kept.factoryView).toBe('x-kept')
    expect(kept.dock[kept.factoryView].open).toBe(false)
    expect(kept.lens[kept.factoryView]).toBe('none')
    expect(kept.lens).toMatchObject({ build: 'none', story: 'none', simulate: 'waiting', observe: 'time', bottleneck: 'waiting' })

    localStorage.setItem('superglass.factoryView', 'nonsense')
    vi.resetModules()
    expect((await import('../../store/uiStore')).useUI.getState().factoryView).toBe('build')

    localStorage.setItem('superglass.factoryView', 'observe')
    vi.resetModules()
    const five = (await import('../../store/uiStore')).useUI.getState()
    expect(five.factoryView).toBe('observe')
    expect(Object.keys(five.lens)).toEqual([...FACTORY_VIEWS])
    expect(Object.keys(five.dock)).toEqual([...FACTORY_VIEWS])
  })

  it('takes the parts of an added view in the places’ registry', () => {
    const Card = () => null
    undo.push(registerFactoryView('x-costs', { Card }))
    expect(factoryViewParts('x-costs').Card).toBe(Card)
  })
})

describe('the five', () => {
  it('are the first five rows, from the shell’s table, each with the motion and the lens it always had', () => {
    expect(allViews().map((one) => one.view)).toEqual([...FACTORY_VIEWS])
    const lens = useUI.getInitialState().lens
    for (const view of FACTORY_VIEWS) {
      const info = FACTORY_VIEW_INFO[view]
      expect(viewRow(view), view).toMatchObject({ view, name: info.name, about: info.about, icon: info.icon, command: `factory.view.${view}`, lens: lens[view] })
      expect(viewName(view)).toBe(info.name)
      expect(viewHasTab(view)).toBe(true)
    }
    expect(FACTORY_VIEWS.map(viewMotion)).toEqual(['beats', 'beats', 'time', 'time', 'time', 'beats', 'beats'])
    expect(viewsWithTab()).toEqual([...FACTORY_VIEWS])
  })

  it('have the same name on the tab as in what the server and the remote say', () => {
    for (const view of FACTORY_VIEWS) expect(FACTORY_VIEW_INFO[view].name, view).toBe(FACTORY_VIEW_NAMES[view])
  })

  it('pass the check of a row, each held against the others', () => {
    for (const one of allViews()) {
      expect(
        rowRefusal(
          one,
          allViews().filter((other) => other !== one),
        ),
        one.view,
      ).toBeNull()
    }
  })

  it('cannot be registered again or replaced', () => {
    expect(() => registerViewRow({ ...viewRow('story')! })).toThrow('The view story is on the list already.')
    expect(() => replaceViewRow({ ...viewRow('story')!, name: 'Tale' })).toThrow('Story is one of the five: its row stays as it is.')
    expect(viewName('story')).toBe('Story')
  })
})

describe('the walk of the extensions (scripts/walk-extend.mjs)', () => {
  it('expects the tabs of the built-in views on the strip by the names and in the order that the app gives them', () => {
    // The walk is a plain script that runs as soon as it is loaded, so its list is read from its text.
    const [, list = '[]'] = /^const BUILT_IN_TABS = (\[.*\])$/m.exec(readFileSync('scripts/walk-extend.mjs', 'utf8')) ?? []
    expect(JSON.parse(list.replace(/'/g, '"')), 'BUILT_IN_TABS of scripts/walk-extend.mjs').toEqual(viewsWithTab().map(viewName))
  })
})

describe('a row that is added', () => {
  it('stands after the five, in the order the rows came, and goes when it is taken back', () => {
    const heard = vi.fn()
    undo.push(onViewRowsChanged(heard))
    const before = allViews()
    expect(allViews()).toBe(before)
    const takeCosts = registerViewRow(row('x-costs'))
    const takeTokens = registerViewRow(row('x-tokens', { name: 'Tokens', motion: 'time' }))
    undo.push(takeCosts, takeTokens)
    expect(heard).toHaveBeenCalledTimes(2)
    expect(allViews()).not.toBe(before)
    expect(allViews().map((one) => one.view)).toEqual([...FACTORY_VIEWS, 'x-costs', 'x-tokens'])
    expect(viewRow('x-costs')).toMatchObject({ name: 'Costs', command: 'factory.view.x-costs' })
    expect(viewName('x-tokens')).toBe('Tokens')
    expect(viewMotion('x-tokens')).toBe('time')
    expect(viewMotion('x-costs')).toBe('beats')
    expect(viewHasTab('x-costs')).toBe(true)
    expect(viewsWithTab()).toEqual([...FACTORY_VIEWS, 'x-costs', 'x-tokens'])

    takeCosts()
    expect(allViews().map((one) => one.view)).toEqual([...FACTORY_VIEWS, 'x-tokens'])
    expect(viewRow('x-costs')).toBeUndefined()
    // Taken back twice: nothing more happens.
    takeCosts()
    expect(heard).toHaveBeenCalledTimes(3)
    takeTokens()
    expect(allViews()).toEqual(before)
  })

  it('has no tab, no name but its id and the motion "beats" while it has no row: asking never throws', () => {
    for (const id of ['x-nobody', 'nonsense', '', 'constructor', 'toString']) {
      expect(viewRow(id), id).toBeUndefined()
      expect(viewHasTab(id as AnyView), id).toBe(false)
      expect(viewName(id as AnyView), id).toBe(id)
      expect(viewMotion(id as AnyView), id).toBe('beats')
    }
    expect(viewRow(undefined)).toBeUndefined()
    expect(viewRow(null)).toBeUndefined()
    expect(viewRow(7)).toBeUndefined()
  })

  it('waits for its card when its row says so', () => {
    undo.push(registerViewRow(row('x-costs', { needsCard: true })))
    expect(viewHasTab('x-costs')).toBe(false)
    expect(viewsWithTab()).toEqual([...FACTORY_VIEWS])
    const takeCard = registerFactoryView('x-costs', { Card: () => null })
    expect(viewsWithTab()).toEqual([...FACTORY_VIEWS, 'x-costs'])
    takeCard()
    expect(viewHasTab('x-costs')).toBe(false)
  })

  it('is refused in plain words, and a row that is refused changes nothing', () => {
    undo.push(registerViewRow(row('x-costs')))
    const before = allViews()
    const refused: Array<[ViewRow, string]> = [
      [row('costs'), 'A view’s id is one of the five or begins with x-: "costs" is neither.'.replace('’', "'")],
      [row('x-Costs'), `A view's id is x- and then lower-case letters, digits and hyphens, 32 characters at most in all: "x-Costs" is not.`],
      [row(`x-${'a'.repeat(31)}`), `A view's id is x- and then lower-case letters, digits and hyphens, 32 characters at most in all: "x-${'a'.repeat(31)}" is not.`],
      [row('x-long', { name: 'A name of thirty characters ..' }), "A view's name has 24 characters at most."],
      [row('x-sim', { name: 'simulate' }), 'The name "simulate" is another view\'s.'],
      [row('x-sim', { name: 'Simulate' }), 'The name "Simulate" is another view\'s.'],
      [row('x-other', { name: ' COSTS' }), "A view's name is one line, with no space before or after it."],
      [row('x-other', { name: 'COSTS' }), 'The name "COSTS" is another view\'s.'],
      [row('x-costs', { name: 'Costs again' }), 'The view x-costs is on the list already.'],
      [row('x-costs'), 'The view x-costs is on the list already.'],
      [row('x-empty', { name: '' }), 'A view has a name.'],
      [row('x-about', { name: 'About', about: 'x'.repeat(121) }), 'What a view is for is said in one line of 120 characters at most.'],
      [row('x-about', { name: 'About', about: 'two\nlines' }), 'What a view is for is said in one line of 120 characters at most.'],
      [row('x-icon', { name: 'Icon', icon: undefined as never }), 'A view has an icon.'],
      [row('x-command', { name: 'Command', command: 'factory.view.costs' }), 'The command that opens the view x-command is factory.view.x-command.'],
      [row('x-motion', { name: 'Motion', motion: 'fast' as never }), 'A view\'s playhead moves by "beats" or by "time".'],
      [row('x-lens', { name: 'Lens', lens: 'heat' as never }), 'A view starts with one of the lenses: "heat" is none of them.'],
    ]
    for (const [one, sentence] of refused) {
      expect(rowRefusal(one), sentence).toBe(sentence)
      expect(() => registerViewRow(one), sentence).toThrow(sentence)
    }
    expect(allViews()).toBe(before)
    // A name of exactly 24 characters, and an about of exactly 120, may join.
    expect(rowRefusal(row('x-fits', { name: 'x'.repeat(24), about: 'y'.repeat(120) }))).toBeNull()
  })
})

describe('a row that is replaced', () => {
  it('stands where the row of its id stood, and what the first row answered takes nothing back any more', () => {
    const takeCosts = registerViewRow(row('x-costs'))
    undo.push(takeCosts)
    undo.push(registerViewRow(row('x-tokens', { name: 'Tokens' })))
    const takeNext = replaceViewRow(row('x-costs', { name: 'Spend', motion: 'time' }))
    undo.push(takeNext)
    expect(allViews().map((one) => one.name)).toEqual(['Build', 'Story', 'Simulate', 'Observe', 'Bottleneck', 'Movie', 'Phases', 'Spend', 'Tokens'])
    expect(viewMotion('x-costs')).toBe('time')
    // The first row is no longer the row: taking it back does nothing.
    takeCosts()
    expect(viewName('x-costs')).toBe('Spend')
    takeNext()
    expect(viewRow('x-costs')).toBeUndefined()
  })

  it('is refused as a new row is, but for being on the list already; and for an id with no row', () => {
    undo.push(registerViewRow(row('x-costs')), registerViewRow(row('x-tokens', { name: 'Tokens' })))
    // Its own name again is no other view's.
    undo.push(replaceViewRow(row('x-costs', { about: 'What each shape costs, the dearest first' })))
    expect(viewRow('x-costs')?.about).toBe('What each shape costs, the dearest first')
    expect(() => replaceViewRow(row('x-costs', { name: 'tokens' }))).toThrow('The name "tokens" is another view\'s.')
    expect(() => replaceViewRow(row('x-costs', { name: 'x'.repeat(25) }))).toThrow("A view's name has 24 characters at most.")
    expect(() => replaceViewRow(row('x-nobody', { name: 'Nobody' }))).toThrow('The view x-nobody is not on the list: only a view that is there can be replaced.')
    expect(() => replaceViewRow(row('costs'))).toThrow('"costs" is neither.')
    expect(viewName('x-costs')).toBe('Costs')
  })
})

describe('the lens of an added view', () => {
  it('is laid in the store the first time a row of the id comes, kept as the person chose it, and laid again only when a later row names another', () => {
    const take = registerViewRow(row('x-lensed', { name: 'Lensed', lens: 'cost' }))
    expect((useUI.getState().lens as Record<string, string>)['x-lensed']).toBe('cost')
    // The five's are untouched.
    expect(useUI.getState().lens).toMatchObject(useUI.getInitialState().lens)
    // The person chooses another; the row goes and comes back naming the same lens: the person's stays.
    useUI.getState().setFactoryView('x-lensed')
    expect(useUI.getState().lens['x-lensed']).toBe('cost')
    useUI.getState().setLens('time')
    take()
    undo.push(registerViewRow(row('x-lensed', { name: 'Lensed', lens: 'cost' })))
    expect(useUI.getState().lens['x-lensed']).toBe('time')
    undo.push(replaceViewRow(row('x-lensed', { name: 'Lensed two', lens: 'cost' })))
    expect(useUI.getState().lens['x-lensed']).toBe('time')
    // A later row that names another lens than the row before it: laid again.
    undo.push(replaceViewRow(row('x-lensed', { name: 'Lensed three', lens: 'waiting' })))
    expect(useUI.getState().lens['x-lensed']).toBe('waiting')
  })

  it('is the row’s for a view the store admitted before its row came', () => {
    useUI.getState().setFactoryView('x-late')
    expect(useUI.getState().lens['x-late']).toBe('none')
    undo.push(registerViewRow(row('x-late', { name: 'Late', lens: 'load' })))
    expect(useUI.getState().lens['x-late']).toBe('load')
  })
})

describe('a hold on added views', () => {
  it('lasts until every promise has settled, either way, and tells the listeners when one does', async () => {
    const heard = vi.fn()
    undo.push(onViewRowsChanged(heard))
    expect(viewRowsHeld()).toBe(false)
    let settle: () => void = () => {}
    let fail: (why: Error) => void = () => {}
    holdViewRows(new Promise<void>((resolve) => (settle = resolve)))
    holdViewRows(new Promise<void>((_, reject) => (fail = reject)))
    expect(viewRowsHeld()).toBe(true)
    settle()
    await Promise.resolve()
    await Promise.resolve()
    expect(viewRowsHeld()).toBe(true)
    expect(heard).toHaveBeenCalledTimes(1)
    fail(new Error('the shelf could not be read'))
    await Promise.resolve()
    await Promise.resolve()
    await Promise.resolve()
    expect(viewRowsHeld()).toBe(false)
    expect(heard).toHaveBeenCalledTimes(2)
  })
})

describe('the handle for scripts', () => {
  interface Handle {
    register: (row: object, parts?: object) => () => void
    replace: (row: object, parts?: object) => () => void
    list: () => readonly ViewRow[]
  }

  /** A page as the app starts it: its own handle is there, then the list of views is evaluated anew and lays its handle on it. */
  async function withHandle(body: (page: { views: Handle; told: () => string[][]; other: () => number | undefined }) => Promise<void>): Promise<void> {
    vi.resetModules()
    const app: { factory?: { views?: Handle; other?: number } } = { factory: { other: 1 } }
    ;(globalThis as { __app?: unknown }).__app = app
    const told = vi.fn(() => Object.keys(app.factory?.views ?? {}))
    window.addEventListener('arch3d:views', told)
    try {
      await import('./views')
      await Promise.resolve()
      await body({ views: app.factory!.views!, told: () => told.mock.results.map((result) => result.value as string[]), other: () => app.factory?.other })
    } finally {
      window.removeEventListener('arch3d:views', told)
      delete (globalThis as { __app?: unknown }).__app
    }
  }

  it('is laid on the app’s handle once that is there, says so with an event, and fills a row’s start', async () => {
    await withHandle(async ({ views, told, other }) => {
      const fresh = await import('./views')
      const list = await import('./viewList')
      expect(told()).toEqual([['register', 'replace', 'list', 'hold']])
      expect(other()).toBe(1)
      const Card = () => null
      const take = views.register({ view: 'x-look', name: 'Look', about: 'A look of my own' }, { Card })
      expect(list.viewRow('x-look')).toMatchObject({ command: 'factory.view.x-look', motion: 'beats', lens: 'none' })
      expect(typeof list.viewRow('x-look')?.icon).not.toBe('undefined')
      expect(fresh.viewsWithTab()).toEqual([...FACTORY_VIEWS, 'x-look'])
      expect(views.list().map((one) => one.view)).toEqual([...FACTORY_VIEWS, 'x-look'])
      // A row that is refused leaves no parts behind.
      expect(() => views.register({ view: 'x-two', name: 'look', about: 'The same name' }, { Card })).toThrow('The name "look" is another view\'s.')
      expect(Object.keys((await import('./slots')).factoryViewParts('x-two'))).toEqual([])
      const Other = () => null
      views.replace({ view: 'x-look', name: 'Look again', about: 'Another look', motion: 'time' }, { Card: Other })
      expect(fresh.viewName('x-look')).toBe('Look again')
      expect((await import('./slots')).factoryViewParts('x-look').Card).toBe(Other)
      take()
      expect(fresh.viewName('x-look')).toBe('Look again')
    })
  })

  it('touches no parts for a replacement that is refused: of one of the five, of an id with no row, of a view under another’s name', async () => {
    await withHandle(async ({ views }) => {
      const slots = await import('./slots')
      const Mine = () => null
      const Other = () => null
      slots.registerFactoryView('build', { Card: Mine })
      views.register({ view: 'x-look', name: 'Look', about: 'A look of my own' }, { Card: Mine })
      expect(() => views.replace({ view: 'build', name: 'Build two', about: 'Another Build' }, { Card: Other })).toThrow('Build is one of the five: its row stays as it is.')
      expect(slots.factoryViewParts('build').Card).toBe(Mine)
      expect(() => views.replace({ view: 'x-none', name: 'None', about: 'No such view' }, { Card: Other })).toThrow('The view x-none is not on the list: only a view that is there can be replaced.')
      expect(Object.keys(slots.factoryViewParts('x-none'))).toEqual([])
      expect(() => views.replace({ view: 'x-look', name: 'story', about: 'Under another view’s name' }, { Card: Other })).toThrow('The name "story" is another view\'s.')
      expect(slots.factoryViewParts('x-look').Card).toBe(Mine)
    })
  })
})

describe('what an added view’s tab says under the pointer', () => {
  it('is the view’s name, a colon and what it is for', () => {
    expect(viewTip({ name: 'Costs', about: 'What each shape costs in a run.' })).toBe('Costs: What each shape costs in a run.')
  })

  it.each([
    ['Cost', 'Costs of each shape in a run.'],
    ['A', 'A look at every agent.'],
    ['Wait', 'Waiting work, shape by shape.'],
    ['Costs', 'costs of every shape, the dearest first'],
  ])('names the view "%s" where what it is for begins with the letters of its name: "%s"', (name, about) => {
    expect(viewTip({ name, about })).toBe(`${name}: ${about}`)
  })

  it('says the name once where the line begins with the name and a colon, whatever the case', () => {
    expect(viewTip({ name: 'Costs', about: 'Costs: what each shape costs in a run' })).toBe('Costs: what each shape costs in a run')
    expect(viewTip({ name: 'Costs', about: 'costs: what each shape costs in a run' })).toBe('costs: what each shape costs in a run')
  })

  it.each(FACTORY_VIEWS)('is the line of the table for %s, one of the five: it begins with the name and a colon', (view) => {
    expect(viewTip(viewRow(view)!)).toBe(FACTORY_VIEW_INFO[view].about)
  })
})

describe('the id of the command that opens a view', () => {
  it.each(FACTORY_VIEWS)('is factory.view.%s for one of the five, as the table of the five has it', (view) => {
    expect(viewCommandId(view)).toBe(`factory.view.${view}`)
    expect(FACTORY_VIEW_INFO[view].command).toBe(viewCommandId(view))
  })

  it('is factory.view.<id> for an added view, and names that view back', () => {
    expect(viewCommandId('x-costs')).toBe('factory.view.x-costs')
    expect(addedViewOfCommand('factory.view.x-costs')).toBe('x-costs')
  })

  it.each(['factory.view.build', 'factory.view.', 'factory.view.costs', 'factory.lens.x-costs', 'x-costs'])('names no added view for the command %s', (id) => {
    expect(addedViewOfCommand(id)).toBeUndefined()
  })
})
