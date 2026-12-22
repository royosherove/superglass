// @vitest-environment jsdom
import { act } from 'react'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { agentReach } from '../../api/connect'
import { connectFacts } from '../../api/testing/connectFacts'
import { getCommand, registerCommands, runCommand, setSingleKeysEnabled, unregisterCommands } from '../../commands/registry'
import type { Command } from '../../commands/registry'
import { KEPT } from '../../docTabs/words'
import { AGENT_SAYS, MENU_SAYS, NAME_LIST, NAME_SAYS, PLACE_SAYS, THE_NAME } from '../../factory/words/leanLines'
import { createDocument } from '../../model/defaults'
import { NAME } from '../../name.mjs'
import { useKeeping } from '../../persistence/status'
import { diagram } from '../../persistence/testing/app'
import { useRemote } from '../../remote/status'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { placeInPage, takeOutOfPage } from '../agent/testing/panelDom'
import { AppMenus } from '../chrome/AppMenus'
import { DocumentTitle } from '../chrome/DocumentTitle'
import { menusFor } from '../chrome/menuSpec'
import { PRESS_FOR } from '../connect/words'
import { connect, useConnect } from '../connect/store'
import { freshTabs, useDocTabs } from '../docTabs/store'
import { ariaKeyShortcut } from '../kit/chord'
import { HOVER_DELAY } from '../kit/Tooltip'
import { MODES } from '../modes/words'
import { openTabPressed } from '../phases/hold'
import { PLACES } from './places'
import { TopLine } from './TopLine'

/*
 * The simple UI's (UI-v2's) top line in a page without layout: its controls and their order, what a press on
 * each runs, the field of "Rename" with the keyboard's way back, "Open the menu bar", the plug in "Agent" and
 * the warning beside the name. What a window paints (the widths, the cut name, what gives way) is the browser
 * cases'. The commands are stand-ins; the connect store is the app's own with its watch stood in for: nothing
 * is asked of a server.
 */

const mocks = vi.hoisted(() => ({ themesAsked: 0 }))
vi.mock('../../commands/defs', async (original) => ({ ...(await original<typeof import('../../commands/defs')>()), refreshThemeCommands: () => (mocks.themesAsked += 1) }))
vi.mock('../phases/hold', async (original) => ({ ...(await original<typeof import('../phases/hold')>()), openTabPressed: vi.fn() }))
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const KEYS: Record<string, string[] | undefined> = { build: ['Shift+1'], observe: ['Shift+4'], story: ['S', 'Alt+Shift+2'], simulate: ['Shift+3'], bottleneck: ['Alt+Shift+5'] }
const SEVEN = ['Build', 'Observe', 'Story', 'Simulate', 'Bottleneck', 'Phases', 'Movie']
const TO_AI_FACTORY = 'factory.interface.factory'
const TO_BASIC = 'factory.interface.basic'
let ran: string[] = []
/** Whether Build's command can run: the open place is never grey, whatever its command says. */
let buildRuns = true
const stoodIn = (id: string, more: Partial<Command> = {}): Command => ({ id, title: id, group: 'View', run: () => void ran.push(id), ...more })
const COMMANDS: Command[] = [
  ...PLACES.map(({ view }) => stoodIn(`factory.view.${view}`, { keys: KEYS[view], enabled: () => view !== 'build' || buildRuns, run: () => (ran.push(view), useUI.setState({ appMode: 'factory', factoryView: view })) })),
  stoodIn(TO_AI_FACTORY, { keys: ['Shift+0'], run: () => (ran.push(TO_AI_FACTORY), useUI.setState({ appMode: 'factory' })) }),
  stoodIn(TO_BASIC, { keys: ['Alt+Shift+0'], run: () => (ran.push(TO_BASIC), useUI.setState({ appMode: 'basic' })) }),
  stoodIn(MODES.present.command, { title: MODES.present.title, keys: ['Shift+5'] }),
  stoodIn('agent.chat', { keys: ['J', 'Mod+J'] }),
  stoodIn('file.save', { keys: ['Mod+S'] }),
  stoodIn('file.rename', { run: () => useUI.getState().setRenamingDocument(true) }),
]

let page: { host: HTMLDivElement; root: Root }
const top = () => page.host.querySelector<HTMLElement>('[data-testid="lean-top"]')!
const controls = () => [...top().querySelectorAll<HTMLButtonElement>('button')]
const place = (name: string) => controls().find((one) => one.getAttribute('role') === 'tab' && one.textContent === name)!
const lit = () => controls().filter((one) => one.getAttribute('aria-selected') === 'true').map((one) => one.textContent)
const nameButton = () => top().querySelector<HTMLButtonElement>('.lean-name__button')
const field = () => page.host.querySelector<HTMLInputElement>('input[aria-label="Diagram name"]')
const agent = () => top().querySelector<HTMLButtonElement>('button.chrome-agent')!
const warning = () => top().querySelector<HTMLButtonElement>('.chrome-keeping')
const press = (on: Element) => act(() => void on.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })))
const key = (on: Element, name: string) => act(() => void on.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true })))
function type(text: string): void {
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
  act(() => {
    set.call(field(), text)
    field()!.dispatchEvent(new Event('input', { bubbles: true }))
  })
}
/** What a control says at a rest of the pointer: its tooltip's words, the keys' caps among them. */
function atRest(on: Element): string {
  const pointer = (kind: string) => {
    const event = new MouseEvent(kind, { bubbles: true })
    Object.defineProperty(event, 'pointerType', { value: 'mouse' })
    act(() => void on.dispatchEvent(event))
  }
  pointer('pointerover')
  act(() => void vi.advanceTimersByTime(HOVER_DELAY))
  const said = document.querySelector('.k-tooltip')?.textContent ?? ''
  pointer('pointerout')
  act(() => void vi.advanceTimersByTime(HOVER_DELAY))
  return said
}
/** A press of the mouse on a button that opens a list: the list opens at the press, with no row lit. */
function mouseDown(on: Element): void {
  const event = new MouseEvent('pointerdown', { bubbles: true, cancelable: true, button: 0 })
  Object.defineProperty(event, 'pointerType', { value: 'mouse' })
  act(() => void on.dispatchEvent(event))
}
const draw = (what = <TopLine />) => act(() => page.root.render(what))
const drawing = (name: string) => act(() => useDoc.setState({ doc: createDocument(name), dirty: false }))

beforeEach(() => {
  vi.useFakeTimers()
  ran = []
  buildRuns = true
  mocks.themesAsked = 0
  vi.mocked(openTabPressed).mockClear()
  window.history.replaceState(null, '', '/')
  setSingleKeysEnabled(true)
  registerCommands(COMMANDS)
  useUI.setState({ appMode: 'factory', factoryView: 'build', showUI: true, buildOnly: false, sidePanel: 'design', renamingDocument: false })
  useDoc.setState({ doc: createDocument('Payments'), dirty: false })
  useDocTabs.setState(freshTabs())
  useKeeping.setState({ browserCopy: 'kept', fileName: null })
  useRemote.setState({ documentId: null, state: 'idle' })
  useConnect.setState({ facts: null, known: false, at: 0, checking: false, part: 'agent' })
  vi.spyOn(connect, 'watch').mockReturnValue(() => {})
  page = placeInPage()
})

afterEach(() => {
  takeOutOfPage(page)
  unregisterCommands([...COMMANDS.map((command) => command.id), 'help.menuBar'])
  useUI.setState({ appMode: 'factory', factoryView: 'build', sidePanel: 'design', renamingDocument: false })
  useDoc.setState({ dirty: false })
  useKeeping.setState({ browserCopy: 'kept' })
  useRemote.setState({ documentId: null, state: 'idle' })
  window.history.replaceState(null, '', '/')
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe('the top line of the simple UI', () => {
  it('holds twelve controls in AI factory, each with its word, in the order Menu, the name, “Basic”, the seven places, Present, Agent; and nothing of the classic top bar', () => {
    draw()
    expect(controls().map((one) => one.textContent)).toEqual(['Menu', 'Payments', 'Basic', ...SEVEN, 'Present', 'Agent'])
    expect(lit()).toEqual(['Build'])
    expect(top().querySelectorAll('.chrome-top, .chrome-menus, .chrome-title').length).toBe(0)
  })

  it('holds seven in Basic, with “Basic” lit, which says nothing at a rest of the pointer; a press on “AI factory” runs its command', () => {
    act(() => useUI.setState({ appMode: 'basic' }))
    draw()
    expect(controls().map((one) => one.textContent)).toEqual(['Menu', 'Payments', 'Basic', 'Record', 'AI factory', 'Present', 'Agent'])
    expect([lit(), top().querySelector('[role="tablist"]')?.getAttribute('aria-label')]).toEqual([['Basic'], 'Interface'])
    expect(atRest(place('Basic'))).toBe('')
    press(place('AI factory'))
    expect(ran).toEqual([TO_AI_FACTORY])
    expect(controls().map((one) => one.textContent)).toEqual(['Menu', 'Payments', 'Basic', ...SEVEN, 'Present', 'Agent'])
  })

  it('“Record” stands right after “Basic” in Basic and nowhere in AI factory: a press turns it on and it is lit in the place of “Basic”; a press on “Basic” turns it off, and the way to AI factory leaves it', () => {
    act(() => useUI.setState({ appMode: 'basic', record: false }))
    draw()
    const row = () => controls().filter((one) => one.getAttribute('role') === 'tab').map((one) => one.textContent)
    expect([row(), lit()]).toEqual([['Basic', 'Record', 'AI factory'], ['Basic']])
    press(place('Record'))
    expect([useUI.getState().record, lit(), ran]).toEqual([true, ['Record'], []])
    press(place('Basic'))
    expect([useUI.getState().record, lit(), useUI.getState().appMode, ran]).toEqual([false, ['Basic'], 'basic', []])
    press(place('Record'))
    act(() => useUI.getState().setAppMode('factory'))
    expect([useUI.getState().record, row().includes('Record'), lit()]).toEqual([false, false, ['Build']])
    act(() => useUI.getState().setAppMode('basic'))
    expect([useUI.getState().record, lit()]).toEqual([false, ['Basic']])
  })

  it('begins with the app’s mark and name, before “Menu”: one picture named by the app’s name, which holds no control; and the line says which interface it is in', () => {
    draw()
    const [first, second] = [...top().children]
    const picture = first.querySelector('[role="img"]')
    expect([first.className, second.className]).toEqual(['lean-top__app', 'lean-top__menu'])
    expect([[...first.children].map((part) => part.classList[0]), picture?.getAttribute('aria-label'), picture?.querySelector('.chrome-app__name')?.textContent]).toEqual([['chrome-app', 'chrome-app__version'], NAME.display, NAME.display])
    expect(first.querySelectorAll('button, a, [tabindex], [title]').length).toBe(0)
    expect(top().dataset.interface).toBe('factory')
    act(() => useUI.setState({ appMode: 'basic' }))
    expect(top().dataset.interface).toBe('basic')
  })

  it('“Basic” leads the row in AI factory, unlit, in a row of its own: at a rest it says its name and its key, and no more; the arrows of the places never reach it; a press runs its command, and Basic’s three stand with “Basic” lit', () => {
    draw()
    const rows = () => [...top().querySelectorAll('[role="tablist"]')].map((row) => [row.getAttribute('aria-label'), row.querySelectorAll('[role="tab"]').length])
    expect(rows()).toEqual([['Interface', 1], ['Views', 7]])
    expect([place('Basic').getAttribute('aria-selected'), place('Basic').getAttribute('aria-keyshortcuts')]).toEqual(['false', ariaKeyShortcut('Alt+Shift+0')])
    // The name, then the caps of the key: no sentence between them.
    expect(atRest(place('Basic'))).toBe('BasicAltShift0')
    key(place('Build'), 'ArrowLeft')
    key(place('Basic'), 'ArrowRight')
    expect([ran, lit()]).toEqual([['movie'], ['Movie']])
    press(place('Basic'))
    expect([ran, lit(), rows()]).toEqual([['movie', TO_BASIC], ['Basic'], [['Interface', 3]]])
    expect(place('Basic').getAttribute('aria-keyshortcuts')).toBeNull()
  })

  it('goes to a place by a press, which runs its view’s command; the open one is lit and never grey; the arrows walk the row; and a press on the lit place is handed on', () => {
    draw()
    press(place('Simulate'))
    expect([ran, lit()]).toEqual([['simulate'], ['Simulate']])
    key(place('Simulate'), 'ArrowRight')
    expect([ran, lit()]).toEqual([['simulate', 'bottleneck'], ['Bottleneck']])
    press(place('Build'))
    buildRuns = false
    act(() => useUI.setState({ sidePanel: 'design' }))
    expect([lit(), place('Build').disabled]).toEqual([['Build'], false])
    expect(openTabPressed).not.toHaveBeenCalled()
    press(place('Build'))
    expect(openTabPressed).toHaveBeenCalledTimes(1)
    press(place('Observe'))
    act(() => useUI.setState({ sidePanel: 'design' }))
    expect(place('Build').disabled).toBe(true)
  })

  it('says at a rest of each place the sentence of the one table and the chord of its command that works now: Observe’s is Shift+4, Phases has none; with single keys off no dead key is printed', () => {
    draw()
    for (const { view, says } of PLACES) expect(says, view).toBe(PLACE_SAYS[view])
    expect(atRest(place('Observe'))).toContain(PLACE_SAYS.observe)
    expect(atRest(place('Phases'))).toContain(PLACE_SAYS.phases)
    expect([place('Observe').getAttribute('aria-keyshortcuts'), place('Phases').getAttribute('aria-keyshortcuts'), place('Story').getAttribute('aria-keyshortcuts')]).toEqual([ariaKeyShortcut('Shift+4'), null, ariaKeyShortcut('S')])
    act(() => setSingleKeysEnabled(false))
    act(() => useUI.setState({ sidePanel: 'design' }))
    expect(place('Story').getAttribute('aria-keyshortcuts')).toBe(ariaKeyShortcut('Alt+Shift+2'))
  })

  it('“Rename” lays the field in the name’s place with the name selected: Return keeps what was typed and Esc puts the old name back, the flag is down and the browser tab’s title follows; asked with the keyboard on the name’s button and ended by a key, the keyboard is on the button again, and asked with it elsewhere it is not; the classic title, drawn, does the same', () => {
    draw()
    expect([document.title, field()]).toEqual(['Payments – Superglass', null])
    act(() => void runCommand('file.rename'))
    expect([nameButton(), field()?.value, field()?.selectionStart, field()?.selectionEnd]).toEqual([null, 'Payments', 0, 8])
    expect(field()!.closest('.lean-top__name')).not.toBeNull()
    type('Orders')
    key(field()!, 'Enter')
    expect([nameButton()?.textContent, useDoc.getState().doc.name, useUI.getState().renamingDocument, document.title, document.activeElement === nameButton()]).toEqual(['Orders', 'Orders', false, 'Orders – Superglass', false])
    act(() => nameButton()!.focus())
    act(() => void runCommand('file.rename'))
    type('Refunds')
    key(field()!, 'Escape')
    expect([nameButton()?.textContent, useUI.getState().renamingDocument, document.activeElement === nameButton()]).toEqual(['Orders', false, true])
    act(() => nameButton()!.focus())
    act(() => void runCommand('file.rename'))
    type('Refunds')
    act(() => field()!.blur())
    expect([nameButton()?.textContent, document.activeElement === nameButton()]).toEqual(['Refunds', false])
    // The guard half: the classic title keeps a name the same way, and the tab's title follows it there too.
    draw(<DocumentTitle />)
    act(() => void runCommand('file.rename'))
    expect(field()?.closest('.chrome-title')).not.toBeNull()
    type('Invoices')
    key(field()!, 'Enter')
    expect([useDoc.getState().doc.name, useUI.getState().renamingDocument, document.title]).toEqual(['Invoices', false, 'Invoices – Superglass'])
  })

  it('“Menu” holds the menus that are on the bar for the interface in use, each a list of its own; as the line mounts “Open the menu bar” is registered, and its run opens that list, the commands of a shape theme asked for before it', () => {
    const shown = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetParent')
    // A page without layout has no element "on screen" and rolls nothing into sight: for this case every element that is in the page is on screen, and a row asked into sight stays where it is.
    Object.defineProperty(HTMLElement.prototype, 'offsetParent', { configurable: true, get: function (this: HTMLElement) { return this.parentElement } })
    Element.prototype.scrollIntoView = () => {}
    try {
      draw()
      expect(getCommand('help.menuBar')?.title).toBe('Open the menu bar')
      expect(document.querySelector('.k-menu')).toBeNull()
      const asked = mocks.themesAsked
      act(() => void runCommand('help.menuBar'))
      act(() => void vi.advanceTimersByTime(1))
      const rows = () => [...document.querySelectorAll('.k-menu')[0].querySelectorAll(':scope > [role="menuitem"]')]
      expect(rows().map((row) => row.textContent)).toEqual(menusFor('factory').map((menu) => menu.label))
      expect(rows().map((row) => row.textContent)).toContain('Factory')
      expect(rows().every((row) => row.getAttribute('aria-haspopup') === 'menu')).toBe(true)
      expect(mocks.themesAsked).toBeGreaterThan(asked)
      key(document.activeElement!, 'Escape')
      act(() => useUI.setState({ appMode: 'basic' }))
      act(() => void runCommand('help.menuBar'))
      act(() => void vi.advanceTimersByTime(1))
      expect(rows().map((row) => row.textContent)).toEqual(menusFor('basic').map((menu) => menu.label))
      expect(rows().map((row) => row.textContent)).toContain('Flow')
    } finally {
      if (shown) Object.defineProperty(HTMLElement.prototype, 'offsetParent', shown)
      Reflect.deleteProperty(Element.prototype, 'scrollIntoView')
    }
  })

  it('“Agent” is lit while the chat is in front, and a press while lit leaves the chat; its picture is the state’s, and none before the first answer, with its place kept; at a rest it says the chat’s sentence and the reach’s, and no “press for”; the watch is begun as the line mounts and ended as it goes', () => {
    const stop = vi.fn()
    vi.mocked(connect.watch).mockReturnValue(stop)
    draw()
    const picture = () => agent().querySelector('svg')
    expect([connect.watch, picture()?.getAttribute('class') ?? '', picture()?.childElementCount]).toEqual([connect.watch, '', 0])
    expect(connect.watch).toHaveBeenCalledTimes(1)
    expect(atRest(agent())).toContain(AGENT_SAYS)
    act(() => useConnect.setState({ facts: null, known: true, at: 1 }))
    expect(picture()?.getAttribute('class')).toContain('lucide-unplug')
    expect(atRest(agent())).toContain(agentReach(null, 1).detail)
    act(() => useConnect.setState({ facts: connectFacts(), known: true, at: 2 }))
    expect(picture()?.getAttribute('class')).toContain('lucide-plug')
    const said = atRest(agent())
    expect(said).toContain(`${AGENT_SAYS}. ${agentReach(connectFacts(), 2).detail}`)
    expect(said).not.toContain(PRESS_FOR)
    expect(agent().getAttribute('aria-pressed')).toBe('false')
    act(() => useUI.setState({ sidePanel: 'agent' }))
    expect(agent().getAttribute('aria-pressed')).toBe('true')
    press(agent())
    expect([ran, useUI.getState().sidePanel]).toEqual([['agent.chat'], 'design'])
    expect(stop).not.toHaveBeenCalled()
    takeOutOfPage(page)
    expect(stop).toHaveBeenCalledTimes(1)
    page = placeInPage()
  })

  it('shows no warning on a drawing that is kept; the classic warning stands directly after the name in each of the three states in which work would be lost; and a save made while no warning is drawn is seen: what stands then is what the classic title shows', () => {
    draw()
    expect(warning()).toBeNull()
    act(() => useDoc.setState({ dirty: true }))
    expect(warning()).toBeNull()
    // The warning has left the top line: while work would be lost it stands in the foot line, where the watcher is read on every draw (./FootLine.test.tsx); the top line holds its eleven at all times.
    act(() => useKeeping.setState({ browserCopy: 'withoutPictures' }))
    expect([warning(), controls().length]).toEqual([null, 12])
    act(() => useKeeping.setState({ browserCopy: 'kept' }))
    act(() => useRemote.setState({ documentId: 'checker', state: 'error' }))
    expect([warning(), controls().length]).toEqual([null, 12])
    act(() => useRemote.setState({ documentId: null, state: 'idle' }))
    act(() => useDoc.setState({ dirty: false }))
    window.history.replaceState(null, '', '/?sample=tiny')
    drawing('Tiny')
    act(() => useDoc.setState({ dirty: true }))
    expect([warning(), controls().length]).toEqual([null, 12])
  })

  it('leaves “Open the menu bar” as the classic menus register it (a guard): drawn, they register the same command', () => {
    draw(<AppMenus />)
    const command = getCommand('help.menuBar')
    expect([command?.title, command?.group, command?.keys, command?.keywords]).toEqual(['Open the menu bar', 'Help', ['F10', 'Alt+/'], 'menus file edit keyboard navigate'])
  })

  it('wears the mark of a drawing behind the name that has changes which are not saved, and says that drawing’s name and where they are kept at a rest; with no mark and a name that is whole it says what the list holds', () => {
    draw()
    const wrap = () => top().querySelector('.lean-name')!
    expect([wrap().getAttribute('data-mark'), atRest(wrap())]).toEqual([null, NAME_SAYS])
    const { strip } = useDocTabs.getState()
    const behind = { key: 'tab-behind', drawing: 'behind', way: 'opened' } as unknown as (typeof strip.tabs)[number]
    const kept = { doc: diagram('Plan'), dirty: true, workspace: null } as unknown as ReturnType<typeof useDocTabs.getState>['kept'][string]
    act(() => useDocTabs.setState({ strip: { ...strip, tabs: [behind, ...strip.tabs] }, kept: { [behind.key]: kept } }))
    expect(wrap().getAttribute('data-mark')).not.toBeNull()
    const said = atRest(wrap())
    expect(said).toContain('Plan')
    expect([KEPT.onList.replace('File, Recent diagrams', `${THE_NAME}, ${NAME_LIST.recent}`), KEPT.pageOnly].some((sentence) => said.includes(sentence))).toBe(true)
  })

  it('shows the name and no field while the name is typed in the drawing’s tab on the strip of open diagrams', () => {
    draw()
    act(() => useUI.getState().setRenamingDocument('tab'))
    expect([nameButton()?.textContent, field()]).toEqual(['Payments', null])
  })

  it('“Menu” says at a rest that it holds every menu of the app, and after it the key of “Open the menu bar” that is on no function key', () => {
    draw()
    const said = atRest(top().querySelector('.lean-top__menu')!)
    expect(said.startsWith(MENU_SAYS)).toBe(true)
    // The command has two keys, F10 and Alt+/ (the guard above): the cap is the one a Mac's keyboard reaches.
    expect([said.slice(MENU_SAYS.length).endsWith('/'), said.includes('F10')]).toEqual([true, false])
  })

  it('the name says at a rest, in this order: the whole name where it is cut, what its list holds, and the drawing behind it that has changes with where they are kept', () => {
    draw()
    const wrap = () => top().querySelector('.lean-name')!
    const { strip } = useDocTabs.getState()
    const behind = { key: 'tab-behind', drawing: 'behind', way: 'opened' } as unknown as (typeof strip.tabs)[number]
    const kept = { doc: diagram('Plan'), dirty: true, workspace: null } as unknown as ReturnType<typeof useDocTabs.getState>['kept'][string]
    act(() => useDocTabs.setState({ strip: { ...strip, tabs: [behind, ...strip.tabs] }, kept: { [behind.key]: kept } }))
    // A page without layout cuts nothing: for this case every word is wider than its box.
    const width = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollWidth')
    Object.defineProperty(Element.prototype, 'scrollWidth', { configurable: true, get: () => 1 })
    try {
      const said = atRest(wrap())
      const name = nameButton()!.textContent ?? ''
      expect(name).not.toBe('')
      expect([said.indexOf(name), said.indexOf(NAME_SAYS), said.indexOf('Plan: ')]).toEqual([0, name.length, name.length + NAME_SAYS.length])
    } finally {
      if (width) Object.defineProperty(Element.prototype, 'scrollWidth', width)
    }
  })

  it('neither “Menu” nor the name says anything at a rest while its own list is open, where the tip would lie on the list; with the list closed again each says its sentence', () => {
    draw()
    for (const [holder, says] of [['.lean-top__menu', MENU_SAYS], ['.lean-name', NAME_SAYS]] as const) {
      const wrap = top().querySelector(holder)!
      const button = wrap.querySelector('button')!
      mouseDown(button)
      expect([holder, button.getAttribute('aria-expanded'), atRest(wrap)]).toEqual([holder, 'true', ''])
      mouseDown(button)
      expect([holder, button.getAttribute('aria-expanded'), atRest(wrap).startsWith(says)]).toEqual([holder, 'false', true])
    }
  })
})
