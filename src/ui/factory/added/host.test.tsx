// @vitest-environment jsdom
import { Coins, Puzzle } from 'lucide-react'
import { act } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { registerBuiltInKinds } from '../../../extend/builtInKinds'
import { forgetExtensions } from '../../../extend/client'
import { forgetTaking, registerTaker, takenIds } from '../../../extend/taking'
import { holdKind } from '../../../extend/testkit'
import { BUILT_IN_VIEWS, viewKind } from '../../../extend/view/kind'
import { exampleFiles, ranWithInside } from '../../../extend/view/testing'
import { VIEW_ICONS } from '../../../extend/view/vocabulary'
import { useRun } from '../../../factory'
import { readFactory, readRun } from '../../../factory/engine'
import { formatMeasure, formatShare } from '../../../factory/words'
import { useDoc } from '../../../store/docStore'
import { FACTORY_VIEWS, useUI } from '../../../store/uiStore'
import { dockStart } from '../dockSize'
import { startViewLifecycle } from '../lifecycle'
import { shapeRows } from '../simulate/dock/shapeRows'
import { factoryViewParts } from '../slots'
import { allViews, rowRefusal, viewRow } from '../viewList'
import { FACTORY_VIEW_INFO } from '../views'
import { entryIds } from './entries'
import { ICONS } from './icons'
import { take } from './index'
import { PART_FAILED } from './parts'
import { inHandOf } from './read'
import { rememberedChoices, useAdded } from './store'
import { COSTS, costs, draw, extensionOf, host, onTheHostsStage, settle, stage, takeIn, words } from './testing'

/*
 * The host of views that are added from a description, on the real registries and the real stores: a view is
 * taken in, drawn, changed in place and given back; the example "Costs" stands beside the five. Runs are the
 * product's engine's own, on the example "Ticket to merged pull request"; no figure of a run is written down.
 * "Look first" is held in look.test.tsx, what a person chose in a view in store.test.tsx.
 */

onTheHostsStage()

/** A key goes to whatever has the keyboard; the event says whether it was taken. */
function pressed(key: string, held: KeyboardEventInit = {}): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { ...held, key, bubbles: true, cancelable: true })
  act(() => void document.activeElement?.dispatchEvent(event))
  return event
}

/** The made run with shapes inside a shape on the stage and, in the dock of "Costs", a table of its shapes by name. */
function insideInTheDock(): void {
  act(() => {
    useDoc.getState().setDocument(ranWithInside().doc)
    useRun.getState().setMotion('time')
    useRun.getState().wantPart('load')
    useRun.getState().rerun()
  })
  settle()
  takeIn(costs((was) => ({ ...was, dock: { blocks: [{ block: 'table', of: 'shapes', columns: ['name', 'by', 'arrived'], sort: 'name' }] } })))
  draw('Dock')
}

describe('a described view joins the list of views as the five do', () => {
  it('with a row after the five and its parts in the places every view has', () => {
    const before = allViews().map((row) => row.view)
    takeIn(costs())
    expect(allViews().map((row) => row.view)).toEqual([...before, COSTS])
    const row = viewRow(COSTS)
    expect(row).toMatchObject({ view: COSTS, name: 'Costs', about: 'What each shape costs in a run.', command: 'factory.view.x-costs', motion: 'time', lens: 'cost' })
    expect(row?.icon).toBe(Coins)
    // The row passes the registry's own check against the others, as each of the five does.
    expect(rowRefusal(row!, allViews().filter((other) => other.view !== COSTS))).toBeNull()
    const parts = factoryViewParts(COSTS)
    expect(Object.keys(parts).sort()).toEqual(['Card', 'Dock', 'dock', 'enter', 'hint', 'leave', 'needsRun', 'part'])
    expect(parts.dock).toEqual({ open: true, height: 240 })
    expect(parts.hint).toBe('Click a row to find its shape on the stage.')
    expect(parts.part).toBe('load')
    expect(parts.needsRun).toBe(true)
    // No suggestions for the chat, no buttons of the playback bar, no side tab for a view that describes none.
    expect(parts.suggestions).toBeUndefined()
    expect(parts.Extras).toBeUndefined()
    expect(parts.Panel).toBeUndefined()
    expect(useUI.getState().lens[COSTS]).toBe('cost')
  })

  it('says what it is about in the status bar when it describes no hint, never the hint of the view before it', () => {
    takeIn(costs(() => ({ card: { say: 'This run cost {measure.cost}.' } })))
    expect(factoryViewParts(COSTS).hint).toBe('What each shape costs in a run.')
  })

  it('is given back whole: the row, the parts and what the host kept of it', () => {
    const before = allViews().map((row) => row.view)
    const one = take(costs())
    one.giveBack()
    expect(allViews().map((row) => row.view)).toEqual(before)
    expect(factoryViewParts(COSTS)).toEqual({})
    expect(entryIds()).toEqual([])
  })

  it('wears each of the twenty-four icons, and the puzzle when it names none', () => {
    expect(Object.keys(ICONS).sort()).toEqual([...VIEW_ICONS].sort())
    for (const icon of VIEW_ICONS) expect(ICONS[icon], icon).toBeTruthy()
    takeIn(costs((was) => ({ ...was, icon: undefined })))
    expect(viewRow(COSTS)?.icon).toBe(Puzzle)
  })

  it('refuses in a sentence, and leaves nothing behind: a name that is another view\'s, a content it cannot read, an id that is not an extension\'s', () => {
    const before = allViews().map((row) => row.view)
    expect(() => take(costs(undefined, { name: 'Simulate' }))).toThrow('The name "Simulate" is another view\'s.')
    expect(() => take({ ...costs(), content: { card: { say: '{measure.speed}' } } })).toThrow(/^The place \{measure\.speed\} is not a measure\./)
    expect(() => take(costs(undefined, { id: 'costs' }))).toThrow('A view that is added has an id that begins with x-: "costs" does not.')
    takeIn(costs())
    expect(() => take(costs())).toThrow('The view x-costs is on the list already.')
    expect(allViews().map((row) => row.view)).toEqual([...before, COSTS])
    expect(entryIds()).toEqual(['x-costs'])
  })

  it('is held with the five by the kit of extensions: the example is offered, added, changed, put back, switched and taken out; the twelve hostile files are refused', async () => {
    vi.useRealTimers()
    registerBuiltInKinds()
    const stopTaker = registerTaker('view', take)
    try {
      const examples = (await viewKind.examples?.()) ?? []
      expect(examples.map((example) => example.name)).toEqual(['Costs'])
      const hostile = Object.entries(exampleFiles('hostile')).map(([name, extension]) => ({ name, extension }))
      expect(hostile).toHaveLength(12)
      await holdKind('view', {
        // The five are code: a row and parts. Held here to the kind's own list and to the registry's check of a row.
        builtIn: () => {
          expect(BUILT_IN_VIEWS.map((view) => view.id)).toEqual([...FACTORY_VIEWS])
          for (const view of BUILT_IN_VIEWS) expect(view.name).toBe(FACTORY_VIEW_INFO[view.id as (typeof FACTORY_VIEWS)[number]].name)
          for (const row of allViews().filter((one) => (FACTORY_VIEWS as readonly string[]).includes(one.view))) {
            expect(rowRefusal(row, allViews().filter((other) => other.view !== row.view))).toBeNull()
          }
        },
        examples,
        hostile,
        lists: () => ({ rows: allViews().map((row) => [row.view, row.name]), entries: entryIds(), parts: Object.keys(factoryViewParts(COSTS)) }),
      })
      expect(takenIds()).toEqual([])
      expect(viewRow(COSTS)).toBeUndefined()
    } finally {
      stopTaker()
      forgetTaking()
      await forgetExtensions()
    }
  })
})

describe('the example "Costs" on the stage', () => {
  it('says on its card the run\'s cost, the finished work and the cost of each, and three facts', () => {
    stage()
    takeIn(costs())
    draw('Card')
    const run = useRun.getState().run!
    const card = host.querySelector('[data-testid="added-card"]')
    expect(words(card?.querySelector('.added-card__name'))).toBe('Costs')
    expect(words(card?.querySelector('.added-card__scenario'))).toBe('A ticket becomes a merged pull request, whole run')
    expect(words(card?.querySelector('[data-part="say"]'))).toBe(
      `${formatMeasure('cost', run.totals.cost)} in all. Finished: ${formatMeasure('done', run.totals.done)}, at ${formatMeasure('costPerDone', run.totals.costPerDone ?? 0)} each.`,
    )
    const facts = [...(card?.querySelectorAll('.observe-panel__fact') ?? [])].map((fact) => [words(fact.querySelector('dt')), words(fact.querySelector('dd'))])
    const graph = readFactory(useDoc.getState().doc)
    const dearest = shapeRows(run, graph, 'cost', true)[0]
    expect(facts).toEqual([
      ['Dearest shape', dearest.name],
      ['Its share', formatShare(dearest.cost / run.totals.cost)],
      ['Tokens', formatMeasure('tokens', run.totals.tokens)],
    ])
    expect(host.querySelector('[data-testid="added-look-band"]')).toBeNull()
    // What the agent is told of what is in hand: the card's sentence as it reads now.
    expect(inHandOf('x-costs')).toBe(words(card?.querySelector('[data-part="say"]')))
    expect(viewRow(COSTS)?.inHand?.()).toBe(inHandOf('x-costs'))
  })

  it('lists in its dock every shape work came to, the dearest first: the rows, the order and the figures of Simulate\'s table', () => {
    stage()
    takeIn(costs())
    draw('Dock')
    const run = useRun.getState().run!
    const graph = readFactory(useDoc.getState().doc)
    const simulate = shapeRows(run, graph, 'cost', true).filter((row) => row.arrived > 0)
    expect(words(host.querySelector('.sim-dock-title'))).toBe('Costs')
    expect(words(host.querySelector('[data-testid="added-dock-count"]'))).toBe(String(simulate.length))
    expect(words(host.querySelector('[data-testid="added-dock-sorted"]'))).toBe('sorted by Cost')
    expect([...host.querySelectorAll('thead th')].map(words)).toEqual(['Shape', 'Kind', 'Cost', 'Share', 'Worked', 'Waited'])
    const rows = [...host.querySelectorAll('tbody tr')]
    expect(rows.map((row) => row.getAttribute('data-station'))).toEqual(simulate.map((row) => row.id))
    expect(rows.map((row) => [words(row.querySelector('[data-column="name"]')), words(row.querySelector('[data-column="cost"]')), words(row.querySelector('[data-column="waited"]'))])).toEqual(
      simulate.map((row) => [row.name, row.cells.cost, row.cells.waited]),
    )
  })

  it('sorts by a click on a column\'s head, the other way at a second click, and keeps the choice in this browser', () => {
    stage()
    takeIn(costs())
    draw('Dock')
    const run = useRun.getState().run!
    const graph = readFactory(useDoc.getState().doc)
    const ids = (): Array<string | null> => [...host.querySelectorAll('tbody tr')].map((row) => row.getAttribute('data-station'))
    const head = (column: string): HTMLElement => host.querySelector<HTMLElement>(`.sim-shapes-sort[data-column="${column}"]`)!
    act(() => head('waited').click())
    expect(ids()).toEqual(shapeRows(run, graph, 'waited', true).filter((row) => row.arrived > 0).map((row) => row.id))
    expect(head('waited').closest('th')?.getAttribute('aria-sort')).toBe('descending')
    expect(words(host.querySelector('[data-testid="added-dock-sorted"]'))).toBe('sorted by Waited in all')
    act(() => head('waited').click())
    expect(ids()).toEqual(shapeRows(run, graph, 'waited', false).filter((row) => row.arrived > 0).map((row) => row.id))
    expect(head('waited').closest('th')?.getAttribute('aria-sort')).toBe('ascending')
    // Names start at A, as in Simulate's table.
    act(() => head('name').click())
    expect(ids()).toEqual(shapeRows(run, graph, 'name', false).filter((row) => row.arrived > 0).map((row) => row.id))
    expect(rememberedChoices()).toEqual({ 'x-costs': { sorts: { 'dock.0': { by: 'name', descending: false } }, open: {} } })
  })

  it('selects a row\'s shape at a click, and changes nothing in the drawing', () => {
    stage()
    takeIn(costs())
    draw('Dock')
    const doc = useDoc.getState().doc
    const row = host.querySelector<HTMLElement>('tbody tr[data-station]')!
    const station = row.getAttribute('data-station')!
    act(() => row.click())
    expect(useUI.getState().selection.nodeIds).toEqual([station])
    expect(useDoc.getState().doc).toBe(doc)
    expect(host.querySelector('tbody tr.is-selected')?.getAttribute('data-station')).toBe(station)
  })

  it('is walked with the keyboard as Simulate\'s table is: the arrows go from row to row, Enter selects the row\'s shape', () => {
    stage()
    takeIn(costs())
    draw('Dock')
    const rows = (): HTMLElement[] => [...host.querySelectorAll<HTMLElement>('tbody tr.sim-shapes-row')]
    const press = (key: string): void => act(() => void document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })))
    // One row takes Tab: the first, until the keyboard has been on another.
    expect(rows().map((row) => row.tabIndex).filter((index) => index === 0)).toHaveLength(1)
    expect(rows()[0].tabIndex).toBe(0)
    act(() => rows()[0].focus())
    press('ArrowDown')
    expect(document.activeElement).toBe(rows()[1])
    expect(rows()[1].tabIndex).toBe(0)
    press('End')
    expect(document.activeElement).toBe(rows()[rows().length - 1])
    press('Home')
    press('ArrowUp')
    expect(document.activeElement).toBe(rows()[0])
    press('ArrowDown')
    press('Enter')
    expect(useUI.getState().selection.nodeIds).toEqual([rows()[1].getAttribute('data-station')])
  })

  it('lists the shapes inside a shape under it, folded until its row is unfolded, and remembers what was unfolded', () => {
    insideInTheDock()
    const names = (): string[] => [...host.querySelectorAll('tbody tr.sim-shapes-row')].map((row) => row.getAttribute('data-row') ?? '')
    expect(names()).toEqual(['agent', 'merged', 'reviewer', 'tickets'])
    const agent = host.querySelector<HTMLElement>('tbody tr[data-row="agent"]')!
    expect(agent.getAttribute('aria-expanded')).toBe('false')
    act(() => agent.querySelector<HTMLElement>('.sim-shapes-fold')?.click())
    expect(names()).toEqual(['agent', 'agent/plan', 'agent/tool', 'merged', 'reviewer', 'tickets'])
    expect(words(host.querySelector('tbody tr[data-row="agent/plan"] th'))).toBe('Plan, inside Coding agent')
    expect(useAdded.getState().views['x-costs'].open).toEqual({ 'dock.0': ['agent'] })
    // Arrow left on the unfolded row folds it again.
    act(() => host.querySelector<HTMLElement>('tbody tr[data-row="agent"]')?.focus())
    act(() => void document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true })))
    expect(names()).toEqual(['agent', 'merged', 'reviewer', 'tickets'])
    // The unfolding a click made did not select the shape.
    expect(useUI.getState().selection.nodeIds).toEqual([])
  })

  it('unfolds a folded row with Arrow right and keeps the keyboard on it, goes in with the next, and comes back with Arrow left', () => {
    insideInTheDock()
    const lines = (): HTMLElement[] => [...host.querySelectorAll<HTMLElement>('tbody tr.sim-shapes-row')]
    const line = (id: string): HTMLElement => host.querySelector<HTMLElement>(`tbody tr[data-row="${id}"]`)!
    act(() => line('agent').focus())
    const unfold = pressed('ArrowRight')
    expect(unfold.defaultPrevented).toBe(true)
    expect(lines().map((row) => row.getAttribute('data-row'))).toEqual(['agent', 'agent/plan', 'agent/tool', 'merged', 'reviewer', 'tickets'])
    expect(useAdded.getState().views['x-costs'].open).toEqual({ 'dock.0': ['agent'] })
    expect(document.activeElement).toBe(line('agent'))
    // On the unfolded row the same key goes to the first row inside.
    pressed('ArrowRight')
    expect(document.activeElement).toBe(lines()[lines().indexOf(line('agent')) + 1])
    expect(document.activeElement).toBe(line('agent/plan'))
    // Arrow left on a row inside goes to the row it is listed under, which stays unfolded.
    pressed('ArrowLeft')
    expect(document.activeElement).toBe(line('agent'))
    expect(line('agent').getAttribute('aria-expanded')).toBe('true')
    // On a row that holds nothing Arrow right is still the table's, and the keyboard stays.
    act(() => line('merged').focus())
    expect(pressed('ArrowRight').defaultPrevented).toBe(true)
    expect(document.activeElement).toBe(line('merged'))
    expect(useUI.getState().selection.nodeIds).toEqual([])
  })

  it('selects the row\'s shape on Space as on Enter', () => {
    stage()
    takeIn(costs())
    draw('Dock')
    const second = host.querySelectorAll<HTMLElement>('tbody tr.sim-shapes-row')[1]
    act(() => second.focus())
    expect(pressed(' ').defaultPrevented).toBe(true)
    expect(useUI.getState().selection.nodeIds).toEqual([second.getAttribute('data-station')])
  })

  it('leaves a key alone that is pressed with Shift, Ctrl, Alt or Meta: it is not taken, moves nothing and selects nothing', () => {
    stage()
    takeIn(costs())
    draw('Dock')
    const [first] = host.querySelectorAll<HTMLElement>('tbody tr.sim-shapes-row')
    act(() => first.focus())
    for (const held of [{ shiftKey: true }, { ctrlKey: true }, { altKey: true }, { metaKey: true }]) {
      for (const key of ['ArrowDown', 'Enter']) expect(pressed(key, held).defaultPrevented).toBe(false)
      expect(document.activeElement).toBe(first)
    }
    expect(useUI.getState().selection.nodeIds).toEqual([])
  })

  it('leaves Page down and Page up to the browser: neither is taken and the keyboard stays on its row', () => {
    stage()
    takeIn(costs())
    draw('Dock')
    const [first] = host.querySelectorAll<HTMLElement>('tbody tr.sim-shapes-row')
    act(() => first.focus())
    for (const key of ['PageDown', 'PageUp']) {
      expect(pressed(key).defaultPrevented).toBe(false)
      expect(document.activeElement).toBe(first)
    }
  })

  it('draws the blocks of a side tab with the same parts: facts as Observe draws them, a table as Simulate draws it', () => {
    stage()
    takeIn(
      costs((was) => ({
        ...was,
        panel: {
          blocks: [
            { block: 'facts', title: 'The run', facts: [{ name: 'Cost', value: '{measure.cost}' }, { name: 'Done', value: '{measure.done}' }] },
            { block: 'table', title: 'Who waits', of: 'shapes', columns: ['name', 'waited'], sort: 'waited', top: 3 },
          ],
        },
      })),
    )
    expect(factoryViewParts(COSTS).Panel).toBeDefined()
    draw('Panel')
    const run = useRun.getState().run!
    const blocks = [...host.querySelectorAll('[data-testid="added-panel"] > .added-block')]
    expect(blocks.map((block) => [block.getAttribute('data-block'), block.getAttribute('data-block-kind'), words(block.querySelector('.added-block__title'))])).toEqual([
      ['panel.0', 'facts', 'The run'],
      ['panel.1', 'table', 'Who waits'],
    ])
    expect([...blocks[0].querySelectorAll('.observe-panel__fact')].map((fact) => [words(fact.querySelector('dt')), words(fact.querySelector('dd'))])).toEqual([
      ['Cost', formatMeasure('cost', run.totals.cost)],
      ['Done', formatMeasure('done', run.totals.done)],
    ])
    const graph = readFactory(useDoc.getState().doc)
    expect([...blocks[1].querySelectorAll('tbody tr')].map((row) => row.getAttribute('data-station'))).toEqual(shapeRows(run, graph, 'waited', true).slice(0, 3).map((row) => row.id))
  })

  it('shows a sentence that holds markup as those characters: no element is made of it', () => {
    stage()
    const say = '<img src=x onerror=alert(1)> {measure.cost} <b>bold</b>'
    takeIn(costs((was) => ({ ...was, card: { say, facts: [{ name: '<i>n</i>', value: '<script>alert(2)</script>' }] } })))
    draw('Card')
    const run = useRun.getState().run!
    expect(words(host.querySelector('[data-part="say"]'))).toBe(`<img src=x onerror=alert(1)> ${formatMeasure('cost', run.totals.cost)} <b>bold</b>`)
    expect(host.querySelectorAll('img, script, b, i')).toHaveLength(0)
    expect(words(host.querySelector('.observe-panel__fact dd'))).toBe('<script>alert(2)</script>')
  })

  it('with no run says so on its card in a sentence and shows an empty table with one line', () => {
    takeIn(costs())
    draw('Card')
    expect(words(host.querySelector('.k-empty__title'))).toBe('There is no run to read yet.')
    expect(host.querySelector('[data-part="say"]')).toBeNull()
    draw('Dock')
    expect(host.querySelectorAll('tbody tr')).toHaveLength(0)
    expect(words(host.querySelector('[data-testid="added-table-nothing"]'))).toBe('There is no run to read yet.')
  })

  it('lays three plates on the three dearest shapes under its own id and lights them when it opens, and leaves nothing when it is left', () => {
    stage()
    takeIn(costs())
    const parts = factoryViewParts(COSTS)
    act(() => parts.enter?.())
    const run = useRun.getState().run!
    const graph = readFactory(useDoc.getState().doc)
    const dearest = shapeRows(run, graph, 'cost', true).slice(0, 3)
    const plates = useRun.getState().callouts.filter((callout) => callout.owner === 'x-costs')
    expect(plates.map((plate) => [plate.at, plate.title, plate.text])).toEqual(
      dearest.map((row) => [{ node: row.nodeId }, row.name, `${row.cells.cost}, ${formatShare(row.cost / run.totals.cost)} of the run`]),
    )
    expect(useRun.getState().spotlight).toEqual({ nodes: dearest.map((row) => row.nodeId), edges: [] })
    act(() => parts.leave?.())
    expect(useRun.getState().callouts.filter((callout) => callout.owner === 'x-costs')).toEqual([])
    expect(useRun.getState().spotlight).toBeNull()
    // The reader of the run was only read: the record is what it was.
    expect(readRun(run, graph).totals().cost).toBe(run.totals.cost)
  })

  it('has its dock started by the shell as its description says, open, and the person\'s from their first change', async () => {
    vi.useRealTimers()
    const stopLifecycle = startViewLifecycle()
    const turn = async (): Promise<void> => {
      for (let i = 0; i < 8; i++) await Promise.resolve()
    }
    try {
      const one = takeIn(costs())
      await act(turn)
      const parts = factoryViewParts(COSTS)
      expect(parts.dock).toEqual({ open: true, height: 240 })
      // Open, as the description says; as tall as the shell starts a dock in this window (200 px at the most in a low one).
      expect(useUI.getState().dock[COSTS]).toEqual(dockStart(parts.dock, window.innerHeight))
      expect(useUI.getState().dock[COSTS].open).toBe(true)
      // Nothing is kept in the browser as a choice: the start is the description's, not the person's.
      expect(localStorage.getItem('superglass.dock.2')).toBeNull()
      // The person closes it; a change of the view in place does not open it again.
      await act(async () => {
        useUI.getState().setFactoryView(COSTS)
        await turn()
        useUI.getState().setDock({ open: false })
        await turn()
      })
      expect(useUI.getState().dock[COSTS].open).toBe(false)
      await act(async () => {
        one.change?.(costs((was) => ({ ...was, hint: 'Another hint.' })))
        await turn()
      })
      expect(useUI.getState().factoryView).toBe(COSTS)
      expect(useUI.getState().dock[COSTS].open).toBe(false)
      await act(async () => {
        useUI.getState().setFactoryView('build')
        await turn()
      })
    } finally {
      stopLifecycle()
    }
  })

  it('keeps the rest of the view standing when one block fails while drawing', () => {
    stage()
    takeIn(costs())
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    // What the browser kept of the unfolded rows is made unusable for the table alone.
    useAdded.setState({ views: { 'x-costs': { sorts: {}, open: { 'dock.0': null as unknown as string[] } } } })
    const kept = useAdded.getState().views['x-costs']
    Object.defineProperty(kept.open, 'dock.0', { get: () => { throw new Error('broken') } })
    draw('Dock')
    expect(words(host.querySelector('[data-testid="added-part-failed"]'))).toBe(PART_FAILED)
    expect(words(host.querySelector('.sim-dock-title'))).toBe('Costs')
    error.mockRestore()
  })
})

describe('a view that is changed while it stands', () => {
  it('is changed in place: the row where it stood, new parts over the old, and the sort a person chose kept where the column is still there', () => {
    stage()
    const first = takeIn(costs())
    takeIn(extensionOf({ id: 'x-second', name: 'Second', about: 'Another view.', content: { card: { say: 'Second.' } } }))
    const order = allViews().map((row) => row.view)
    const partsBefore = factoryViewParts(COSTS)
    useAdded.getState().sortTable('x-costs', 'dock.0', { by: 'waited', descending: true })

    // The agent adds the column "tokens".
    first.change?.(costs((was) => ({ ...was, dock: { title: 'Costs', blocks: [{ block: 'table', of: 'shapes', columns: ['name', 'kind', 'cost', 'share', 'worked', 'waited', 'tokens'], sort: 'cost' }] } }), { name: 'Costs and tokens' }))
    expect(allViews().map((row) => row.view)).toEqual(order)
    expect(viewRow(COSTS)?.name).toBe('Costs and tokens')
    expect(factoryViewParts(COSTS)).not.toBe(partsBefore)
    draw('Dock')
    expect([...host.querySelectorAll('thead th')].map(words)).toEqual(['Shape', 'Kind', 'Cost', 'Share', 'Worked', 'Waited', 'Tokens'])
    expect(host.querySelector('.sim-shapes-sort[data-sorted]')?.getAttribute('data-column')).toBe('waited')

    // The column the table was sorted by goes: the description's own order is back.
    first.change?.(costs((was) => ({ ...was, dock: { title: 'Costs', blocks: [{ block: 'table', of: 'shapes', columns: ['name', 'cost'], sort: 'cost' }] } })))
    draw('Dock')
    expect(host.querySelector('.sim-shapes-sort[data-sorted]')?.getAttribute('data-column')).toBe('cost')
    expect(viewRow(COSTS)?.name).toBe('Costs')
  })

  it('refuses a change that cannot stand, in a sentence, and stays what it was', () => {
    const first = takeIn(costs())
    const parts = factoryViewParts(COSTS)
    expect(() => first.change?.(costs(undefined, { name: 'Bottleneck' }))).toThrow('The name "Bottleneck" is another view\'s.')
    expect(() => first.change?.(costs(undefined, { id: 'x-other' }))).toThrow('The view x-costs cannot become x-other: a change keeps the id.')
    expect(viewRow(COSTS)?.name).toBe('Costs')
    expect(factoryViewParts(COSTS)).toBe(parts)
  })
})
