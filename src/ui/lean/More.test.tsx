// @vitest-environment jsdom
import { act } from 'react'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { shapeThemes } from '../../art'
import { registerAllCommands } from '../../commands/defs'
import { resetApp } from '../../commands/defs/testkit'
import { getCommand, isEnabled } from '../../commands/registry'
import { toast } from '../../commands/context'
import { useRun } from '../../factory/runStore'
import { AT_THE_RIGHT, MORE, MORE_ROWS, moreOf, SAID_EARLIER, scenarioIs, THE_RECORD } from '../../factory/words/leanLines'
import { shapeThemeOf } from '../../model/themes'
import { dockOnScreen } from '../../scene/stageRoom/fixedOnPage'
import { useDoc } from '../../store/docStore'
import { startShell } from '../../store/shellChoice'
import { useUI } from '../../store/uiStore'
import { placeInPage, takeOutOfPage } from '../agent/testing/panelDom'
import { asWhereNoFolderCame, folderHasCome } from '../chrome/leanStands'
import { leanGivesDocksBack } from '../factory/leanDocks'
import { SHAPES_SHOW } from '../factory/shellWords'
import { registerFactoryView } from '../factory/slots'
import type { MenuItem } from '../kit'
import { ROADMAP_BUTTON } from '../roadmap/words'
import { leanGivesSidePanelBack } from '../sidePanel/away'
import { Toasts } from '../Toasts'
import { startHearer, useSaid } from './hearer'
import { NOTHING_SAID } from './lineSays'
import { moreList } from './moreRows'
import { PlaceLine } from './PlaceLine'

/*
 * The end of the simple UI's (UI-v2's) place line in a page without layout: "More" with the list it opens, and
 * nothing before it; and when "Said earlier" is a row of the list and when a button of the line. The registry,
 * the stores, the hearer and the pop-ups' part (which holds "Show recent messages") are the app's own.
 */

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let page: { host: HTMLDivElement; root: Root }
let takeBack: (() => void)[] = []
const end = () => page.host.querySelector<HTMLElement>('.lean-place__end')!
const more = () => end().querySelector<HTMLButtonElement>('[data-testid="lean-more"] button')!
const earlier = () => page.host.querySelector<HTMLButtonElement>('[data-testid="lean-said-earlier"]')
const menu = () => document.querySelector<HTMLElement>('.k-menu')
const rowsInPage = () => [...(menu()?.querySelectorAll<HTMLElement>('.k-menu__item') ?? [])]
const press = (on: Element) => act(() => void on.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 })))
const turn = () => act(() => new Promise<void>((resolve) => queueMicrotask(resolve)))
/** The rows of a list that a press can choose, by their words. */
const worded = (items: MenuItem[]): string[] => items.flatMap((item) => (item.type === 'separator' || item.type === 'label' ? [] : [item.label]))
/** The rows of a list that a press can choose. */
const pressable = (items: MenuItem[]) => items.flatMap((item) => (item.type === 'separator' || item.type === 'label' ? [] : [item]))
const rowOf = (items: MenuItem[], command: string) => items.flatMap((item) => (item.type === 'separator' || item.type === 'label' ? [] : [item])).find((item) => item.command === command)
const drawLine = () =>
  act(() =>
    page.root.render(
      <>
        <PlaceLine />
        <Toasts />
      </>,
    ),
  )

beforeEach(() => {
  resetApp()
  registerAllCommands()
  useUI.setState({ appMode: 'factory', factoryView: 'build', showUI: true, buildOnly: false, dialog: null })
  useRun.setState({ run: null, status: 'none' })
  startShell('lean')
  startHearer()
  folderHasCome()
  Element.prototype.scrollIntoView = () => {}
  page = placeInPage()
})

afterEach(() => {
  act(() => useSaid.setState({ open: false }))
  takeOutOfPage(page)
  for (const back of takeBack) back()
  takeBack = []
  Reflect.deleteProperty(Element.prototype, 'scrollIntoView')
  // No later case meets the simple UI: the classic UI is in use, no folder has come, nothing is kept.
  startShell(null)
  asWhereNoFolderCame()
  leanGivesSidePanelBack()
  leanGivesDocksBack()
  useRun.setState({ run: null, status: 'none' })
  for (const one of useUI.getState().toasts) useUI.getState().dismissToast(one.id)
  useSaid.setState({ said: NOTHING_SAID, open: false, delivered: 0 })
})

describe('“More”, which ends the place line of the simple UI', () => {
  it('wears its word; one press opens the list, named for its place, whose first group is headed “At the right” and which holds the place’s rows in their order; a row runs its command once the list has closed; a grey row says why under its words, and the next row that is grey for the same reason says it at a rest', () => {
    drawLine()
    expect([more().textContent, more().getAttribute('aria-haspopup'), menu()]).toEqual([MORE, 'menu', null])
    press(more())
    expect([...menu()!.querySelectorAll('.k-menu__heading')].map((heading) => heading.textContent)).toEqual([moreOf('Build'), AT_THE_RIGHT])
    // Build's own page of findings is its view's command, which no file has brought here: its row is not in the list.
    const BUILD = [MORE_ROWS.layers, MORE_ROWS.properties, scenarioIs('A working day'), MORE_ROWS.teams, MORE_ROWS.notes, MORE_ROWS.grid, MORE_ROWS.basic, SHAPES_SHOW, MORE_ROWS.iconSet, 'Help for Build']
    expect(rowsInPage().map((row) => row.querySelector('.k-menu__label')?.textContent)).toEqual(BUILD)
    expect(worded(moreList())).toEqual(BUILD)
    expect(rowsInPage()[1].querySelector('.k-menu__desc')?.textContent).toBe('With nothing pressed: the drawing’s own')
    // The last rows stand under a line of their own, which keeps them in sight.
    expect([...menu()!.querySelectorAll('.k-menu__pinned .k-menu__label, .k-menu__pinned .k-menu__desc')].map((part) => part.textContent)).toEqual([SHAPES_SHOW, MORE_ROWS.iconSet, 'Help for Build', 'A lesson, in the advanced UI'])
    const was = useUI.getState().panels.layers
    press(rowsInPage()[0])
    expect([menu(), useUI.getState().panels.layers]).toEqual([null, !was])

    // Phases, on a drawing that has no phases: the rows of its small list wait for one thing.
    act(() => useUI.setState({ factoryView: 'phases' }))
    const phases = moreList().flatMap((item) => (item.type !== 'separator' && item.type !== 'label' && item.label === MORE_ROWS.phases ? [item] : []))[0]
    const grey = (phases.submenu ?? []).flatMap((item) => (item.type !== 'separator' && item.type !== 'label' && item.disabled ? [item] : []))
    expect(grey.length).toBeGreaterThan(1)
    const reason = grey[0].description
    expect(reason).toMatch(/\w/)
    const same = grey.slice(1).filter((item) => (item as { title?: string }).title === reason)
    expect(same.length).toBeGreaterThan(0)
    for (const item of same) expect(item.description, item.label).toBeUndefined()
    // No row of any place's list is grey and says nothing.
    for (const item of grey) expect(item.description ?? (item as { title?: string }).title, item.label).toMatch(/\w/)
  })

  it('draws no door: the line’s end holds “More” alone in each of the seven places and in Basic, also where the open view has a panel under the drawing; that panel is a row of the list, and the row shows it', () => {
    takeBack.push(registerFactoryView('observe', { Dock: () => null }), registerFactoryView('phases', { Dock: () => null }))
    drawLine()
    const inTheEnd = () => [...end().querySelectorAll('button')].map((button) => button.textContent)
    for (const view of ['build', 'observe', 'story', 'simulate', 'bottleneck', 'phases', 'movie'] as const) {
      act(() => useUI.setState({ factoryView: view }))
      expect(inTheEnd(), view).toEqual([MORE])
    }
    act(() => useUI.setState({ appMode: 'basic' }))
    expect(inTheEnd(), 'Basic').toEqual([MORE])
    act(() => useUI.setState({ appMode: 'factory', factoryView: 'observe' }))
    expect([rowOf(moreList(), 'factory.dock')?.label, dockOnScreen(useUI.getState())]).toEqual([THE_RECORD, false])
    press(more())
    press(rowsInPage().find((row) => row.getAttribute('data-menu-command') === 'factory.dock')!)
    expect([useUI.getState().dock.observe.open, dockOnScreen(useUI.getState())]).toEqual([true, true])
    act(() => useUI.setState({ factoryView: 'phases' }))
    expect(rowOf(moreList(), 'factory.dock')?.label).toBe(ROADMAP_BUTTON)
  })
  it('holds “Said earlier” as a row only once something was said, and that row opens the list; the button stands in the line only while something was not read or the list is open', async () => {
    drawLine()
    expect([rowOf(moreList(), 'help.messages'), earlier()]).toEqual([undefined, null])
    act(() => toast('Copied.'))
    await turn()
    // Said and standing at the right: read. The row is in the list and the button is not in the line.
    expect([rowOf(moreList(), 'help.messages')?.label, isEnabled(getCommand('help.messages')!)]).toEqual([SAID_EARLIER, true])
    expect(earlier()!.classList.contains('lean-said-earlier--away')).toBe(true)
    press(more())
    press(rowsInPage().find((row) => row.getAttribute('data-menu-command') === 'help.messages')!)
    expect([useSaid.getState().open, document.querySelector('.lean-said-list') !== null, earlier()!.classList.contains('lean-said-earlier--away')]).toEqual([true, true, false])
    act(() => useSaid.setState({ open: false }))
    expect(earlier()!.classList.contains('lean-said-earlier--away')).toBe(true)
    // Two sayings in one turn: the first could not be read, and the button wears its number in the line.
    act(() => {
      toast('The first of two.')
      toast('The second of two.')
    })
    await turn()
    expect([earlier()!.classList.contains('lean-said-earlier--away'), earlier()!.textContent]).toEqual([false, `${SAID_EARLIER} 1`])
  })

  it('ticks, in the first group, the row of the page that stands at the right', () => {
    drawLine()
    act(() => useUI.setState({ sidePanel: 'design', panels: { layers: true, inspector: false } }))
    const ticks = () => [rowOf(moreList(), 'view.panel.layers')?.checked, rowOf(moreList(), 'view.panel.inspector')?.checked]
    expect(ticks()).toEqual([true, false])
    press(more())
    expect(rowsInPage().filter((row) => row.getAttribute('aria-checked') === 'true').map((row) => row.querySelector('.k-menu__label')?.textContent)).toEqual([MORE_ROWS.layers])
    act(() => useUI.setState({ panels: { layers: false, inspector: true } }))
    expect(ticks()).toEqual([false, true])
  })

  it('holds “Icon set”, a small list: the sets by their names, the one the drawing is drawn in ticked, and at its foot “Next icon set”, which wears its key', () => {
    const sets = pressable(pressable(moreList()).find((row) => row.label === MORE_ROWS.iconSet)?.submenu ?? [])
    expect(sets.map((row) => [row.label, row.command])).toEqual([...shapeThemes().map((set) => [set.name, `theme.${set.id}`]), [MORE_ROWS.nextIconSet, 'theme.next']])
    expect(sets.filter((row) => row.checked).map((row) => row.command)).toEqual([`theme.${shapeThemeOf(useDoc.getState().doc)}`])
    expect(sets.at(-1)?.shortcut).toBe(getCommand('theme.next')!.keys![0])
  })
})
