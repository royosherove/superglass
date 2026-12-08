// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { splitDefs } from '../../commands/meta'
import type { CommandDef } from '../../commands/meta'
import { registerCommands, unregisterCommands } from '../../commands/registry'
import { useRun } from '../../factory'
import type { Finding } from '../../factory/advice/types'
import { readFactory, simulate } from '../../factory/engine'
import { factoryDoc, scenario } from '../../factory/engine/testkit'
import { LENSES } from '../../factory/lenses'
import type { LensGroup, LensReading } from '../../factory/lenses'
import { factoryOf } from '../../model/factory'
import type { ArchDocument, FactoryRun } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import type { FactoryLens } from '../../store/uiStore'
import { Legend } from './Legend'
import { openFinding } from './shell'
import { SHAPES_SHOW } from './shellWords'

/**
 * The legend card on readings written by hand (docs/design/ai-factory-spec.md, 2.7): what it draws for a lens,
 * what a click and each key on a group's line do to the store the stage follows, where a line of what the lens
 * found leads, the title's menu, the fold mark, and the kinds of a run the product's engine made. The stores
 * are the real ones; what the lens reads and the going to a finding are stand-ins.
 */

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const given = vi.hoisted(() => ({ reading: null as unknown }))

vi.mock('../../factory', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  lensReading: () => given.reading,
}))
vi.mock('./shell', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  openFinding: vi.fn(),
}))

function group(id: string, name: string, color: string | null, count: number): LensGroup {
  return { id, name, color, nodes: count > 0 ? [`${id}-1`] : [], edges: [], count }
}

/** "Memory and context", as 2.7 draws it. */
const MEMORY: LensReading = {
  lens: 'memory',
  groups: [group('stores', 'Stores', '#7fd6e8', 9), group('read', 'Read by 6 shapes', '#7fd6e8', 6), group('written', 'Written by 4 shapes', '#3d6dff', 4)],
  focus: true,
  says: [],
  found: [{ say: 'Never read: Sessions.' }],
}

/** A lens with seven groups: one has no ring, one has nothing in it. */
const SEVEN: LensReading = {
  lens: 'by',
  groups: [
    group('agents', 'Agents', '#8f7df2', 14),
    group('code', 'Code', '#45b6ff', 9),
    group('people', 'People', '#ff7eb6', 3),
    group('systems', 'Systems', '#8a94a6', 11),
    group('stores', 'Stores', '#7fd6e8', 6),
    group('records', 'Records', null, 2),
    group('idle', 'Take no part', null, 0),
  ],
  focus: false,
  says: ['People stand at Reviewer and Partner.', 'Agents do most of the work.', 'A third sentence that is not printed.'],
  found: [],
}

/** A line whose work is six kinds and more, with calls: what the product's engine makes of it. */
function kindsDoc(): ArchDocument {
  return factoryDoc(
    [
      { id: 'in', role: 'source', by: 'system', makes: 'request' },
      { id: 'plan', by: 'agent', takes: 60, makes: 'task' },
      { id: 'model', by: 'system', takes: 5 },
      { id: 'write', by: 'agent', takes: 60, makes: 'spec' },
      { id: 'code', by: 'agent', takes: 60, makes: 'change' },
      { id: 'open', by: 'code', takes: 60, makes: 'pull-request' },
      { id: 'ship', by: 'code', takes: 60, makes: 'release' },
      { id: 'end', by: 'system', takes: 1 },
    ],
    [
      { id: 'e1', from: 'in', to: 'plan' },
      { id: 'c1', from: 'plan', to: 'model', role: 'call', carries: 'model-call', times: 3 },
      { id: 'e2', from: 'plan', to: 'write' },
      { id: 'e3', from: 'write', to: 'code' },
      { id: 'e4', from: 'code', to: 'open' },
      { id: 'e5', from: 'open', to: 'ship' },
      { id: 'e6', from: 'ship', to: 'end' },
    ],
  )
}

let host: HTMLDivElement
let root: Root
const docBefore = useDoc.getState().doc
const uiBefore = useUI.getState()

const card = () => host.querySelector<HTMLElement>('[data-testid="legend"]')!
const title = () => host.querySelector<HTMLButtonElement>('button.factory-legend__title')!
const fold = () => host.querySelector<HTMLButtonElement>('button.factory-legend__fold')
const all = (selector: string) => [...host.querySelectorAll<HTMLElement>(selector)]
const lines = () => all('button.factory-legend__line')
const line = (id: string) => host.querySelector<HTMLButtonElement>(`button[data-group="${id}"]`)!
const pressed = () => lines().filter((el) => el.getAttribute('aria-pressed') === 'true').map((el) => el.dataset.group)
const back = () => lines().filter((el) => el.classList.contains('is-back')).map((el) => el.dataset.group)
const lit = () => useRun.getState().lensGroups
const kinds = () => all('[data-testid="legend-kinds"] [data-kind]').map((el) => el.textContent)
const menuRows = () => [...document.body.querySelectorAll<HTMLElement>('.k-menu__item')]

function show(lens: FactoryLens, reading: LensReading | null, more: { run?: FactoryRun | null; advice?: Finding[]; doc?: ArchDocument } = {}): void {
  given.reading = reading
  act(() => {
    if (more.doc) useDoc.setState({ doc: more.doc })
    useUI.setState({ appMode: 'factory', factoryView: 'build', lens: { ...useUI.getState().lens, build: lens } })
    useRun.setState({ run: more.run ?? null, status: more.run ? 'ready' : 'none', advice: more.advice ?? [], lensGroups: null })
  })
  act(() => root.render(<Legend />))
}

function click(el: HTMLElement, init: MouseEventInit = {}): void {
  act(() => {
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1, ...init }))
  })
}

function key(el: HTMLElement, k: string, init: KeyboardEventInit = {}): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...init })
  act(() => {
    el.dispatchEvent(event)
  })
  return event
}

beforeEach(() => {
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  // The fold is kept while the page is: a test that folded the card leaves it unfolded.
  if (card()?.hasAttribute('data-folded')) click(fold()!)
  act(() => root.unmount())
  host.remove()
  act(() => {
    useDoc.setState({ doc: docBefore })
    useUI.setState({ appMode: uiBefore.appMode, factoryView: uiBefore.factoryView, lens: uiBefore.lens })
    useRun.setState({ run: null, status: 'none', advice: [], lensGroups: null })
  })
  vi.mocked(openFinding).mockClear()
})

describe('the legend card: what it draws', () => {
  it('is one line, the stem and “nothing”, with the lens Nothing and no run', () => {
    show('none', null)
    expect(card().getAttribute('data-stage-bar')).toBe('')
    expect(card().getAttribute('aria-label')).toBe('Legend')
    expect(card().dataset.lens).toBe('none')
    expect(title().textContent).toBe(`${SHAPES_SHOW}: nothing`)
    expect(card().textContent).toBe(`${SHAPES_SHOW}: nothing`)
    // Nothing to fold away: no fold mark, no body.
    expect(fold()).toBeNull()
    expect(host.querySelector('.factory-legend__body')).toBeNull()
  })

  it('names the lens and lists its groups: swatch, name, and how many unless the name says a number', () => {
    show('memory', MEMORY)
    expect(title().textContent).toBe(`${SHAPES_SHOW}: Memory and context`)
    expect(lines().map((el) => el.textContent)).toEqual(['Stores9', 'Read by 6 shapes', 'Written by 4 shapes'])
    expect(lines().map((el) => el.getAttribute('aria-label'))).toEqual(['Stores, 9', 'Read by 6 shapes', 'Written by 4 shapes'])
    expect(all('.factory-legend__swatch').map((el) => el.style.getPropertyValue('--swatch'))).toEqual(['#7fd6e8', '#7fd6e8', '#3d6dff'])
    expect(pressed()).toEqual([])
    expect(back()).toEqual([])
  })

  it('says how many beside a name whose number is not the count of things in it: a number a person wrote is the name’s', () => {
    show('teams', { ...MEMORY, lens: 'teams', groups: [group('team:team 7', 'Team 7', '#2fc55e', 3), group('team:team 1', 'Team 1', '#8f7df2', 1)] })
    expect(lines().map((el) => el.textContent)).toEqual(['Team 73', 'Team 11'])
    expect(lines().map((el) => el.getAttribute('aria-label'))).toEqual(['Team 7, 3', 'Team 1, 1'])
  })

  it('draws a group with no ring without a colour, and one with nothing in it as a plain line that is no button', () => {
    show('by', SEVEN)
    expect(all('[data-group]').map((el) => el.dataset.group)).toEqual(['agents', 'code', 'people', 'systems', 'stores', 'records', 'idle'])
    expect(lines().map((el) => el.dataset.group)).toEqual(['agents', 'code', 'people', 'systems', 'stores', 'records'])
    const records = line('records').querySelector<HTMLElement>('.factory-legend__swatch')!
    expect(records.classList.contains('factory-legend__swatch--none')).toBe(true)
    expect(records.style.getPropertyValue('--swatch')).toBe('')
    const idle = host.querySelector<HTMLElement>('[data-group="idle"]')!
    expect(idle.tagName).toBe('DIV')
    expect(idle.classList.contains('is-empty')).toBe(true)
    expect(idle.textContent).toBe('Take no part0')
  })

  it('says no count after a name that says there are none, and lists that group as a plain line', () => {
    show('memory', { ...MEMORY, groups: [group('stores', 'Stores', '#7fd6e8', 2), group('reads', 'Read by 1 shape', '#7fd6e8', 1), group('writes', 'Written by nothing', '#3d6dff', 0)] })
    expect(all('[data-group]').map((el) => el.textContent)).toEqual(['Stores2', 'Read by 1 shape', 'Written by nothing'])
    expect(lines().map((el) => el.dataset.group)).toEqual(['stores', 'reads'])
    expect(lines().map((el) => el.getAttribute('aria-label'))).toEqual(['Stores, 2', 'Read by 1 shape'])
  })

  it('prints the sentences of the lens, two at most', () => {
    show('by', SEVEN)
    expect(all('.factory-legend__says').map((el) => el.textContent)).toEqual(['People stand at Reviewer and Partner.', 'Agents do most of the work.'])
  })

  it('is drawn again when the lens changes', () => {
    show('memory', MEMORY)
    given.reading = SEVEN
    act(() => useUI.getState().setLens('by'))
    expect(title().textContent).toBe(`${SHAPES_SHOW}: Who does the work`)
    expect(lines()).toHaveLength(6)
    given.reading = null
    act(() => useUI.getState().setLens('none'))
    expect(card().textContent).toBe(`${SHAPES_SHOW}: nothing`)
  })

  it('is the lens of the open view: another view has its own', () => {
    show('memory', MEMORY)
    given.reading = null
    act(() => useUI.setState({ factoryView: 'observe', lens: { ...useUI.getState().lens, observe: 'time' } }))
    expect(title().textContent).toBe(`${SHAPES_SHOW}: Time`)
    expect(card().dataset.lens).toBe('time')
    given.reading = MEMORY
    act(() => useUI.setState({ factoryView: 'build' }))
    expect(title().textContent).toBe(`${SHAPES_SHOW}: Memory and context`)
    expect(lines()).toHaveLength(3)
  })
})

describe('the legend card: a group’s line', () => {
  it('lights that group alone on a click, and all again on a click on the only lit group', () => {
    show('memory', MEMORY)
    click(line('read'))
    expect(lit()).toEqual(['read'])
    expect(pressed()).toEqual(['read'])
    expect(back()).toEqual(['stores', 'written'])
    click(line('stores'))
    expect(lit()).toEqual(['stores'])
    expect(back()).toEqual(['read', 'written'])
    click(line('stores'))
    expect(lit()).toBeNull()
    expect(pressed()).toEqual([])
    expect(back()).toEqual([])
  })

  it('adds a group with Shift, and takes it out again', () => {
    show('memory', MEMORY)
    click(line('read'))
    click(line('written'), { shiftKey: true })
    expect(lit()).toEqual(['read', 'written'])
    expect(pressed()).toEqual(['read', 'written'])
    expect(back()).toEqual(['stores'])
    click(line('read'), { shiftKey: true })
    expect(lit()).toEqual(['written'])
    click(line('written'), { shiftKey: true })
    expect(lit()).toBeNull()
    // With Shift on the first press of all, the group is lit alone: there was nothing to add it to.
    click(line('stores'), { shiftKey: true })
    expect(lit()).toEqual(['stores'])
  })

  it('follows the store when something else lights a group, and when the lit ones are not groups of this lens', () => {
    show('memory', MEMORY)
    act(() => useRun.getState().setLensGroups(['written']))
    expect(pressed()).toEqual(['written'])
    expect(back()).toEqual(['stores', 'read'])
    act(() => useRun.getState().setLensGroups(['agents']))
    expect(pressed()).toEqual([])
    expect(back()).toEqual([])
    // A click then lights that group alone, whatever was named before.
    click(line('read'))
    expect(lit()).toEqual(['read'])
  })

  it('is one stop for Tab: the first line, then the one the keyboard was on last', () => {
    show('memory', MEMORY)
    expect(lines().map((el) => el.tabIndex)).toEqual([0, -1, -1])
    act(() => line('written').focus())
    expect(lines().map((el) => el.tabIndex)).toEqual([-1, -1, 0])
  })

  it('moves with ↑ and ↓, round the ends, and with Home and End, and keeps those keys from the stage', () => {
    show('memory', MEMORY)
    act(() => line('stores').focus())
    const down = key(line('stores'), 'ArrowDown')
    expect(document.activeElement).toBe(line('read'))
    expect(down.defaultPrevented).toBe(true)
    key(line('read'), 'ArrowDown')
    key(line('written'), 'ArrowDown')
    expect(document.activeElement).toBe(line('stores'))
    key(line('stores'), 'ArrowUp')
    expect(document.activeElement).toBe(line('written'))
    key(line('written'), 'Home')
    expect(document.activeElement).toBe(line('stores'))
    key(line('stores'), 'End')
    expect(document.activeElement).toBe(line('written'))
    // The arrows only move: nothing is lit by them.
    expect(lit()).toBeNull()
  })

  it('passes over a group with nothing in it when the keys move', () => {
    show('by', SEVEN)
    act(() => line('records').focus())
    key(line('records'), 'ArrowDown')
    expect(document.activeElement).toBe(line('agents'))
    key(line('agents'), 'ArrowUp')
    expect(document.activeElement).toBe(line('records'))
  })

  it('toggles with Space and with Enter, adds with Shift, and a held key says it once', () => {
    show('memory', MEMORY)
    act(() => line('read').focus())
    const space = key(line('read'), ' ')
    expect(space.defaultPrevented).toBe(true)
    expect(lit()).toEqual(['read'])
    key(line('read'), ' ', { repeat: true })
    expect(lit()).toEqual(['read'])
    key(line('read'), ' ')
    expect(lit()).toBeNull()
    key(line('read'), 'Enter')
    expect(lit()).toEqual(['read'])
    key(line('stores'), ' ', { shiftKey: true })
    expect(lit()).toEqual(['read', 'stores'])
    key(line('stores'), 'Enter', { shiftKey: true })
    expect(lit()).toEqual(['read'])
  })

  it('does not say a press twice when a browser clicks as Space is let go', () => {
    show('memory', MEMORY)
    act(() => line('read').focus())
    key(line('read'), ' ')
    expect(lit()).toEqual(['read'])
    const up = new KeyboardEvent('keyup', { key: ' ', bubbles: true })
    act(() => {
      line('read').dispatchEvent(up)
      line('read').dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 0 }))
    })
    expect(lit()).toEqual(['read'])
    // A click that no key made is a press of its own, also when it comes from a script or a screen reader.
    act(() => {
      line('read').dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 0 }))
    })
    expect(lit()).toEqual(['read'])
  })

  it('leaves a key with Mod, Ctrl or Alt to the commands, and gives the keyboard back to the stage on Esc', () => {
    show('memory', MEMORY)
    act(() => line('read').focus())
    expect(key(line('read'), ' ', { metaKey: true }).defaultPrevented).toBe(false)
    expect(key(line('read'), 'ArrowDown', { altKey: true }).defaultPrevented).toBe(false)
    expect(key(line('read'), 'ArrowDown', { shiftKey: true }).defaultPrevented).toBe(false)
    expect(lit()).toBeNull()
    expect(document.activeElement).toBe(line('read'))
    // The kit's rule for its controls (docs/ui-kit.md, 2): Esc leaves the control.
    key(line('read'), 'Escape')
    expect(document.activeElement).toBe(document.body)
    expect(lit()).toBeNull()
  })
})

describe('the legend card: what the lens found', () => {
  const neverRead = { id: 'storeNeverRead:n7', code: 'storeNeverRead', level: 'hint' } as Finding
  const found = (id?: string) => all('.factory-legend__found').filter((el) => id === undefined || el.dataset.finding === id)

  it('is words only for a line that names no finding', () => {
    show('memory', MEMORY, { advice: [neverRead] })
    expect(found()).toHaveLength(1)
    expect(found()[0].tagName).toBe('P')
    expect(found()[0].textContent).toBe('Never read: Sessions.')
  })

  it('is a button that opens the finding in Build where advice holds a finding of that id', () => {
    show('memory', { ...MEMORY, found: [{ say: 'Never read: Sessions.', finding: 'storeNeverRead:n7' }] }, { advice: [neverRead] })
    const [button] = found('storeNeverRead:n7')
    expect(button.tagName).toBe('BUTTON')
    expect(button.textContent).toBe('Never read: Sessions.')
    click(button)
    expect(openFinding).toHaveBeenCalledTimes(1)
    expect(openFinding).toHaveBeenCalledWith('storeNeverRead:n7')
  })

  it('is words only where the line names a finding advice does not hold', () => {
    show('memory', { ...MEMORY, found: [{ say: 'Never read: Sessions.', finding: 'storeNeverRead:n7' }] }, { advice: [{ ...neverRead, id: 'storeNeverRead:n9' }] })
    expect(found()).toHaveLength(1)
    expect(found()[0].tagName).toBe('P')
    expect(host.querySelector('button.factory-legend__found')).toBeNull()
    click(found()[0])
    expect(openFinding).not.toHaveBeenCalled()
  })

  it('becomes a button the moment advice has the finding', () => {
    show('memory', { ...MEMORY, found: [{ say: 'Never read: Sessions.', finding: 'storeNeverRead:n7' }] })
    expect(host.querySelector('button.factory-legend__found')).toBeNull()
    act(() => useRun.setState({ advice: [neverRead] }))
    expect(host.querySelector('button.factory-legend__found')).not.toBeNull()
  })
})

describe('the legend card: the kinds of work of the run', () => {
  const doc = kindsDoc()
  const run = simulate(readFactory(doc), scenario({ starts: [{ at: { node: 'in' }, when: 0, count: 2 }] }))

  it('lists them under a rule when the lens has lines of its own: tiles and names, the most frequent first, six at most', () => {
    show('memory', MEMORY, { run, doc })
    expect(host.querySelector('.factory-legend__rule')).not.toBeNull()
    expect(host.querySelector('.factory-legend__body [data-testid="legend-kinds"]')).not.toBeNull()
    expect(kinds()).toEqual(['model call', 'request', 'task', 'spec', 'change', 'pull request'])
    const tiles = all('.factory-legend__tile')
    expect(tiles).toHaveLength(6)
    expect(tiles[0].style.getPropertyValue('--kind')).toBe('#a66bff')
    expect(tiles[0].querySelector('svg')?.childElementCount).toBeGreaterThan(0)
  })

  it('puts them after the title, on its line, with the lens Nothing: no rule, no body', () => {
    show('none', null, { run, doc })
    expect(title().textContent).toBe(`${SHAPES_SHOW}: nothing`)
    expect(host.querySelector('.factory-legend__rule')).toBeNull()
    expect(host.querySelector('.factory-legend__body')).toBeNull()
    const inline = host.querySelector<HTMLElement>('.factory-legend__flow [data-testid="legend-kinds"]')!
    expect(inline.classList.contains('factory-legend__kinds--inline')).toBe(true)
    expect(kinds()).toEqual(['model call', 'request', 'task', 'spec', 'change', 'pull request'])
  })

  it('lists them under a rule for a lens that only prints on shapes too: the title’s line, the rule, the kinds', () => {
    for (const lens of ['setup', 'waiting', 'load', 'cost', 'time', 'outcomes'] as const) {
      show(lens, null, { run, doc })
      expect(title().textContent, lens).toBe(`${SHAPES_SHOW}: ${LENSES.find((one) => one.id === lens)!.name}`)
      // Nothing of the kinds on the title's line: they are the lens Nothing's alone there.
      expect(host.querySelector('.factory-legend__flow [data-testid="legend-kinds"]'), lens).toBeNull()
      expect(host.querySelector('.factory-legend__kinds--inline'), lens).toBeNull()
      const body = host.querySelector<HTMLElement>('.factory-legend__body')!
      expect([...body.children].map((el) => el.className), lens).toEqual(['factory-legend__rule', 'factory-legend__kinds'])
      expect(kinds(), lens).toEqual(['model call', 'request', 'task', 'spec', 'change', 'pull request'])
      expect(lines(), lens).toHaveLength(0)
    }
  })

  it('is the title’s line alone for a lens that only prints on shapes while no run is on the stage', () => {
    show('waiting', null, { doc })
    expect(card().textContent).toBe(`${SHAPES_SHOW}: Waiting`)
    expect(host.querySelector('.factory-legend__body')).toBeNull()
    expect(host.querySelector('.factory-legend__rule')).toBeNull()
    expect(fold()).toBeNull()
  })

  it('lists a kind of the document’s own by the name the document gives it', () => {
    const mine: ArchDocument = { ...doc, factory: { ...factoryOf(doc), kinds: [{ id: 'spec', name: 'tax form', color: '#c0ffee', glyph: 'file-text' }] } }
    show('none', null, { run, doc: mine })
    expect(kinds()).toContain('tax form')
    expect(kinds()).not.toContain('spec')
  })

  it('has none while no run is on the stage, and lists them when one comes', () => {
    show('memory', MEMORY, { doc })
    expect(host.querySelector('[data-testid="legend-kinds"]')).toBeNull()
    expect(host.querySelector('.factory-legend__rule')).toBeNull()
    act(() => useRun.setState({ run, status: 'ready' }))
    expect(kinds()).toHaveLength(6)
  })

  it('reads a record again as it grows while it is being worked out', () => {
    const growing: FactoryRun = { ...run, items: run.items.filter((item) => item.kinds.every(([, kind]) => kind === 'request' || kind === 'model-call')).slice(0, 1) }
    show('none', null, { run: growing, doc })
    act(() => useRun.setState({ status: 'working' }))
    const first = kinds()
    expect(first.length).toBe(1)
    act(() => {
      growing.items.push(...run.items.slice(growing.items.length))
      // The store says how far the run has come; the record is the same object.
      useRun.setState({ progress: 0.5 })
    })
    expect(kinds().length).toBeGreaterThan(first.length)
  })
})

describe('the legend card: the fold mark', () => {
  it('keeps the title’s line alone, and brings the rest back', () => {
    const doc = kindsDoc()
    const run = simulate(readFactory(doc), scenario())
    show('memory', MEMORY, { run, doc })
    expect(fold()!.getAttribute('aria-expanded')).toBe('true')
    expect(fold()!.getAttribute('aria-label')).toBe('Show the title only')
    click(fold()!)
    expect(card().hasAttribute('data-folded')).toBe(true)
    expect(card().textContent).toBe(`${SHAPES_SHOW}: Memory and context`)
    expect(lines()).toHaveLength(0)
    expect(fold()!.getAttribute('aria-expanded')).toBe('false')
    expect(fold()!.getAttribute('aria-label')).toBe('Show the whole legend')
    click(fold()!)
    expect(lines()).toHaveLength(3)
    expect(kinds().length).toBeGreaterThan(0)
  })

  it('folds the rule and the kinds away for a lens that only prints on shapes', () => {
    const doc = kindsDoc()
    const run = simulate(readFactory(doc), scenario())
    show('time', null, { run, doc })
    expect(host.querySelector('.factory-legend__rule')).not.toBeNull()
    click(fold()!)
    expect(card().textContent).toBe(`${SHAPES_SHOW}: Time`)
    expect(host.querySelector('.factory-legend__rule')).toBeNull()
    click(fold()!)
    expect(kinds().length).toBeGreaterThan(0)
  })

  it('never points down, which is the mark of the title’s menu: up while the card is whole, to the side when folded', () => {
    const doc = kindsDoc()
    const run = simulate(readFactory(doc), scenario())
    const glyph = () => [...fold()!.querySelector('svg')!.classList].filter((name) => name.startsWith('lucide-'))
    for (const lens of ['memory', 'none', 'waiting'] as const) {
      show(lens, lens === 'memory' ? MEMORY : null, { run, doc })
      expect(glyph(), lens).toEqual(['lucide-chevron-up'])
      click(fold()!)
      expect(glyph(), lens).toEqual(['lucide-chevron-right'])
      click(fold()!)
      expect(glyph(), lens).toEqual(['lucide-chevron-up'])
    }
  })

  it('folds the kinds away with the lens Nothing, and stays folded when the card comes back', () => {
    const doc = kindsDoc()
    const run = simulate(readFactory(doc), scenario())
    show('none', null, { run, doc })
    expect(kinds().length).toBeGreaterThan(0)
    click(fold()!)
    expect(card().textContent).toBe(`${SHAPES_SHOW}: nothing`)
    // The interface was hidden and shown again: the card is another one, the fold is the session's.
    act(() => root.unmount())
    root = createRoot(host)
    show('none', null, { run, doc })
    expect(card().hasAttribute('data-folded')).toBe(true)
    expect(card().textContent).toBe(`${SHAPES_SHOW}: nothing`)
  })
})

describe('the legend card: where the stage leaves no room under the title’s line', () => {
  const doc = kindsDoc()
  const run = simulate(readFactory(doc), scenario())
  /** The stage of Simulate at 1280 x 720 with its dock open, as measured in the app: 932 x 454. */
  const STAGE = '0,0,932,454'
  /** A view's card that leaves the legend 46 px, and one that leaves it 100 px (jsdom reads no stylesheet: the card stands at 0, 0). */
  const TALL = '12,12,352,400'
  const LOWER = '12,12,352,346'

  function rect(spec: string): DOMRect {
    const [left, top, right, bottom] = spec.split(',').map(Number)
    return { left, top, right, bottom, x: left, y: top, width: right - left, height: bottom - top, toJSON: () => ({}) }
  }

  /** The card on a stage that has a size, under a view's card with the box given (jsdom lays nothing out). */
  function showUnder(box: string, lens: FactoryLens, reading: LensReading | null): void {
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      return rect(this === host ? STAGE : ((this as HTMLElement).dataset?.box ?? '0,0,0,0'))
    })
    given.reading = reading
    act(() => {
      useDoc.setState({ doc })
      useUI.setState({ appMode: 'factory', factoryView: 'simulate', lens: { ...useUI.getState().lens, simulate: lens } })
      useRun.setState({ run, status: 'ready', advice: [], lensGroups: null })
    })
    act(() =>
      root.render(
        <>
          <div data-stage-bar="" data-testid="stage-card" data-box={box} />
          <Legend />
        </>,
      ),
    )
  }

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('keeps the title’s line alone, and the mark is greyed and says why', () => {
    showUnder(TALL, 'memory', MEMORY)
    expect(card().style.getPropertyValue('--legend-room')).toBe('46px')
    expect(card().hasAttribute('data-tight')).toBe(true)
    // The count of the groups stands for the list that has no room.
    expect(card().textContent).toBe(`${SHAPES_SHOW}: Memory and context3 groups`)
    expect(host.querySelector('.factory-legend__body')).toBeNull()
    expect(fold()!.getAttribute('aria-disabled')).toBe('true')
    expect(fold()!.getAttribute('aria-label')).toBe('No room here for the rest of the legend')
    expect(fold()!.getAttribute('aria-expanded')).toBe('false')
    expect(fold()!.querySelector('svg')!.classList.contains('lucide-chevron-right')).toBe(true)
    // It was not the person who folded it: a press changes nothing, and the fold of the session is as it was.
    click(fold()!)
    expect(card().hasAttribute('data-folded')).toBe(false)
    expect(card().textContent).toBe(`${SHAPES_SHOW}: Memory and context3 groups`)
    // The title is still the menu of the lenses.
    expect(title().getAttribute('aria-haspopup')).toBe('menu')
  })

  it('does so for the kinds after the title of the lens Nothing, and under the rule of a lens that only prints on shapes', () => {
    showUnder(TALL, 'none', null)
    expect(card().textContent).toBe(`${SHAPES_SHOW}: nothing`)
    expect(fold()!.getAttribute('aria-disabled')).toBe('true')
    act(() => useUI.getState().setLens('waiting'))
    expect(card().textContent).toBe(`${SHAPES_SHOW}: Waiting`)
    expect(host.querySelector('.factory-legend__rule')).toBeNull()
    expect(fold()!.getAttribute('aria-disabled')).toBe('true')
  })

  it('has no mark where the title’s line is all there is, however little the room', () => {
    showUnder(TALL, 'none', null)
    act(() => useRun.setState({ run: null, status: 'none' }))
    expect(card().textContent).toBe(`${SHAPES_SHOW}: nothing`)
    expect(fold()).toBeNull()
    expect(card().hasAttribute('data-tight')).toBe(false)
  })

  it('draws the whole card where a line under the title’s has room, and scrolls the rest', () => {
    showUnder(LOWER, 'memory', MEMORY)
    expect(card().style.getPropertyValue('--legend-room')).toBe('100px')
    expect(card().hasAttribute('data-tight')).toBe(false)
    expect(lines()).toHaveLength(3)
    expect(fold()!.hasAttribute('aria-disabled')).toBe(false)
    expect(fold()!.getAttribute('aria-label')).toBe('Show the title only')
  })

  it('with a run, draws no strip of what the lens lists where the room has no whole line for it: its groups are counted on the title’s line', () => {
    // Beside Simulate's card in a window of 1280 by 720: the title's line and the block with its sentence whole.
    showUnder('12,12,352,372', 'memory', MEMORY)
    expect(card().style.getPropertyValue('--legend-room')).toBe('74px')
    expect(card().hasAttribute('data-tight')).toBe(false)
    expect(host.querySelector('.factory-legend__body')).toBeNull()
    expect(host.querySelector('[data-testid="legend-groups-count"]')).not.toBeNull()
    expect(host.querySelector('[data-testid="legend-kinds-top"]')).not.toBeNull()
    // The stage has shown no sign in this run: the block is not drawn yet, and its room is kept for it.
    expect(host.querySelector('[data-testid="legend-waits"]')).toBeNull()
  })

  it('with a run, lists the lens again from the first room that holds a whole line of it', () => {
    showUnder('12,12,352,363', 'memory', MEMORY)
    expect(card().style.getPropertyValue('--legend-room')).toBe('83px')
    expect(lines()).toHaveLength(3)
    expect(host.querySelector('[data-testid="legend-groups-count"]')).toBeNull()
  })

  /** The list's own box and a row's height, as a browser lays them out: jsdom lays nothing out. */
  function laidOut(box: number, row: number): void {
    vi.spyOn(Element.prototype, 'clientHeight', 'get').mockImplementation(function (this: Element) {
      return this.classList.contains('factory-legend__body') ? box : 0
    })
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
      return this.classList.contains('factory-legend__line') ? row : 0
    })
  }
  const TEAMS: LensReading = { ...MEMORY, lens: 'teams', groups: [group('team:review', 'Review', '#2fc55e', 3), group('team:platform', 'Platform', '#7c6cff', 5), group('between', 'Between teams', '#ff2b2b', 4)] }
  const PEOPLE: LensReading = { ...MEMORY, lens: 'people', groups: [group('agents', 'Agents', '#7fd6e8', 5), group('people', 'People', '#3d6dff', 2)] }

  it.each<[string, FactoryLens, LensReading]>([
    ['Teams', 'teams', TEAMS],
    ['who does the work', 'people', PEOPLE],
  ])('with a run, draws no strip of the lens %s where the list’s own box holds no whole row of it: its groups are counted on the title’s line', (_name, lens, reading) => {
    // Beside Simulate's card in a window of 1280 by 720, as the look met it: a room of 92 px, 18 px of list, rows of 24.
    laidOut(18, 24)
    showUnder('12,12,352,354', lens, reading)
    expect(card().style.getPropertyValue('--legend-room')).toBe('92px')
    expect(host.querySelector('.factory-legend__body')).toBeNull()
    expect(host.querySelector('[data-testid="legend-groups-count"]')).not.toBeNull()
  })

  it('with a run, lists the lens in that room where the list’s own box holds one whole row', () => {
    laidOut(24, 24)
    showUnder('12,12,352,354', 'teams', TEAMS)
    expect(lines()).toHaveLength(3)
    expect(host.querySelector('[data-testid="legend-groups-count"]')).toBeNull()
  })

  /** The lens Teams with a run: under the groups, how often work crossed between teams, and a line for each pair. */
  const CROSSED = 'Work crossed between teams 585 times in this run and waited 1,020 days in all.'
  const PAIR = 'Platform to Security: 548 times, of them 25 came back, waits 1.8 days'
  const HANDOFFS: LensReading = { ...TEAMS, says: [CROSSED], found: [{ say: PAIR }] }
  /** The two as the count's name ends with them: joined by "; ", the sentence without its full stop. */
  const NAMED = `${CROSSED.slice(0, -1)}; ${PAIR}`

  it('with a run, the count names what the lens says under its groups where the list is not drawn (beside Simulate’s card at 1280 by 720)', () => {
    laidOut(18, 24)
    showUnder('12,12,352,354', 'teams', HANDOFFS)
    expect(card().style.getPropertyValue('--legend-room')).toBe('92px')
    expect(host.querySelector('.factory-legend__body')).toBeNull()
    const named = host.querySelector('[data-testid="legend-groups-count"]')!.getAttribute('aria-label')!
    expect(named.endsWith(`; ${NAMED}`)).toBe(true)
  })

  it('with a run, the list holds what the lens says under its groups where it has its room (beside Simulate’s card at 1600 by 1000)', () => {
    laidOut(284, 24)
    showUnder('12,12,352,74', 'teams', HANDOFFS)
    expect(card().style.getPropertyValue('--legend-room')).toBe('372px')
    expect(lines()).toHaveLength(3)
    expect(all('.factory-legend__says').map((el) => el.textContent)).toEqual([CROSSED])
    expect(all('.factory-legend__found').map((el) => el.textContent)).toEqual([PAIR])
    expect(host.querySelector('[data-testid="legend-groups-count"]')).toBeNull()
  })

  /** The list as a browser lays it out: its own box, and each row under the one before (a group's line of 24 px, a sentence of 32). */
  function laidRows(box: number): void {
    const ROWS = '.factory-legend__line, .factory-legend__says, .factory-legend__found'
    const tall = (row: Element): number => (row.classList.contains('factory-legend__line') ? 24 : 32)
    vi.spyOn(Element.prototype, 'clientHeight', 'get').mockImplementation(function (this: Element) {
      return this.classList.contains('factory-legend__body') ? box : 0
    })
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
      return this.matches(ROWS) ? tall(this) : 0
    })
    vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockImplementation(function (this: HTMLElement) {
      const rows = [...(this.closest('.factory-legend__body')?.querySelectorAll(ROWS) ?? [])]
      return rows.slice(0, Math.max(0, rows.indexOf(this))).reduce((sum, row) => sum + tall(row), 0)
    })
  }
  const SIX: LensReading = { ...HANDOFFS, groups: [...TEAMS.groups, group('team:data', 'Data', '#f5a524', 2), group('team:ops', 'Operations', '#12b5a6', 2), group('none', 'No team yet', null, 7)] }

  // `height`: the list's height (null: no list is drawn; '': the card's own, every row whole).
  it.each<[string, number, string | null, LensReading]>([
    ['three groups', 18, null, HANDOFFS],
    ['three groups', 64, '48px', HANDOFFS],
    ['three groups', 92, '72px', HANDOFFS],
    ['three groups', 120, '104px', HANDOFFS],
    ['three groups', 135, '', HANDOFFS],
    ['three groups', 372, '', HANDOFFS],
    ['six groups', 18, null, SIX],
    ['six groups', 64, '48px', SIX],
    ['six groups', 92, '72px', SIX],
    ['six groups', 120, '120px', SIX],
    ['six groups', 372, '', SIX],
  ])('with a run, %s and two sentences in %i px: the list ends with a whole row, and the count stands with every line unless all are in sight', (_name, box, height, reading) => {
    laidRows(box)
    showUnder('12,12,352,74', 'teams', reading)
    const list = host.querySelector<HTMLElement>('.factory-legend__body')
    expect(list === null ? null : list.style.maxHeight).toBe(height)
    const named = host.querySelector('[data-testid="legend-groups-count"]')?.getAttribute('aria-label')
    expect(named === undefined ? null : named!.endsWith(`; ${NAMED}`)).toBe(height === '' ? null : true)
  })

  it('where the card keeps its title’s line alone for want of room, the count stands on it with every line of the lens', () => {
    showUnder(TALL, 'teams', HANDOFFS)
    expect(card().hasAttribute('data-tight')).toBe(true)
    expect(host.querySelector('[data-testid="legend-groups-count"]')!.getAttribute('aria-label')!.endsWith(`; ${NAMED}`)).toBe(true)
  })

  it('is whole again, without a press, the moment the room is back', async () => {
    showUnder(TALL, 'memory', MEMORY)
    expect(lines()).toHaveLength(0)
    // The view's card is folded: the same element, shorter. The card measures when something on the stage comes or goes.
    await act(async () => {
      host.querySelector<HTMLElement>('[data-testid="stage-card"]')!.dataset.box = '12,12,352,60'
      host.append(document.createElement('i'))
      await new Promise((done) => setTimeout(done, 400))
    })
    expect(card().hasAttribute('data-tight')).toBe(false)
    expect(lines()).toHaveLength(3)
    expect(kinds().length).toBeGreaterThan(0)
    expect(fold()!.hasAttribute('aria-disabled')).toBe(false)
    host.querySelector('i')?.remove()
  })

  it('keeps what the person folded: with room again the card is still the title’s line, and the mark unfolds it', async () => {
    showUnder(LOWER, 'memory', MEMORY)
    click(fold()!)
    expect(card().hasAttribute('data-folded')).toBe(true)
    await act(async () => {
      host.querySelector<HTMLElement>('[data-testid="stage-card"]')!.dataset.box = TALL
      host.append(document.createElement('i'))
      await new Promise((done) => setTimeout(done, 400))
    })
    expect(fold()!.getAttribute('aria-disabled')).toBe('true')
    await act(async () => {
      host.querySelector<HTMLElement>('[data-testid="stage-card"]')!.dataset.box = LOWER
      host.append(document.createElement('i'))
      await new Promise((done) => setTimeout(done, 400))
    })
    expect(card().hasAttribute('data-folded')).toBe(true)
    expect(fold()!.hasAttribute('aria-disabled')).toBe(false)
    expect(fold()!.getAttribute('aria-label')).toBe('Show the whole legend')
    click(fold()!)
    expect(lines()).toHaveLength(3)
    for (const el of host.querySelectorAll('i')) el.remove()
  })
})

describe('the legend card: the title’s menu', () => {
  const ran: string[] = []
  const ids = [...LENSES.map((lens) => `factory.lens.${lens.id}`), 'factory.lens.next']

  function register(): void {
    const defs: CommandDef[] = [
      ...LENSES.map(
        (lens): CommandDef => ({
          id: `factory.lens.${lens.id}`,
          title: `${SHAPES_SHOW}: ${lens.name}`,
          group: 'Factory',
          run: () => {
            ran.push(lens.id)
            useUI.getState().setLens(lens.id)
          },
          enabled: () => !lens.needsRun || useRun.getState().run !== null,
          checked: () => useUI.getState().lens[useUI.getState().factoryView] === lens.id,
          meta: { unavailable: () => (lens.needsRun && useRun.getState().run === null ? 'This is read from a run. Play the scenario first (P)' : undefined) },
        }),
      ),
      { id: 'factory.lens.next', title: `${SHAPES_SHOW}: the next one`, group: 'Factory', keys: ['9'], run: () => void ran.push('next') },
    ]
    registerCommands(splitDefs(defs))
  }

  function open(): void {
    // A click that no pointer made is the keyboard's: the menu opens on its first row.
    act(() => title().click())
  }

  beforeAll(() => {
    // jsdom lays nothing out and has no scrolling: the kit's menu brings the row in hand into view.
    if (typeof Element.prototype.scrollIntoView !== 'function') Element.prototype.scrollIntoView = () => {}
  })

  afterEach(() => {
    act(() => unregisterCommands(ids))
    ran.length = 0
    act(() => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
  })

  it('lists the lenses in their order, the one in use ticked, and last the command that steps through them with its key', () => {
    register()
    show('memory', MEMORY)
    open()
    const rows = menuRows()
    const label = (row: HTMLElement) => row.querySelector('.k-menu__label')?.textContent
    expect(rows.slice(0, LENSES.length).map(label)).toEqual(LENSES.map((lens) => lens.name))
    expect(rows.slice(0, LENSES.length).map((row) => row.getAttribute('role'))).toEqual(LENSES.map(() => 'menuitemcheckbox'))
    expect(rows.filter((row) => row.getAttribute('aria-checked') === 'true').map(label)).toEqual(['Memory and context'])
    expect(rows).toHaveLength(LENSES.length + 1)
    expect(label(rows[LENSES.length])).toBe('The next one')
    expect(rows[LENSES.length].querySelector('.k-menu__kbd')?.textContent).toBe('9')
  })

  it('greys a lens whose command cannot run, with the command’s reason, and not once a run is on the stage', () => {
    register()
    show('memory', MEMORY)
    open()
    const off = menuRows().filter((row) => row.getAttribute('aria-disabled') === 'true')
    expect(off.map((row) => row.querySelector('.k-menu__desc')?.textContent)).toEqual(Array(5).fill('This is read from a run. Play the scenario first (P)'))
    expect(off.map((row) => row.querySelector('.k-menu__label')?.textContent)).toEqual(['Waiting', 'How busy', 'Cost', 'Time', 'Outcomes'])
    act(() => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))

    const doc = kindsDoc()
    show('memory', MEMORY, { run: simulate(readFactory(doc), scenario()), doc })
    open()
    expect(menuRows().filter((row) => row.getAttribute('aria-disabled') === 'true')).toHaveLength(0)
  })

  it('runs the lens’s command when a row is chosen, and the legend follows', () => {
    register()
    show('memory', MEMORY)
    open()
    given.reading = null
    click(menuRows()[6])
    expect(ran).toEqual(['people'])
    expect(useUI.getState().lens.build).toBe('people')
    expect(title().textContent).toBe(`${SHAPES_SHOW}: People`)
    open()
    click(menuRows()[LENSES.length])
    expect(ran).toEqual(['people', 'next'])
  })

  it('sets the lens itself where no such command exists, and then lists the lenses only', () => {
    show('memory', MEMORY)
    open()
    expect(menuRows()).toHaveLength(LENSES.length)
    expect(menuRows().filter((row) => row.getAttribute('aria-disabled') === 'true')).toHaveLength(0)
    given.reading = null
    click(menuRows()[1])
    expect(useUI.getState().lens.build).toBe('setup')
    expect(title().textContent).toBe(`${SHAPES_SHOW}: Numbers`)
  })
})
