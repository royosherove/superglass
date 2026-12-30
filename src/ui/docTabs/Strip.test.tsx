// @vitest-environment jsdom
import { act, Profiler } from 'react'
import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { splitDefs } from '../../commands/meta'
import { registerCommands, runCommand, unregisterCommands } from '../../commands/registry'
import { MAX_TABS } from '../../docTabs/tabs'
import { closeLabel, KEPT, LIST, PINNED, STRIP_NAME, TAB_MENU, tabsCounted, TITLE, WHY_NOT } from '../../docTabs/words'
import { useRun } from '../../factory'
import { tabSaid } from '../../flags/words'
import { shutdownPersistence } from '../../persistence'
import { removeRecent } from '../../persistence/recent'
import { RECENT_KEY } from '../../persistence/storage'
import { diagram, edit, recordToasts } from '../../persistence/testing/app'
import { useDoc } from '../../store/docStore'
import { clearFlag, clearFlags, flagsOf, noteOutsideChange } from '../../store/flags'
import { useUI } from '../../store/uiStore'
import { holderAnswers } from '../../scene/overlay/menuByKey'
import { listenWhileFlagged } from '../flags/listen'
import { docTabCommands, TABS } from './commands'
import { landNext } from './openTabs'
import { goToPlace, openPlaceOf } from './placeTabs'
import { useDocTabs } from './store'
import { DocTabs, ofKept } from './Strip'
import { bringToFront } from './swap'
import { fillTheStrip, freshPage, keyOf, open, openChanged, placeKey, settled, shapeWithDiagram, tabNames, walksEnded } from './testkit'

vi.mock('../../samples', async () => (await import('../../persistence/testing/app')).fakeSamplesModule())
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let host: HTMLDivElement
let root: Root
const ids = docTabCommands().map((command) => command.id)

const strip = () => host.querySelector('.doc-tabs')
const tabs = () => [...host.querySelectorAll<HTMLButtonElement>('[role="tab"]')]
const crosses = () => [...host.querySelectorAll<HTMLButtonElement>('.doc-tabs__close')]
const plus = () => host.querySelector<HTMLButtonElement>('.doc-tabs__new')
const names = () => tabs().map((tab) => `${tab.textContent}${tab.getAttribute('aria-selected') === 'true' ? '*' : ''}`)
const marks = () => tabs().map((tab) => tab.querySelector('.doc-tabs__dot')?.getAttribute('data-mark') ?? 'none')
/** A press of the pointer as the browser sends it: down, then the click, unless the press was refused. */
function pressOn(target: Element): { tookFocus: boolean } {
  const down = new MouseEvent('mousedown', { bubbles: true, cancelable: true })
  target.dispatchEvent(down)
  target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
  return { tookFocus: !down.defaultPrevented }
}
const key = (target: Element, name: string, repeat = false) => target.dispatchEvent(new KeyboardEvent('keydown', { key: name, repeat, bubbles: true, cancelable: true }))
/** Where each tab's diagram is kept, as a screen reader is given it: the second line of the tab's tooltip. */
const keptWhere = () => tabs().map((tab) => tab.getAttribute('aria-description'))
/** A person's act and the switch it asks for, drawn; where the act pressed a tab, once the walk of that press has answered. */
const doing = async (what: () => void) => {
  await act(async () => {
    what()
    await settled()
    await settled()
    await walksEnded()
  })
}

beforeEach(() => {
  freshPage()
  registerCommands(splitDefs(docTabCommands()))
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
  act(() => root.render(<DocTabs />))
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  unregisterCommands(ids)
  shutdownPersistence()
})

describe('the strip of open diagrams', () => {
  it('stands with one diagram open too: its one tab, in front, and “+”', async () => {
    await doing(() => void open(diagram('Plan')))
    expect(names()).toEqual(['Plan*'])
    expect(plus()?.getAttribute('aria-label')).toBe(TITLE.new)
  })

  it('gives the only tab no cross: the last tab never closes', async () => {
    await doing(() => void open(diagram('Plan')))
    expect(crosses()).toEqual([])
  })

  it('is a list of tabs named “Open diagrams”, one for each open diagram, the tab in front marked', async () => {
    await doing(() => {
      openChanged('Mine')
      open(diagram('Example'))
    })
    expect(strip()?.getAttribute('aria-label')).toBe(STRIP_NAME)
    expect(strip()?.getAttribute('role')).toBe('tablist')
    expect(names()).toEqual(['Mine', 'Example*'])
  })

  it('keeps the tab that is left when the other closes, without its cross', async () => {
    await doing(() => {
      openChanged('Mine')
      open(diagram('Example'))
    })
    await doing(() => void pressOn(crosses()[1]))
    expect(names()).toEqual(['Mine*'])
    expect(crosses()).toEqual([])
  })

  it('marks a diagram with changes that are not saved by a dot, and one kept in the page’s memory alone by the warning dot', async () => {
    let mine = ''
    await doing(() => {
      mine = openChanged('Mine').id
      open(diagram('Example'))
    })
    expect(marks()).toEqual(['changes', 'none'])
    await doing(() => removeRecent(mine))
    expect(marks()).toEqual(['pageOnly', 'none'])
    await doing(() => void edit())
    expect(marks()).toEqual(['pageOnly', 'changes'])
  })

  it('gives a diagram with nothing drawn no dot and no word of keeping, in front as behind: a name and a layer are not kept', async () => {
    await doing(() => {
      openChanged('Mine')
      runCommand(TABS.new)
    })
    await doing(() => {
      useDoc.getState().renameDocument('Layers only')
      useDoc.getState().addLayer()
    })
    expect(useDoc.getState().dirty).toBe(true)
    expect(names()).toEqual(['Mine', 'Layers only*'])
    expect(marks()).toEqual(['changes', 'none'])
    expect(keptWhere()).toEqual([KEPT.onList, KEPT.noChanges])
    await doing(() => void pressOn(tabs()[0]))
    expect(marks()).toEqual(['changes', 'none'])
    expect(keptWhere()).toEqual([KEPT.inFront, KEPT.noChanges])
  })

  it('gives such a diagram the dot with its first shape', async () => {
    await doing(() => {
      openChanged('Mine')
      runCommand(TABS.new)
    })
    expect(marks()).toEqual(['changes', 'none'])
    await doing(() => void edit())
    expect(marks()).toEqual(['changes', 'changes'])
    expect(keptWhere()).toEqual([KEPT.onList, KEPT.inFront])
  })

  it('numbers tabs of one name, on the strip alone', async () => {
    await doing(() => {
      open(diagram('Plan'))
      edit()
      open(diagram('Plan'))
    })
    expect(names()).toEqual(['Plan', 'Plan 2*'])
    expect(useDoc.getState().doc.name).toBe('Plan')
  })

  it('goes to a tab at a press that never takes the keyboard from the stage', async () => {
    await doing(() => {
      openChanged('Mine')
      open(diagram('Example'))
    })
    let pressed = { tookFocus: true }
    await doing(() => {
      pressed = pressOn(tabs()[0])
    })
    expect(names()).toEqual(['Mine*', 'Example'])
    expect(pressed.tookFocus).toBe(false)
    expect(pressOn(crosses()[1]).tookFocus).toBe(false)
    expect(plus() && pressOn(plus() as Element).tookFocus).toBe(false)
  })

  it('is one Tab stop: the tab in front; the crosses and “+” are reached by the arrows and the pointer', async () => {
    await doing(() => {
      openChanged('Mine')
      open(diagram('Example'))
    })
    const stops = [...host.querySelectorAll<HTMLElement>('button')].filter((button) => button.tabIndex === 0)
    expect(stops).toEqual([tabs()[1]])
  })

  it('moves by Left and Right, showing the tab it moves to, and reaches “+” after the last', async () => {
    await doing(() => {
      openChanged('Mine')
      open(diagram('Example'))
    })
    tabs()[1].focus()
    await doing(() => void key(tabs()[1], 'ArrowLeft'))
    expect(names()).toEqual(['Mine*', 'Example'])
    expect(document.activeElement).toBe(tabs()[0])
    await doing(() => void key(tabs()[0], 'ArrowRight'))
    await doing(() => void key(tabs()[1], 'ArrowRight'))
    expect(document.activeElement).toBe(plus())
    expect(names()).toEqual(['Mine', 'Example*'])
  })

  it('closes the tab the keyboard is on with Delete, and the keyboard goes to the tab in front', async () => {
    await doing(() => {
      openChanged('Mine')
      open(diagram('Example'))
      edit()
      open(diagram('Third'))
    })
    tabs()[2].focus()
    await doing(() => void key(tabs()[2], 'Delete'))
    expect(names()).toEqual(['Mine', 'Example*'])
    expect(document.activeElement).toBe(tabs()[1])
  })

  it('closes one tab at one press of Delete: what the keyboard repeats of a key that is held closes no second', async () => {
    await doing(() => {
      openChanged('Mine')
      open(diagram('Example'))
      edit()
      open(diagram('Third'))
    })
    tabs()[2].focus()
    await doing(() => void key(tabs()[2], 'Delete'))
    await doing(() => void key(tabs()[1], 'Delete', true))
    expect(names()).toEqual(['Mine', 'Example*'])
  })

  it('keeps the same hand’s next Delete from the stage once Delete has closed the last tab but one', async () => {
    const stageHeard: string[] = []
    const hear = (event: KeyboardEvent) => stageHeard.push(`${event.key}${event.repeat ? ' held' : ''}`)
    window.addEventListener('keydown', hear)
    await doing(() => {
      openChanged('Mine')
      open(diagram('Example'))
    })
    tabs()[1].focus()
    await doing(() => void key(tabs()[1], 'Delete'))
    expect(names()).toEqual(['Mine*'])
    stageHeard.length = 0
    key(document.body, 'Delete', true)
    key(document.body, 'Delete')
    expect(stageHeard).toEqual([])
    // Any other key is a person's own, and so is the Delete after it.
    key(document.body, 'ArrowLeft')
    key(document.body, 'Delete')
    expect(stageHeard).toEqual(['ArrowLeft', 'Delete'])
    window.removeEventListener('keydown', hear)
  })

  it('closes a tab at a middle click', async () => {
    await doing(() => {
      openChanged('Mine')
      open(diagram('Example'))
    })
    await doing(() => void tabs()[0].dispatchEvent(new MouseEvent('auxclick', { bubbles: true, button: 1 })))
    expect(tabNames()).toEqual(['Example*'])
  })

  it('has “+” after the last tab, which makes a tab, and is greyed and says why at a press when no more can be made', async () => {
    await doing(() => {
      openChanged('Mine')
      open(diagram('Example'))
    })
    expect(plus()?.getAttribute('aria-label')).toBe(TITLE.new)
    await doing(() => void pressOn(plus() as Element))
    expect(names()).toEqual(['Mine', 'Example', 'Untitled diagram*'])
    for (let made = 3; made < MAX_TABS; made++) await doing(() => void pressOn(plus() as Element))
    expect(tabs()).toHaveLength(MAX_TABS)
    expect(plus()?.getAttribute('aria-disabled')).toBe('true')
    await doing(() => void pressOn(plus() as Element))
    expect(tabs()).toHaveLength(MAX_TABS)
    expect(useUI.getState().toasts.map((toast) => toast.message)).toEqual([`${WHY_NOT.full}.`])
  })

  it('names each cross by the diagram it closes', async () => {
    await doing(() => {
      openChanged('Mine')
      open(diagram('Example'))
    })
    expect(crosses().map((cross) => cross.getAttribute('aria-label'))).toEqual(['Close “Mine”', 'Close “Example”'])
  })
})

/** A tab at its narrowest, and the room of the row, as the row's stand-in for a layout has them. */
const TAB_WIDTH = 92
const ROW_WIDTH = 920

/** The row of tabs measures as a browser lays it: every tab at its narrowest, in a row `ROW_WIDTH` wide without the list's button. */
function laidOut(): void {
  const isRow = (el: Element): boolean => el.classList.contains('doc-tabs__row')
  const listStands = (): boolean => host.querySelector('.doc-tabs__list') !== null
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) {
    return this.classList.contains('doc-tabs__list') ? 28 : 0
  })
  vi.spyOn(Element.prototype, 'clientWidth', 'get').mockImplementation(function (this: Element) {
    return isRow(this) ? ROW_WIDTH - (listStands() ? 28 : 0) : 0
  })
  vi.spyOn(Element.prototype, 'scrollWidth', 'get').mockImplementation(function (this: Element) {
    return isRow(this) ? Math.max(this.clientWidth, this.children.length * TAB_WIDTH) : 0
  })
}

describe('a strip with more tabs than its row shows', () => {
  const row = () => host.querySelector<HTMLElement>('.doc-tabs__row')!
  const listButton = () => host.querySelector<HTMLButtonElement>('.doc-tabs__list')
  const field = () => document.querySelector<HTMLInputElement>('.doc-tabs-list input')!
  const rows = () => [...document.querySelectorAll<HTMLElement>('.doc-tabs-list [role="option"]')]
  const inHand = () => rows().find((one) => one.getAttribute('aria-selected') === 'true')?.querySelector('.doc-tabs-list__name')?.textContent
  const count = () => document.querySelector('.doc-tabs-list [role="status"]')?.textContent
  const type = (text: string) =>
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field(), text)
      field().dispatchEvent(new Event('input', { bubbles: true }))
    })
  let shownToo: string[]

  beforeEach(() => {
    laidOut()
    shownToo = []
    Element.prototype.scrollIntoView = function (this: Element) {
      if (this.classList.contains('doc-tabs__tab')) shownToo.push(this.querySelector('.doc-tabs__label')?.textContent ?? '')
    }
  })

  afterEach(() => {
    vi.restoreAllMocks()
    delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView
  })

  /** The strip with every tab taken: "Harbour" and "Mine", with changes, among tabs of untouched diagrams. */
  const everyTab = () =>
    doing(() => {
      openChanged('Harbour')
      openChanged('Mine')
      fillTheStrip()
    })

  it('is drawn once at a change that leaves the row rolled as it is, while the tabs fit and once they do not; it is drawn once more where the row begins to roll', async () => {
    const phases: string[] = []
    await act(async () => root.render(<Profiler id="strip" onRender={(_id, phase) => void phases.push(phase)}><DocTabs /></Profiler>))
    const renamedTo = (name: string): string[] => {
      phases.length = 0
      act(() => useDoc.getState().renameDocument(name))
      expect(names()).toContain(`${name}*`)
      return [...phases]
    }
    expect(renamedTo('Plan')).toEqual(['update'])

    phases.length = 0
    await everyTab()
    expect(phases).toContain('nested-update')
    expect(listButton()).not.toBeNull()
    expect(renamedTo('Depot')).toEqual(['update'])
  })

  it('has no button for a list while the tabs fit, and has it after “+” once they do not', async () => {
    await doing(() => {
      open(diagram('Plan'))
      fillTheStrip(MAX_TABS - 10)
    })
    expect(tabs()).toHaveLength(10)
    expect(listButton()).toBeNull()
    await doing(() => void pressOn(plus()!))
    expect([listButton()?.getAttribute('aria-label'), listButton()?.getAttribute('aria-expanded'), listButton()?.previousElementSibling]).toEqual([LIST.button, 'false', plus()])
    // One tab fewer: they fit once the room of the button is theirs again, and it goes.
    await doing(() => void pressOn(crosses()[0]))
    expect(tabs()).toHaveLength(10)
    expect(listButton()).toBeNull()
  })

  it('keeps “+” and that button out of the row that rolls', async () => {
    await everyTab()
    expect([plus()?.parentElement, listButton()?.parentElement].map((parent) => parent === strip())).toEqual([true, true])
    expect(row().querySelectorAll('[role="tab"]')).toHaveLength(MAX_TABS)
  })

  it('says at which ends more tabs lie, as it is rolled', async () => {
    await everyTab()
    const ends = () => [row().hasAttribute('data-before'), row().hasAttribute('data-after')]
    const rollTo = (left: number) => act(() => void ((row().scrollLeft = left), row().dispatchEvent(new Event('scroll', { bubbles: true }))))
    expect(ends()).toEqual([false, true])
    rollTo(400)
    expect(ends()).toEqual([true, true])
    rollTo(row().scrollWidth - row().clientWidth)
    expect(ends()).toEqual([true, false])
  })

  it('is rolled by the wheel, and not by one held with Ctrl or turned sideways', async () => {
    await everyTab()
    const wheel = (turned: WheelEventInit) => act(() => void tabs()[3].dispatchEvent(new WheelEvent('wheel', { bubbles: true, ...turned })))
    wheel({ deltaY: 120 })
    expect(row().scrollLeft).toBe(120)
    wheel({ deltaY: 3, deltaMode: WheelEvent.DOM_DELTA_LINE })
    expect(row().scrollLeft).toBe(120 + 96)
    wheel({ deltaY: 120, ctrlKey: true })
    wheel({ deltaX: 50, deltaY: 4 })
    expect(row().scrollLeft).toBe(120 + 96)
  })

  it('brings the tab in front into sight whichever way it came to the front: a key, an opening, a tab that closed', async () => {
    await everyTab()
    const last = `Filler ${MAX_TABS}`
    shownToo = []
    await doing(() => void bringToFront(keyOf(last)))
    expect(shownToo.at(-1)).toBe(last)
    await doing(() => void pressOn(crosses().at(-1)!))
    expect(shownToo.at(-1)).toBe(`Filler ${MAX_TABS - 1}`)
    await doing(() => void open(diagram('From the examples')))
    expect(shownToo.at(-1)).toBe('From the examples')
  })

  it('stays rolled where it is while the tab in front stays: a tab that comes behind moves nothing', async () => {
    await doing(() => {
      open(diagram('Plan'))
      fillTheStrip(1)
    })
    shownToo = []
    await doing(() => fillTheStrip())
    expect(tabs()).toHaveLength(MAX_TABS)
    expect(shownToo).toEqual([])
  })

  it('is walked by the keys to “+” and then to the button of the list, and back', async () => {
    await everyTab()
    act(() => tabs()[MAX_TABS - 1].focus())
    act(() => void key(document.activeElement!, 'ArrowRight'))
    expect(document.activeElement).toBe(plus())
    act(() => void key(document.activeElement!, 'ArrowRight'))
    expect(document.activeElement).toBe(listButton())
    act(() => void key(document.activeElement!, 'ArrowRight'))
    expect(document.activeElement).toBe(listButton())
    act(() => void key(document.activeElement!, 'ArrowLeft'))
    expect(document.activeElement).toBe(plus())
  })

  it('opens the list with the keyboard in its field, on the tab in front, and finds a tab by a part of its name: Enter goes there and the list closes', async () => {
    await everyTab()
    act(() => void pressOn(listButton()!))
    expect(document.activeElement).toBe(field())
    expect([rows().length, inHand(), count(), listButton()?.getAttribute('aria-expanded')]).toEqual([MAX_TABS, 'Mine', tabsCounted(MAX_TABS, MAX_TABS), 'true'])
    type('harb')
    expect([rows().length, inHand(), count()]).toEqual([1, 'Harbour', tabsCounted(1, MAX_TABS)])
    expect(field().getAttribute('aria-activedescendant')).toBe(rows()[0].id)
    await doing(() => void key(field(), 'Enter'))
    expect(tabNames()[0]).toBe('Harbour*')
    expect(field()).toBeNull()
  })

  it('walks its rows with Up and Down, stops at the ends, and says where no tab has the name', async () => {
    await everyTab()
    act(() => void pressOn(listButton()!))
    type('filler 1')
    const named = rows().map((one) => one.querySelector('.doc-tabs-list__name')?.textContent)
    // The names that begin so, in the strip's order, before any that only hold the words.
    expect(named.slice(0, 3)).toEqual(['Filler 10', 'Filler 11', 'Filler 12'])
    act(() => void key(field(), 'ArrowUp'))
    expect(inHand()).toBe('Filler 10')
    act(() => void key(field(), 'ArrowDown'))
    expect(inHand()).toBe('Filler 11')
    for (const _ of named) act(() => void key(field(), 'ArrowDown'))
    expect(inHand()).toBe(named.at(-1))
    type('no such name')
    expect([rows().length, count(), field().hasAttribute('aria-activedescendant')]).toEqual([0, LIST.none, false])
    await doing(() => void key(field(), 'Enter'))
    expect(field()).not.toBeNull()
  })

  it('lists the tab of a diagram inside a shape after its drawing’s, with the drawing’s name, and goes into it', async () => {
    await doing(() => {
      open(diagram('Plan'))
      const shape = shapeWithDiagram('Billing')
      placeKey(openPlaceOf(shape))
      fillTheStrip()
    })
    act(() => void pressOn(listButton()!))
    expect(rows().slice(0, 2).map((one) => one.textContent)).toEqual([`Plan${LIST.lit}`, `Inside Billing${LIST.within('Plan')}`])
    await doing(() => rows()[1].click())
    expect(useDoc.getState().doc.openDiagramId ?? null).not.toBeNull()
    act(() => void pressOn(listButton()!))
    await doing(() => rows()[0].click())
    expect(useDoc.getState().doc.openDiagramId ?? null).toBeNull()
  })
})

/** Somebody else renames these shapes of the diagram in front, as the link to the workspace lays such a change. */
function renamedOutside(ids: readonly string[]): void {
  const before = useDoc.getState().doc
  const nodes = { ...before.nodes }
  for (const id of ids) nodes[id] = { ...nodes[id], label: `${nodes[id].label} again` }
  const after = { ...before, nodes }
  noteOutsideChange(before, after, { by: 'mcp' })
  useDoc.setState((state) => ({ doc: after, revision: state.revision + 1 }))
}

describe('the tab of a diagram inside a shape', () => {
  const placeTabs = () => [...host.querySelectorAll<HTMLElement>('.doc-tabs__tab[data-place]')]
  const insideNow = () => useDoc.getState().doc.openDiagramId ?? null
  /** A shape of the drawing Plan with a diagram inside, and the tab of that diagram on the strip. */
  const billingInATab = async (): Promise<{ shape: string; key: string }> => {
    let laid = { shape: '', key: '' }
    await doing(() => void open(diagram('Plan')))
    await doing(() => {
      const shape = shapeWithDiagram('Billing')
      laid = { shape, key: placeKey(openPlaceOf(shape)) }
    })
    return laid
  }

  beforeAll(() => {
    // Reduced motion: a diagram is opened and left without the animation, so the rows need no clock.
    window.matchMedia = ((query: string) => ({ matches: true, media: query })) as unknown as typeof window.matchMedia
  })

  it('stands right of the tab of its drawing, in front as behind: the mark of such a shape, the name of the diagram and a cross', async () => {
    await billingInATab()
    expect(names()).toEqual(['Plan*', 'Inside Billing'])
    await doing(() => {
      landNext('tab')
      open(diagram('Other'))
    })
    expect(names()).toEqual(['Plan', 'Inside Billing', 'Other*'])
    const [tab] = placeTabs()
    expect(tab.querySelector('.doc-tabs__mark svg')).not.toBeNull()
    expect(tab.querySelector('.doc-tabs__dot')).toBeNull()
    expect(tab.querySelector('.doc-tabs__close')?.getAttribute('aria-label')).toBe(closeLabel('Inside Billing'))
  })

  it('is the lit one while the stage is inside its diagram, and its drawing’s tab is not; out of the diagram the light is the drawing’s again', async () => {
    const { shape } = await billingInATab()
    await doing(() => useDoc.getState().enterDiagram(shape))
    expect(names()).toEqual(['Plan', 'Inside Billing*'])
    expect([...host.querySelectorAll('.doc-tabs__tab')].map((tab) => tab.hasAttribute('data-front'))).toEqual([false, true])
    await doing(() => useDoc.getState().exitDiagram())
    expect(names()).toEqual(['Plan*', 'Inside Billing'])
  })

  it('takes the stage into its diagram at a press, and a press on the tab of its drawing takes it back to the top; neither takes the keyboard', async () => {
    const { shape } = await billingInATab()
    const inside = useDoc.getState().doc.nodes[shape].explodesTo
    let press = { tookFocus: true }
    await doing(() => {
      press = pressOn(tabs()[1])
    })
    expect([insideNow(), press.tookFocus]).toEqual([inside, false])
    await doing(() => {
      press = pressOn(tabs()[0])
    })
    expect([insideNow(), press.tookFocus, names()]).toEqual([null, false, ['Plan*', 'Inside Billing']])
  })

  it('ends at the top where the tab of its drawing is pressed while the walk to another such tab rests at the top', async () => {
    const { key } = await billingInATab()
    let other: string | undefined
    await doing(() => {
      const shape = shapeWithDiagram('Sorting')
      openPlaceOf(shape)
      other = useDoc.getState().doc.nodes[shape].explodesTo
    })
    await doing(() => void goToPlace(key))
    const came: Array<string | null> = []
    let pressed = false
    const stop = useDoc.subscribe((now, before) => {
      if (now.doc.openDiagramId !== before.doc.openDiagramId) came.push(now.doc.openDiagramId ?? null)
      if (pressed || now.doc.openDiagramId) return
      pressed = true
      queueMicrotask(() => {
        // The strip is drawn as it stands at the rest: no tab of a diagram inside a shape is lit.
        flushSync(() => undefined)
        pressOn(tabs()[0])
      })
    })
    await doing(() => void pressOn(tabs()[2]))
    stop()
    expect([pressed, insideNow(), names()]).toEqual([true, null, ['Plan*', 'Inside Billing', 'Inside Sorting']])
    expect(came).toEqual([null])
    expect(other).toBeTruthy()
  })

  it('moves nothing and says nothing at a press on the tab of its drawing while the stage is at the top and a run plays', async () => {
    await billingInATab()
    const said = recordToasts()
    useRun.setState({ playing: true })
    await doing(() => void pressOn(tabs()[0]))
    useRun.setState({ playing: false })
    said.stop()
    expect([insideNow(), names(), said.messages()]).toEqual([null, ['Plan*', 'Inside Billing'], []])
  })

  it('goes at a press on its cross and the drawing keeps the diagram; a lit one takes the stage up first', async () => {
    const { shape, key } = await billingInATab()
    await doing(() => void goToPlace(key))
    await doing(() => void pressOn(placeTabs()[0].querySelector('.doc-tabs__close')!))
    expect([names(), insideNow()]).toEqual([['Plan*'], null])
    expect(useDoc.getState().doc.nodes[shape].explodesTo).toBeTruthy()
  })

  it('goes at a press on its cross in the turn of a press on it, and the stage does not go into its diagram', async () => {
    await billingInATab()
    await doing(() => {
      pressOn(placeTabs()[0].querySelector('[role="tab"]')!)
      pressOn(placeTabs()[0].querySelector('.doc-tabs__close')!)
    })
    expect([names(), insideNow()]).toEqual([['Plan*'], null])
  })

  it('goes out of sight without a word when its shape is deleted, and stands again when Undo brings the shape back', async () => {
    const { shape } = await billingInATab()
    const said = recordToasts()
    await doing(() => useDoc.getState().removeNodes([shape]))
    expect([names(), said.messages()]).toEqual([['Plan*'], []])
    await doing(() => useDoc.getState().undo())
    expect([names(), said.messages()]).toEqual([['Plan*', 'Inside Billing'], []])
    said.stop()
  })

  it('shows the name of its diagram as it is now', async () => {
    const { shape } = await billingInATab()
    await doing(() => useDoc.getState().renameSubDiagram(useDoc.getState().doc.nodes[shape].explodesTo!, 'Ledger'))
    expect(names()).toEqual(['Plan*', 'Ledger'])
  })

  it('has the strip drawn at no step of a shape that is moved, and at each change of what the tab says: its name, its light, and its shape gone', async () => {
    const { shape } = await billingInATab()
    let draws = 0
    await act(async () => root.render(<Profiler id="strip" onRender={() => void draws++}><DocTabs /></Profiler>))
    /** How often the strip is drawn while `what` is done to the drawing. */
    const drawnIn = async (what: () => void): Promise<number> => {
      draws = 0
      await doing(what)
      return draws
    }
    useDoc.getState().begin()
    let moved = 0
    for (let step = 1; step <= 10; step++) moved += await drawnIn(() => useDoc.getState().updateNode(shape, { position: { x: step * 10, z: 0 } }))
    useDoc.getState().commit()
    expect([moved, useDoc.getState().doc.nodes[shape].position.x]).toEqual([0, 100])

    const inside = useDoc.getState().doc.nodes[shape].explodesTo!
    expect(await drawnIn(() => useDoc.getState().renameSubDiagram(inside, 'Ledger'))).toBeGreaterThan(0)
    expect(names()).toEqual(['Plan*', 'Ledger'])
    expect(await drawnIn(() => useDoc.getState().enterDiagram(shape))).toBeGreaterThan(0)
    expect(names()).toEqual(['Plan', 'Ledger*'])
    expect(await drawnIn(() => useDoc.getState().exitDiagram())).toBeGreaterThan(0)
    expect(names()).toEqual(['Plan*', 'Ledger'])
    expect(await drawnIn(() => useDoc.getState().removeNodes([shape]))).toBeGreaterThan(0)
    expect(names()).toEqual(['Plan*'])
  })

  it('leaves the strip, with no such tab, as it is drawn without any: the same markup before one is asked for and after it has gone', async () => {
    let shape = ''
    await doing(() => void open(diagram('Plan')))
    await doing(() => {
      shape = shapeWithDiagram('Billing')
    })
    const before = host.innerHTML
    expect(before).not.toContain('data-place')
    let key = ''
    await doing(() => {
      key = placeKey(openPlaceOf(shape))
    })
    expect(host.innerHTML).not.toBe(before)
    await doing(() => void pressOn(placeTabs()[0].querySelector('.doc-tabs__close')!))
    expect([key === '', host.innerHTML === before]).toEqual([false, true])
  })
})

describe('the flags on what others changed in a diagram whose tab is not in front', () => {
  beforeEach(listenWhileFlagged)

  it('stand while a diagram of the browser’s own is behind, and as it comes back to the front', async () => {
    await doing(() => void openChanged('Mine'))
    const mine = useDoc.getState().doc.id
    await doing(() => renamedOutside(['n_api', 'n_db']))
    await doing(() => void open(diagram('Example')))
    expect(tabNames()).toEqual(['Mine', 'Example*'])
    expect(flagsOf(mine)).toHaveLength(2)
    await doing(() => void pressOn(tabs()[0]))
    expect(tabNames()).toEqual(['Mine*', 'Example'])
    expect(flagsOf(mine)).toHaveLength(2)
  })
})

describe('the number of flagged changes on a tab that is not in front', () => {
  /** What each tab's plate says; '' for a tab that wears none. */
  const plates = () => tabs().map((tab) => tab.querySelector('.doc-tabs__flags')?.textContent ?? '')
  /** Where the diagram called `name` is kept, as its tab behind says it with no flag. */
  const keptOf = (name: string): string => ofKept(useDocTabs.getState().kept[keyOf(name)]).kept
  /** "Mine", with two shapes that somebody else renamed, behind "Example". */
  const flaggedBehind = async (): Promise<string> => {
    await doing(() => void openChanged('Mine'))
    const mine = useDoc.getState().doc.id
    await doing(() => renamedOutside(['n_api', 'n_db']))
    expect(plates()).toEqual([''])
    await doing(() => void open(diagram('Example')))
    return mine
  }

  it('stands on a plate after the tab’s name, which is drawn and not read out; the tab in front wears none', async () => {
    await flaggedBehind()
    expect(plates()).toEqual(['2', ''])
    const plate = tabs()[0].querySelector('.doc-tabs__flags')
    expect(plate?.previousElementSibling?.className).toBe('doc-tabs__label')
    expect(plate?.nextElementSibling).toBeNull()
    expect(plate?.getAttribute('aria-hidden')).toBe('true')
  })

  it('is said in one sentence after where the diagram is kept, to a screen reader', async () => {
    await flaggedBehind()
    expect(keptWhere()).toEqual([`${keptOf('Mine')} ${tabSaid(2)}`, KEPT.noChanges])
  })

  it('takes no press of its own: a press on the plate brings its tab to the front and leaves the keyboard where it was, and in front the tab wears no number', async () => {
    const mine = await flaggedBehind()
    let press = { tookFocus: true }
    await doing(() => void (press = pressOn(tabs()[0].querySelector('.doc-tabs__flags') as Element)))
    expect(press.tookFocus).toBe(false)
    expect(tabNames()).toEqual(['Mine*', 'Example'])
    expect(plates()).toEqual(['', ''])
    expect(flagsOf(mine)).toHaveLength(2)
  })

  it('follows the flags as they go while the tab is behind, and with none left the tab is as it is without flags', async () => {
    const mine = await flaggedBehind()
    await doing(() => clearFlag(mine, [flagsOf(mine)[0].key]))
    expect(plates()).toEqual(['1', ''])
    expect(keptWhere()[0]).toBe(`${keptOf('Mine')} ${tabSaid(1)}`)
    await doing(() => void clearFlags(mine))
    expect(plates()).toEqual(['', ''])
    expect(keptWhere()[0]).toBe(keptOf('Mine'))
    expect(names()).toEqual(['Mine', 'Example*'])
  })

  it('says “99+” on the plate beyond 99 flags, and the whole number in the sentence', async () => {
    const big = diagram('Big')
    const ids = Array.from({ length: 120 }, (_, at) => `n_${at}`)
    big.nodes = Object.fromEntries(ids.map((id) => [id, { ...big.nodes.n_api, id }]))
    big.edges = {}
    await doing(() => {
      open(big)
      edit()
    })
    await doing(() => renamedOutside(ids))
    await doing(() => void open(diagram('Example')))
    expect(plates()).toEqual(['99+', ''])
    expect(keptWhere()[0]).toBe(`${keptOf('Big')} ${tabSaid(120)}`)
  })
})

describe('a right click on a tab', () => {
  const menuRows = () => [...document.querySelectorAll<HTMLElement>('[role="menu"] [data-menu-command]')]
  const rowOf = (command: string) => menuRows().find((row) => row.getAttribute('data-menu-command') === command)
  /** The right button's event as the browser sends it; says whether the app took it from the browser. */
  const rightClick = (target: Element): boolean => {
    const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 40, clientY: 12 })
    act(() => void target.dispatchEvent(event))
    return event.defaultPrevented
  }
  const three = async () => {
    await doing(() => void open(diagram('First')))
    for (const name of ['Plan', 'Costs', 'Roadmap']) {
      await doing(() => {
        useDocTabs.setState({ next: 'tab' })
        open(diagram(name))
      })
    }
    expect(names()).toEqual(['First', 'Plan', 'Costs', 'Roadmap*'])
  }

  it('opens the menu of that tab in place of the browser’s, on its name and on its cross alike, and the tab in front stays in front', async () => {
    await three()
    expect(rightClick(tabs()[1])).toBe(true)
    expect(menuRows().map((row) => row.getAttribute('data-menu-command'))).toEqual([TABS.new, TABS.duplicate, TABS.pin, TABS.close, TABS.closeOthers, TABS.closeRight])
    expect(document.querySelector('[role="menu"]')?.getAttribute('aria-label')).toBe(TAB_MENU.name)
    expect(names()).toEqual(['First', 'Plan', 'Costs', 'Roadmap*'])
    expect(rightClick(crosses()[2])).toBe(true)
    await doing(() => rowOf(TABS.closeRight)?.click())
    expect(names()).toEqual(['First', 'Plan', 'Costs*'])
  })

  it('closes the tab it was opened on by its row “Close”, and the menu has gone', async () => {
    await three()
    rightClick(tabs()[1])
    await doing(() => rowOf(TABS.close)?.click())
    expect(names()).toEqual(['First', 'Costs', 'Roadmap*'])
    expect(menuRows()).toEqual([])
  })

  it('is the browser’s own on “+” and on the strip’s empty room: no menu of the app opens there', async () => {
    await three()
    expect(rightClick(plus()!)).toBe(false)
    expect(rightClick(strip()!)).toBe(false)
    expect(menuRows()).toEqual([])
  })

  it('opens by the keys of the stage’s right-click menu for the tab that has the keyboard: the tab answers the question that those keys ask first', async () => {
    await three()
    act(() => tabs()[3].focus())
    let answered = false
    act(() => {
      answered = holderAnswers(document.activeElement)
    })
    expect(answered).toBe(true)
    await doing(() => rowOf(TABS.closeOthers)?.click())
    expect(names()).toEqual(['Roadmap*'])
  })

  it('gives the keyboard back to the tab whose menu the keys opened once Escape closes it, also where the strip drew that tab anew while the menu stood open; a row that pins the tab leaves the keyboard on it', async () => {
    await three()
    const menu = () => document.querySelector<HTMLElement>('[role="menu"]')
    act(() => tabs()[3].focus())
    act(() => void holderAnswers(document.activeElement))
    expect(document.activeElement).toBe(menu())
    // The diagram in front gets its first change: its tab is drawn anew, with the dot.
    await doing(() => void edit())
    expect(marks()).toEqual(['none', 'none', 'none', 'changes'])
    act(() => void key(menu()!, 'Escape'))
    expect(menu()).toBeNull()
    expect(document.activeElement).toBe(tabs()[3])
    act(() => void holderAnswers(document.activeElement))
    await doing(() => rowOf(TABS.pin)?.click())
    expect(names()).toEqual(['Roadmap*', 'First', 'Plan', 'Costs'])
    expect(document.activeElement).toBe(tabs()[0])
  })

  it('greys the rows that close on the only tab, each with its reason', () => {
    rightClick(tabs()[0])
    for (const command of [TABS.close, TABS.closeOthers, TABS.closeRight]) {
      expect(rowOf(command)?.getAttribute('aria-disabled'), command).toBe('true')
      expect(rowOf(command)?.textContent, command).toContain(WHY_NOT.oneTab)
    }
    expect(rowOf(TABS.new)?.getAttribute('aria-disabled')).toBeNull()
  })
})

describe('a pinned tab', () => {
  const pinSigns = () => tabs().map((tab) => tab.querySelector('.doc-tabs__pin') !== null)
  const boxes = () => [...host.querySelectorAll<HTMLElement>('.doc-tabs__tab')]
  const two = async () => {
    await doing(() => void open(diagram('First')))
    await doing(() => {
      useDocTabs.setState({ next: 'tab' })
      openChanged('Plan')
    })
    expect(names()).toEqual(['First', 'Plan*'])
  }

  it('stands first with the sign of a pin before its name and no cross, keeps its dot of changes, and says “Pinned.” after where its diagram is kept', async () => {
    await two()
    await doing(() => void runCommand(TABS.pin))
    expect(names()).toEqual(['Plan*', 'First'])
    expect(pinSigns()).toEqual([true, false])
    expect(boxes().map((box) => box.getAttribute('data-pinned'))).toEqual(['true', null])
    expect(boxes().map((box) => box.querySelector('.doc-tabs__close') !== null)).toEqual([false, true])
    expect(marks()).toEqual(['changes', 'none'])
    expect(keptWhere()).toEqual([`${KEPT.inFront} ${PINNED}`, KEPT.noChanges])
    // The sign is drawn, not read out: the tab's sentence says it.
    expect(tabs()[0].querySelector('.doc-tabs__pin')?.getAttribute('aria-hidden')).toBe('true')
  })

  it('closes as any tab does by a middle click and by Delete on the strip, and has its cross again once it is let go', async () => {
    await two()
    await doing(() => void runCommand(TABS.pin))
    await doing(() => void runCommand(TABS.unpin))
    expect(crosses()).toHaveLength(2)
    await doing(() => void runCommand(TABS.pin))
    await doing(() => void tabs()[0].dispatchEvent(new MouseEvent('auxclick', { bubbles: true, cancelable: true, button: 1 })))
    expect(names()).toEqual(['First*'])
  })
})

describe('what a drawing of the strip reads of the browser’s storage', () => {
  it('is the list of recent diagrams once for all its tabs, however many there are', async () => {
    /** How often the list is read as the strip with `count` changed diagrams behind the one in front is drawn. */
    const readsWith = async (count: number): Promise<number> => {
      await doing(() => {
        for (let at = tabs().length; at <= count; at++) openChanged(`Plan ${at}`)
      })
      expect(marks().filter((mark) => mark === 'changes').length).toBeGreaterThanOrEqual(count - 1)
      const read = vi.spyOn(Storage.prototype, 'getItem')
      act(() => root.render(<DocTabs key={count} />))
      const reads = read.mock.calls.filter(([key]) => key === RECENT_KEY).length
      read.mockRestore()
      return reads
    }
    const few = await readsWith(3)
    expect(few).toBeGreaterThan(0)
    expect(await readsWith(40)).toBe(few)
  })
})
