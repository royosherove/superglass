// @vitest-environment jsdom
import { act } from 'react'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { resetApp } from '../../commands/defs/testkit'
import { enterOpenedTheName, passesOverEnter } from '../../commands/palette/enterPassed'
import { allCommands, chordTokens, getCommand, IS_MAC, keyWord, registerCommands, setSingleKeysEnabled, shortcutLabel, unregisterCommands } from '../../commands/registry'
import type { Command } from '../../commands/registry'
import { useRun } from '../../factory'
import { lineToFinishDoc } from '../../factory/advice/testkit'
import { EXAMPLE_IN_FRONT, FIND, FIT, LAYER, LAYER_SHEETS, saidEarlierKeys, typeItsName } from '../../factory/words/leanLines'
import { TO_CLASSIC } from '../../factory/words/shellSwitch'
import { createDocument } from '../../model/defaults'
import type { FactoryRun } from '../../model/types'
import { DRAG_A_DOT } from '../../pointer/words'
import { NOTHING_TYPED, useNameTyped } from '../../scene/nodes/nameTyped'
import { useDoc } from '../../store/docStore'
import { startShell } from '../../store/shellChoice'
import { chooseTypedLetters, resetTypedLetters } from '../../store/typedLetters'
import { useUI } from '../../store/uiStore'
import { placeInPage, takeOutOfPage } from '../agent/testing/panelDom'
import { fitFreeRoom } from '../chrome/freeRoom'
import { contextHint } from '../chrome/hints'
import type { HintContext } from '../chrome/hints'
import { keeping } from '../chrome/keeping'
import type { BrowserCopy, Keeping, KeepingFacts, WorkspaceState } from '../chrome/keeping'
import { keyNames } from '../chrome/keyNames'
import { forgetClassicBars, setClassicBars } from '../chrome/leanPlace'
import { asWhereNoFolderCame, folderHasCome, footLineFailed, footLineStands } from '../chrome/leanStands'
import { DIMMED_SAYS, PLAYHEAD_SAYS } from '../chrome/statusText'
import { leanGivesDocksBack } from '../factory/leanDocks'
import { HOVER_DELAY } from '../kit/Tooltip'
import { MODES } from '../modes/words'
import { cardComesWithAStep } from '../runDebug/shown'
import { chooseGesture, resetGestures } from '../settings/choices'
import { leanGivesSidePanelBack } from '../sidePanel/away'
import { FootLine } from './FootLine'
import { FOOT_FORMS } from './lineFit'
import { footInSimpleWords } from './simpleWords'

/*
 * The foot line of the simple UI (UI-v2), in a page without layout: its sentence, its facts, its six controls,
 * "Sheets" in 3D, and where the work is kept. The stores and the registry are the app's own; where the work is
 * kept and how far a run has played are handed in (the classic UI's own cases hold how each is made).
 */

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())
const kept = vi.hoisted(() => ({ now: null as unknown, facts: { browserCopy: 'kept' } as { browserCopy: string } }))
vi.mock('../chrome/useKeeping', () => ({ useWhereKept: () => kept.now, keepingFacts: () => kept.facts }))
/** What the classic UI's hooks answer: the hint for the state (its own cases hold which state says what), how far a run has played, and a fact that fails. */
const status = vi.hoisted(() => ({ playhead: null as string | null, hint: '', fails: false }))
vi.mock('../chrome/useStatus', async (original) => {
  const real = await original<typeof import('../chrome/useStatus')>()
  return {
    ...real,
    usePlayhead: () => status.playhead,
    useStatusHint: () => status.hint,
    useFocusCount: () => {
      if (status.fails) throw new Error('A fact of the foot line failed')
      return real.useFocusCount()
    },
  }
})
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const CALM: Keeping = keeping({ dirty: false, browserCopy: 'kept', hasFile: false })
/** Build's sentence of rest, as the classic UI says it. */
const AT_REST = 'Press / to add a shape by its name, or double-click the stage and type.'
/** The same as the foot says it where the tool line stands and a typed letter starts the name of a shape; and where a letter starts none: the line's first button is named before the key. */
const AT_REST_BY_TOOL_LINE = 'Type to add a shape by its name, or double-click the stage and type.'
const AT_REST_BY_SHAPE = 'Press “Shape…” or / to add a shape by its name, or double-click the stage and type.'
/** “Edit what it does in a run” as the Build view has it (../factory/build/commands.ts): Build's sentence names its key. */
const EDIT_IN_A_RUN: Command = { id: 'build.edit', title: 'Edit what it does in a run', group: 'Factory', keys: ['Shift+Q'], run: () => {} }
let page: { host: HTMLDivElement; root: Root }
let ran: string[]
const foot = () => page.host.querySelector<HTMLElement>('[data-testid="lean-foot"]')!
const says = () => foot().querySelector('.chrome-status__hint')?.textContent ?? null
const stays = () => foot().querySelector<HTMLElement>('.lean-foot__stays')!
const buttons = () => [...stays().querySelectorAll<HTMLButtonElement>('button')]
const keptWords = () => foot().querySelector<HTMLElement>('.lean-foot__kept')
const sheets = () => foot().querySelector<HTMLButtonElement>('button[data-command="view.sheets"]')
const press = (on: Element) => act(() => void on.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })))
const draw = () => act(() => page.root.render(<FootLine />))
/** A record of a run in which so many pieces of work started: all of a run that the foot and the bar ask of. */
/** A record as far as these rows read it: every record carries the scenario it was made of. */
const aRun = (started: number) => ({ totals: { started }, items: [], scenario: { starts: [] } }) as unknown as FactoryRun
/** Where the work is kept, as the chrome's watcher would say it of these facts, and the facts themselves. */
const keptAs = (facts: KeepingFacts): void => void Object.assign(kept, { now: keeping(facts), facts })
/** A command of the app under its own title and keys, with a run that is only written down. */
const recorded = (id: string, does: () => void = () => {}) => registerCommands([{ ...getCommand(id)!, run: () => (ran.push(id), does()), enabled: () => true }])
/** The registry prints no key for the list of commands from here on: the command and its twin for a field have none. */
const listLosesItsKeys = () => act(() => registerCommands(allCommands().filter((command) => command.id === 'help.palette' || command.id.startsWith('help.palette.')).map((command) => ({ ...command, keys: [] }))))
/** What a control says at a rest of the pointer: the words of its tip, and the key after them where the tip prints one. */
function atARestOn(on: Element): { says: string; key: string | null } {
  const pointer = (kind: string): void => {
    const event = new MouseEvent(kind, { bubbles: true })
    Object.defineProperty(event, 'pointerType', { value: 'mouse' })
    act(() => void on.dispatchEvent(event))
  }
  vi.useFakeTimers()
  try {
    pointer('pointerover')
    act(() => void vi.advanceTimersByTime(HOVER_DELAY))
    const tip = document.querySelector('.k-tooltip')
    const told = { says: tip?.firstElementChild?.textContent ?? '', key: tip?.querySelector('kbd')?.textContent ?? null }
    pointer('pointerout')
    act(() => void vi.advanceTimersByTime(HOVER_DELAY))
    return told
  } finally {
    vi.useRealTimers()
  }
}

beforeEach(() => {
  kept.facts = { browserCopy: 'kept' }
  kept.now = CALM
  Object.assign(status, { playhead: null, hint: AT_REST, fails: false })
  ran = []
  resetApp()
  registerAllCommands()
  useUI.setState({ appMode: 'factory', factoryView: 'build', showUI: true, buildOnly: false, dialog: null, viewMode: '2d', zoomPercent: 26 })
  startShell('lean')
  folderHasCome()
  page = placeInPage()
})

afterEach(() => {
  vi.restoreAllMocks()
  takeOutOfPage(page)
  resetTypedLetters()
  setSingleKeysEnabled(true)
  startShell(null)
  asWhereNoFolderCame()
  leanGivesSidePanelBack()
  leanGivesDocksBack()
  resetGestures()
  useUI.setState({ buildOnly: false })
  useRun.setState({ run: null })
})

describe('the foot line of the simple UI', () => {
  it('holds, after the layer’s button, six controls in their order, each with its word and in one look, the kit’s small framed button: “Fit” with the zoom, “3D”, “Find” with its key, the way back, and the pair; it wears the classic bar’s three classes, and its facts are two groups: what may give way, then what never does', () => {
    draw()
    expect([foot().className, foot().querySelector('p')?.className, [...foot().querySelectorAll('.chrome-status__facts')].map((facts) => facts.firstElementChild?.className)]).toEqual(['chrome-status lean-foot', 'chrome-status__hint lean-foot__says', ['lean-foot__gives', 'lean-foot__stays']])
    // The layer's button is the line's first button in the flat view, in the same look, between the two groups: it stands in no group that a form can take off the line.
    const layer = foot().querySelector<HTMLButtonElement>('button')!
    expect([layer.getAttribute('data-testid'), layer.className, layer.parentElement?.className, layer.nextElementSibling?.firstElementChild === stays()]).toEqual(['lean-layer', expect.stringMatching(/\bk-btn\b.*\bk-btn--default\b.*\bk-btn--sm\b/), 'lean-foot__row', true])
    const words = buttons().map((button) => (button.textContent ?? '').replace(/\s+/g, ' ').trim())
    expect(words.slice(0, 4)).toEqual([`${FIT}26%`, '3D', expect.stringMatching(new RegExp(`^${FIND}`)), TO_CLASSIC])
    expect([buttons().length, buttons().slice(4).map((button) => button.getAttribute('aria-label') ?? button.textContent)]).toEqual([6, [expect.stringMatching(/smaller/i), expect.stringMatching(/larger/i)]])
    // One look: the kit's small button, framed (no ghost), on each of the four worded ones.
    for (const button of buttons().slice(0, 4)) expect(button.className, button.textContent ?? '').toMatch(/\bk-btn\b.*\bk-btn--default\b.*\bk-btn--sm\b/)
    expect(buttons().slice(0, 3).map((button) => button.getAttribute('data-command'))).toEqual(['view.fit', 'view.toggleMode', null])
    expect(footLineStands()).toBe(true)
  })

  it('says the classic UI’s hint for the state through the table of rewordings: the menus by “Menu”, and what a chip says not said again; every other sentence as it is, and the list’s own sentence while the list has the keyboard', () => {
    const table: [string, string][] = [
      ['This shape is locked: it stays where it is. Unlock it from the Edit menu to move or resize it.', 'This shape is locked: it stays where it is. Unlock it from Menu, Edit to move or resize it.'],
      // In Build, where the row stands, Enter opens the name of the one pressed thing: the sentence says that key for the name.
      ['Open the diagram inside it from the View menu. Drag to move it, press Enter for its options.', 'Open the diagram inside it from Menu, View. Drag to move it, press Enter for its name.'],
      ['These shapes are locked. Unlock them from the Edit menu to change them.', 'These shapes are locked. Unlock them from Menu, Edit to change them.'],
      ['Drag to move them together. Use the Arrange menu to line them up or space them evenly.', 'Drag to move them together. Use Menu, Arrange to line them up or space them evenly.'],
      ['Showing only 30 of 42 shapes. Press Esc or Shift+Option+Q to show everything.', 'Press Esc or Shift+Option+Q to show everything.'],
      ['Inside Review agent. Press Esc to go back.', 'Press Esc to go back.'],
      ['Click a piece of work to follow it. Shift+Q shows what happened at a shape. Y shows the record.', 'Click a piece of work to follow it. Shift+Q shows what happened at a shape. Y shows the record.'],
      [saidEarlierKeys('Enter'), saidEarlierKeys('Enter')],
    ]
    for (const [classic, simple] of table) {
      status.hint = classic
      draw()
      expect(says(), classic).toBe(simple)
    }
    // The hint of several connectors is said while they are pressed: the tool line then holds their tools, and the sentence names “Look”.
    act(() => useUI.getState().select({ nodeIds: [], edgeIds: ['ab', 'bc'] }))
    status.hint = 'Restyle them together from the toolbar. Press Delete to remove them.'
    draw()
    expect(says()).toBe('Restyle them together from “Look”. Press Delete to remove them.')
    act(() => useUI.getState().select({ nodeIds: [], edgeIds: [] }))
    // Build's sentence of rest stays on an empty drawing: there is nothing to drag yet.
    act(() => void resetApp(createDocument()))
    status.hint = AT_REST
    draw()
    expect(says()).toBe(AT_REST_BY_TOOL_LINE)
  })

  it('says on an empty drawing that typing adds a shape only where a typed letter starts the name of a shape, and turns at once, the line not drawn anew by the case: given the letters to the shortcuts and with single-key shortcuts off it names “Shape…” before the key; where a run is read it says what it says where a drawing is made', () => {
    act(() => void resetApp(createDocument()))
    status.hint = AT_REST
    draw()
    expect(says(), 'a letter starts a name').toBe(AT_REST_BY_TOOL_LINE)
    act(() => chooseTypedLetters('shortcuts'))
    expect(says(), 'the letters run shortcuts').toBe(AT_REST_BY_SHAPE)
    act(() => chooseTypedLetters('shape'))
    expect(says(), 'given back to the names').toBe(AT_REST_BY_TOOL_LINE)
    act(() => setSingleKeysEnabled(false))
    expect(says(), 'single-key shortcuts off').toBe(AT_REST_BY_SHAPE)
    act(() => setSingleKeysEnabled(true))
    expect(says(), 'on again').toBe(AT_REST_BY_TOOL_LINE)
    act(() => useUI.setState({ factoryView: 'simulate' }))
    expect(says(), 'a run is read').toBe(AT_REST_BY_TOOL_LINE)
    act(() => useUI.setState({ factoryView: 'build' }))
    expect(says(), 'back where a drawing is made').toBe(AT_REST_BY_TOOL_LINE)
  })

  it('says, once an Enter was passed over in the open name of a new shape, what the next Enter does, in the place of the state’s hint and once more in a region that a screen reader hears; the region is empty before, and both leave when the name is typed in', () => {
    draw()
    const heard = () => foot().querySelector('[role="status"]')?.textContent
    const name = { type: 'node', id: 'agent' } as const
    const atRest = says()
    expect(heard()).toBe('')
    act(() => {
      useUI.getState().setEditing(name)
      useNameTyped.setState({ id: name.id, words: 'Agent' })
      enterOpenedTheName(name.id)
      expect(passesOverEnter(name, 'Agent', false)).toBe(true)
    })
    const sentence = typeItsName(keyWord('Enter'), 'Agent')
    expect([says(), heard()]).toEqual([sentence, sentence])
    act(() => useNameTyped.setState({ id: name.id, words: 'Ag' }))
    expect([says(), heard()]).toEqual([atRest, ''])
    act(() => {
      useUI.getState().setEditing(null)
      useNameTyped.setState(NOTHING_TYPED)
    })
  })

  it('names, where the hint is Build’s sentence of rest and the drawing holds a shape, the drag that selects several and then the drag that moves the view, by the person’s own arrangement of the pointer; any other sentence stands there as it stood', () => {
    const { mod } = keyNames(IS_MAC)
    draw()
    expect(says()).toBe(`${mod}-drag on empty space selects several; drag on empty space moves the view.`)
    act(() => void chooseGesture('box', 'drag'))
    expect(says()).toBe(`Drag on empty space selects several; ${mod}-drag on empty space moves the view.`)
    status.hint = DRAG_A_DOT
    draw()
    expect(says()).toBe(DRAG_A_DOT)
  })

  it('says nothing where Build’s whole sentence is the key that edits what the pressed shapes do in a run and the tool line holds “What it does” for them: two shapes that take part in a run, with the key as the registry prints it; with a connector pressed beside the shapes, and with classic bars here, the tool line holds no such word, and the foot says the key as it did', () => {
    act(() => void resetApp(lineToFinishDoc()))
    registerCommands([EDIT_IN_A_RUN])
    // Build's sentence while several things are pressed (the view's own cases hold it).
    const KEY_ALONE = `${shortcutLabel(EDIT_IN_A_RUN.id)} edits what it does in a run.`
    status.hint = KEY_ALONE
    const TWO_THAT_WORK = ['n_agent', 'n_reviewer']
    const [aConnector] = Object.keys(useDoc.getState().doc.edges)
    /** What the foot says with these pressed. */
    const saysWith = (nodeIds: string[], edgeIds: string[] = []): string | null => {
      act(() => useUI.setState({ selection: { nodeIds, edgeIds } }))
      draw()
      return says()
    }
    try {
      expect(saysWith(TWO_THAT_WORK), 'two shapes').toBe('')
      expect(saysWith(TWO_THAT_WORK, [aConnector]), 'with a connector beside them').toBe(KEY_ALONE)
      act(() => setClassicBars('build', true))
      expect(saysWith(TWO_THAT_WORK), 'classic bars here').toBe(KEY_ALONE)
    } finally {
      forgetClassicBars()
      unregisterCommands([EDIT_IN_A_RUN.id])
    }
  })

  it('says where the work is kept in words, each of the twelve labels in full and in the text’s own ink, with its sentence at a rest and no press; while work would be lost the classic UI’s own badge stands there, whose press saves a file; and a save made while the words are calm is seen at the next draw', () => {
    const copies: BrowserCopy[] = ['kept', 'withoutPictures', 'example', 'practice', 'full', 'unavailable']
    const states: Keeping[] = [
      ...(['loading', 'unsaved', 'saving', 'saved', 'error'] as WorkspaceState[]).map((workspace) => keeping({ dirty: true, browserCopy: 'kept', hasFile: false, workspace })),
      ...copies.flatMap((browserCopy) => [true, false].flatMap((dirty) => [true, false].flatMap((hasFile) => [true, false].map((restored) => keeping({ dirty, browserCopy, hasFile, restored, fileName: hasFile ? 'Plan.superglass.json' : null }))))),
    ]
    const labels = [...new Set(states.map((state) => state.label))]
    expect(labels.length).toBe(12)
    recorded('file.save')
    for (const state of states.filter((one, at) => states.findIndex((other) => other.label === one.label) === at)) {
      kept.now = state
      draw()
      const words = keptWords()!
      if (state.tone === 'risk') {
        const badge = words.querySelector<HTMLButtonElement>('button.chrome-keeping')!
        expect([badge.textContent, badge.getAttribute('data-tone')], state.label).toEqual([state.label, 'risk'])
        press(badge)
      } else expect([words.textContent, words.getAttribute('data-tone'), words.querySelector('button')], state.label).toEqual([state.label, state.tone, null])
    }
    expect(ran).toEqual(['file.save', 'file.save', 'file.save'])
    // The watcher is read on every draw: at risk, then saved to a file: the words are calm again.
    keptAs({ dirty: true, browserCopy: 'example', hasFile: false })
    draw()
    expect(keptWords()?.querySelector('button.chrome-keeping')?.textContent).toBe(EXAMPLE_IN_FRONT.changed.label)
    keptAs({ dirty: false, browserCopy: 'example', hasFile: true, fileName: 'Tiny.superglass.json' })
    draw()
    expect([keptWords()?.textContent, keptWords()?.querySelector('button')]).toEqual(['Saved to a file', null])
  })

  it('says of an example opened by its link, while it is in front, that a reload loses what is changed: before a change in words, after one on the red button whose press saves a file, each with the road to where it is kept once it has left the front; where the browser keeps nothing for another reason the classic UI’s words stand', () => {
    recorded('file.save')
    keptAs({ dirty: false, browserCopy: 'example', hasFile: false })
    draw()
    expect([keptWords()!.textContent, keptWords()!.getAttribute('data-tone'), keptWords()!.querySelector('button')]).toEqual([EXAMPLE_IN_FRONT.untouched.label, 'quiet', null])
    keptAs({ dirty: true, browserCopy: 'example', hasFile: false })
    draw()
    const saves = keptWords()!.querySelector<HTMLButtonElement>('button.chrome-keeping')!
    expect([saves.textContent, saves.getAttribute('data-tone'), saves.getAttribute('aria-label')]).toEqual([EXAMPLE_IN_FRONT.changed.label, 'risk', `${EXAMPLE_IN_FRONT.changed.label}. Save the diagram to a file`])
    press(saves)
    expect(ran).toEqual(['file.save'])
    for (const says of [EXAMPLE_IN_FRONT.untouched, EXAMPLE_IN_FRONT.changed]) expect(says.detail).toContain('the drawing’s name, Recent.')
    // Too large to keep, or a browser that stores nothing: a reload loses it wherever it stands, and the classic UI's words say so.
    for (const browserCopy of ['full', 'unavailable'] as const) {
      keptAs({ dirty: false, browserCopy, hasFile: false })
      draw()
      expect(keptWords()!.textContent, browserCopy).toBe('Changes will not be kept')
      keptAs({ dirty: true, browserCopy, hasFile: false })
      draw()
      expect(keptWords()!.querySelector('button.chrome-keeping')?.textContent, browserCopy).toBe('Not kept: save to a file')
    }
  })

  it('lights “3D” while the view is 3D, in the house’s one look of a lit worded button, and turns the view both ways; “Fit” says the zoom the store holds and fits; “Find” prints the key of “Find a command” as the registry prints it, and none where it prints none', () => {
    recorded('view.toggleMode', () => useUI.setState({ viewMode: useUI.getState().viewMode === '3d' ? '2d' : '3d' }))
    recorded('view.fit')
    draw()
    const [fit, threeD, find] = buttons()
    expect([threeD.textContent, threeD.getAttribute('aria-pressed'), threeD.classList.contains('chrome-agent')]).toEqual(['3D', 'false', true])
    press(threeD)
    expect([useUI.getState().viewMode, buttons()[1].getAttribute('aria-pressed')]).toEqual(['3d', 'true'])
    press(buttons()[1])
    expect([useUI.getState().viewMode, buttons()[1].getAttribute('aria-pressed')]).toEqual(['2d', 'false'])
    expect([fit.querySelector('.lean-foot__zoom')?.textContent, fit.getAttribute('aria-label')]).toEqual(['26%', `Zoom 26%. ${getCommand('view.fit')?.title}`])
    act(() => useUI.setState({ zoomPercent: 100 }))
    expect(buttons()[0].querySelector('.lean-foot__zoom')?.textContent).toBe('100%')
    press(buttons()[0])
    expect(ran).toEqual(['view.toggleMode', 'view.toggleMode', 'view.fit'])
    expect([find.querySelector('.k-btn__label')?.textContent, find.getAttribute('aria-keyshortcuts')]).toEqual([FIND, expect.stringMatching(/K$/i)])
    // Where the registry prints no key for the list (the command and its twin for a field have none), the button is its word alone.
    listLosesItsKeys()
    expect([buttons()[2].textContent, buttons()[2].getAttribute('aria-keyshortcuts')]).toEqual([FIND, null])
  })

  it('holds “Sheets” in 3D alone, directly before the layer’s button and outside the group that never gives way, in the look of “3D” and under the title of the command that shows the layer sheets; it stands in the distraction-free build too, and the flat view has no such button', () => {
    draw()
    expect(sheets()).toBeNull()
    act(() => useUI.setState({ viewMode: '3d' }))
    const button = sheets()!
    expect([button.textContent, button.parentElement?.className, button.nextElementSibling?.getAttribute('data-testid'), stays().contains(button), buttons().length]).toEqual([LAYER_SHEETS, 'lean-foot__row', 'lean-layer', false, 6])
    for (const look of ['k-btn--default', 'k-btn--sm', 'chrome-agent', 'lean-foot__button']) expect(button.classList.contains(look), look).toBe(true)
    expect(button.getAttribute('aria-label')).toBe(getCommand('view.sheets')?.title)
    act(() => useUI.setState({ buildOnly: true }))
    expect(sheets()).not.toBeNull()
    act(() => useUI.setState({ buildOnly: false, viewMode: '2d' }))
    expect(sheets()).toBeNull()
  })

  it('says the width of “Sheets” on the line while the button stands, for the sheet to take out of the sentence, and takes it back when the view is laid flat', () => {
    draw()
    const said = () => foot().style.getPropertyValue('--lean-foot-sheets')
    // A page without layout measures nothing: the button is given a width, every other box none.
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      return { width: this === sheets() ? 54.25 : 0 } as DOMRect
    })
    expect(said()).toBe('')
    act(() => useUI.setState({ viewMode: '3d' }))
    expect([said(), sheets()!.classList.contains('lean-foot__sheets')]).toEqual(['54.25px', true])
    act(() => useUI.setState({ viewMode: '2d' }))
    expect(said()).toBe('')
  })

  it('hands the keyboard to the layer’s button where “Sheets” holds it as the view is laid flat; where another button holds it, it stays there', () => {
    act(() => useUI.setState({ viewMode: '3d' }))
    draw()
    const held = () => document.activeElement?.getAttribute('data-testid') ?? document.activeElement?.getAttribute('data-command') ?? null
    act(() => sheets()!.focus())
    expect(held()).toBe('view.sheets')
    act(() => useUI.setState({ viewMode: '2d' }))
    expect(held()).toBe('lean-layer')
    act(() => useUI.setState({ viewMode: '3d' }))
    act(() => buttons()[0].focus())
    act(() => useUI.setState({ viewMode: '2d' }))
    expect(held()).toBe('view.fit')
  })

  it('lights “Sheets” while the drawing shows its layer sheets: a press hides them and the button reads the same word, not lit; Undo shows them and lights it again; at a rest of the pointer it says the command’s title and its key', () => {
    act(() => useUI.setState({ viewMode: '3d' }))
    draw()
    const shown = () => useDoc.getState().doc.settings.showLayerPlanes
    expect([shown(), sheets()!.getAttribute('aria-pressed')]).toEqual([true, 'true'])
    press(sheets()!)
    expect([shown(), sheets()!.getAttribute('aria-pressed'), sheets()!.textContent]).toEqual([false, 'false', LAYER_SHEETS])
    act(() => useDoc.getState().undo())
    expect([shown(), sheets()!.getAttribute('aria-pressed')]).toEqual([true, 'true'])
    expect(atARestOn(sheets()!)).toEqual({ says: getCommand('view.sheets')?.title, key: chordTokens('Alt+U').join('') })
  })

  it('runs the command that shows the layer sheets once at a press on “Sheets”, and does not write the setting itself', () => {
    recorded('view.sheets')
    act(() => useUI.setState({ viewMode: '3d' }))
    draw()
    press(sheets()!)
    expect([ran, useDoc.getState().doc.settings.showLayerPlanes]).toEqual([['view.sheets'], true])
  })

  it('says how far a run has played only of a run that is on the stage and in hand: in Build before a first Play, where the run bar is not on the drawing, the foot holds no fact of a run, nor of a record in which nothing started on a drawing in which no shape takes part; that record says nothing in the distraction-free build either, nor does a run on the stage that nobody played, and a run in hand says its place there', () => {
    status.playhead = 'No steps'
    draw()
    const playhead = () => foot().querySelector('.lean-foot__gives .chrome-status__playhead')?.textContent ?? null
    expect(playhead()).toBeNull()
    // What the key P leaves behind on an empty drawing: no run, as the bar counts it.
    act(() => {
      resetApp(createDocument('Nothing yet'))
      useRun.setState({ run: aRun(0) })
    })
    expect(playhead()).toBeNull()
    act(() => useUI.setState({ buildOnly: true }))
    expect(playhead()).toBeNull()
    act(() => useRun.setState({ run: aRun(1) }))
    expect(playhead()).toBeNull()
    act(() => cardComesWithAStep())
    expect(playhead()).toBe('No steps')
    // Out of the mode the run is on Build's stage and the bar with it: the bar says the run's place.
    act(() => useUI.setState({ buildOnly: false }))
    expect(playhead()).toBeNull()
  })

  it('draws the classic UI’s facts in their states: the dimmed layers in words and the layer in hand on its button, after “Layer:”, their tips through the table; no counts and no “hidden here”; and how far the run has played only while the bar on the drawing is not shown', () => {
    status.playhead = 'Step 4 of 14'
    draw()
    const gives = () => foot().querySelector<HTMLElement>('.lean-foot__gives')!
    // The layer in hand is a button that never leaves the line: it is no fact of the group that may give way.
    const layer = () => foot().querySelector('button.lean-foot__layer')
    expect([layer()?.querySelector('.lean-foot__layer-word')?.textContent, layer()?.querySelector('.lean-foot__layer-name')?.textContent, gives().querySelector('.lean-foot__dimmed'), gives().querySelector('.lean-foot__layer')]).toEqual([LAYER, 'Base', null, null])
    expect(foot().querySelectorAll('.chrome-status__counts, .chrome-status__aside, .chrome-status__palette').length).toBe(0)
    // A run is on the stage and in hand, and the bar on the drawing says its place: the foot line does not say it a second time.
    act(() => useRun.setState({ run: aRun(1) }))
    act(() => cardComesWithAStep())
    expect(gives().querySelector('.chrome-status__playhead')).toBeNull()
    act(() => useUI.setState({ buildOnly: true }))
    expect(gives().querySelector('.chrome-status__playhead')?.textContent).toBe('Step 4 of 14')
    act(() => useUI.setState({ buildOnly: false }))
    act(() => useDoc.getState().updateLayer('base', { visible: false }))
    expect(layer()?.querySelector('.lean-foot__layer-name')?.textContent).toBe('Base (hidden)')
    act(() => useUI.setState({ asideLayerIds: ['mid'], focusLayerIds: ['base'] }))
    expect(gives().querySelector('.lean-foot__dimmed')?.textContent).toBe('Dimmed: all but 1 layer')
    expect(foot().textContent).not.toMatch(/hidden here|shapes,|connectors/)
    // The two tips name a menu by its place in the classic UI, and by "Menu" here.
    expect([PLAYHEAD_SAYS.endsWith('from the Factory menu.'), DIMMED_SAYS.endsWith('from the Layers menu.')]).toEqual([true, true])
  })

  it('holds, in the distraction-free build, the mode’s name and the button that brings the windows back, after the pair', () => {
    draw()
    expect(foot().querySelector('.lean-foot__mode')).toBeNull()
    act(() => useUI.setState({ buildOnly: true }))
    const mode = stays().lastElementChild!
    expect([mode.className, mode.querySelector('.modes-status__name')?.textContent, mode.querySelector('button')?.getAttribute('data-command'), foot().hasAttribute('data-mode')]).toEqual(['lean-foot__mode', MODES.buildOnly.title, MODES.buildOnly.command, true])
    expect(buttons().length).toBe(7)
  })

  it('leaves the layer’s button, the way back, “3D” and the kept words standing where a fact of the line throws: the fault is caught in the part that may give way, and the line still stands', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    status.fails = true
    draw()
    expect(foot().querySelector('.boundary-error')?.textContent).toContain('Status line stopped working')
    expect(foot().querySelector('button.lean-foot__layer .lean-foot__layer-name')?.textContent).toBe('Base')
    expect(buttons().slice(0, 4).map((button) => (button.textContent ?? '').replace(/\d+%/, ''))).toEqual([FIT, '3D', expect.stringMatching(new RegExp(`^${FIND}`)), TO_CLASSIC])
    expect([keptWords()?.textContent, footLineStands()]).toEqual([CALM.label, true])
    // The whole line caught by its cell's boundary is another thing: the veto, which the line ends as it mounts again.
    footLineFailed()
    expect(footLineStands()).toBe(false)
    status.fails = false
    takeOutOfPage(page)
    page = placeInPage()
    draw()
    expect(footLineStands()).toBe(true)
  })

  it('keeps a way out whole where a sentence is one clause and a way out: the two are two parts of the words, and the claim is the first 24 letters of the clause, the mark of the cut and the way out; a last sentence that leaves nothing, a sentence of one clause and a sentence that says more before its way out are laid as before', () => {
    const sentence = () => foot().querySelector<HTMLElement>('.chrome-status__hint')!
    const parts = () => [...sentence().firstElementChild!.children].map((part) => [part.className, part.textContent])
    status.hint = 'Showing Yard and the layer beneath it. Esc shows everything.'
    draw()
    expect([sentence().className, sentence().firstElementChild?.className, sentence().textContent, sentence().getAttribute('data-claim')]).toEqual(['chrome-status__hint lean-foot__says lean-foot__says--way-out', 'lean-foot__words lean-foot__words--way-out', 'Showing Yard and the layer beneath it. Esc shows everything.', 'Showing Yard and the lay… Esc shows everything.'])
    expect(parts()).toEqual([['lean-foot__before', 'Showing Yard and the layer beneath it.'], ['lean-foot__way', ' Esc shows everything.']])
    status.hint = 'Showing Yard, Barn and the layer beneath. Let go to show everything.'
    draw()
    expect(parts()).toEqual([['lean-foot__before', 'Showing Yard, Barn and the layer beneath.'], ['lean-foot__way', ' Let go to show everything.']])
    // A clause of no more letters than the claim keeps is claimed whole, with no mark of a cut.
    status.hint = 'Showing Yard alone. Esc shows everything.'
    draw()
    expect(sentence().getAttribute('data-claim')).toBe('Showing Yard alone. Esc shows everything.')
    status.hint = 'Restyle them together from the toolbar. Press Delete to remove them.'
    draw()
    expect([sentence().className, sentence().firstElementChild?.className, sentence().firstElementChild?.children.length, sentence().getAttribute('data-claim')]).toEqual(['chrome-status__hint lean-foot__says', 'lean-foot__words', 0, 'Restyle them together from the toolbar.…'])
    status.hint = 'Esc shows everything.'
    draw()
    expect([sentence().className, sentence().firstElementChild?.children.length, sentence().hasAttribute('data-claim')]).toEqual(['chrome-status__hint lean-foot__says', 0, false])
    // A sentence that says more before its way out keeps its first clause, as every sentence does.
    status.hint = 'Hold Shift and drag to raise; let go to drop it here. Esc puts it back.'
    draw()
    expect([sentence().className, sentence().firstElementChild?.children.length, sentence().getAttribute('data-claim')]).toEqual(['chrome-status__hint lean-foot__says', 0, 'Hold Shift and drag to raise;…'])
    status.hint = 'Drag to move the layer. Shift raises it. Esc puts it back.'
    draw()
    expect([sentence().className, sentence().firstElementChild?.children.length, sentence().getAttribute('data-claim')]).toEqual(['chrome-status__hint lean-foot__says', 0, 'Drag to move the layer.…'])
  })

  describe('a selection that can change its layer, at rest in the 3D view', () => {
    const zone = { nodes: 1, edges: 0, onlyKind: 'zone' } as const
    const shape = { nodes: 1, edges: 0, onlyKind: 'box' } as const
    const several = { nodes: 3, edges: 0 }
    /** The five selections whose line the foot says in one sentence, each with that sentence. */
    const SHORT: ReadonlyArray<readonly [HintContext['selection'], string]> = [
      [{ ...shape, besideTakes: true }, 'Drag it onto the sheet beside to move it to that layer.'],
      [{ ...zone, besideTakes: true }, 'Drag it onto the sheet beside and its shapes go with it.'],
      [{ ...several, besideTakes: true }, 'Drag them to the sheet beside to move them to that layer.'],
      [zone, `Hold ${keyNames(IS_MAC).shift} and drag up or down to move it and its shapes to another layer.`],
      [several, `Hold ${keyNames(IS_MAC).shift} and drag up or down to move them to another layer.`],
    ]
    const written = (selection: HintContext['selection'], viewMode: HintContext['viewMode'] = '3d'): string =>
      contextHint({ tool: 'select', gesture: null, viewMode, editing: false, placing: null, selection, empty: false, keys: keyNames(IS_MAC) })
    const sentence = () => foot().querySelector<HTMLElement>('.chrome-status__hint')!
    /** What the foot reads of a hint of the classic UI: its words, its claim, and its words at a rest of the pointer. */
    const reads = (hint: string) => {
      status.hint = hint
      draw()
      return { says: says(), claim: sentence().getAttribute('data-claim'), tip: atARestOn(sentence()).says }
    }

    it('reads one sentence, the drag onto the sheet beside or the way by Shift, and claims it whole, with no mark of a cut', () => {
      const read = SHORT.map(([selection]) => reads(written(selection)))
      expect(read.map((one) => [one.says, one.claim])).toEqual(SHORT.map(([, short]) => [short, short]))
    })

    it('says the whole line of the classic UI at a rest of the pointer, in the simple UI’s words, where its words stand whole too', () => {
      const lines = SHORT.map(([selection]) => written(selection))
      expect(lines.map((line) => reads(line).tip)).toEqual(lines.map((line) => footInSimpleWords(line)))
    })

    it('marks that one sentence, and no line of today, as a sentence that counts whole beside “Sheets”', () => {
      const today = [written(zone, '2d'), written({ ...zone, locked: true }), written(shape)]
      const marked = (line: string): boolean => {
        reads(line)
        return sentence().hasAttribute('data-whole')
      }
      expect([SHORT.map(([selection]) => marked(written(selection))), today.map(marked)]).toEqual([SHORT.map(() => true), today.map(() => false)])
    })

    it('says the whole line where no form holds the one sentence whole and the line is in its last form, still under the claim of the one sentence, so that the form stays; and the one sentence again once a form holds it', async () => {
      const line = written(zone)
      const [, short] = SHORT[3]
      reads(line)
      /** The line fitted in a room of 1,000 px with a row as wide as `row` in every form (a page without layout measures nothing): its form and what it reads. */
      const fitted = async (row: number) => {
        foot().getBoundingClientRect = () => ({ width: 1000 }) as DOMRect
        foot().firstElementChild!.getBoundingClientRect = () => ({ width: row }) as DOMRect
        await act(async () => {
          fitFreeRoom(foot(), FOOT_FORMS)
          await Promise.resolve()
        })
        return [foot().getAttribute('data-form'), says(), sentence().getAttribute('data-claim'), atARestOn(sentence()).says]
      }
      const whole = footInSimpleWords(line)
      expect([await fitted(1200), await fitted(900)]).toEqual([
        ['least', whole, short, whole],
        ['whole', short, short, whole],
      ])
    })

    it('reads a line of today as the table of rewordings answers it, and says nothing at a rest of the pointer where those words stand whole: the flat view, a lock, one plain shape with no layer beside', () => {
      const today = [written(zone, '2d'), written(several, '2d'), written({ ...zone, locked: true }), written(shape)]
      expect(today.map((line) => reads(line)).map((one) => [one.says, one.tip])).toEqual(today.map((line) => [footInSimpleWords(line), '']))
    })

    it('leaves the line to a voice that speaks before the selection: an Enter passed over in the open name of a new shape', () => {
      status.hint = written(zone)
      draw()
      const name = { type: 'node', id: 'kiln' } as const
      act(() => {
        useUI.getState().setEditing(name)
        useNameTyped.setState({ id: name.id, words: 'Kiln' })
        enterOpenedTheName(name.id)
        passesOverEnter(name, 'Kiln', false)
      })
      const told = typeItsName(keyWord('Enter'), 'Kiln')
      expect([says(), sentence().getAttribute('data-claim'), atARestOn(sentence()).says]).toEqual([told, 'Type its name.…', ''])
      act(() => {
        useUI.getState().setEditing(null)
        useNameTyped.setState(NOTHING_TYPED)
      })
    })
  })

  it('keeps the first clause of its sentence where the line is short of room: the sentence’s words stand in a part of their own and the sentence carries its claim, that clause to its semicolon with the mark of the cut; a sentence of one clause claims nothing; and the line is laid in the form that the measured fit names, the layer’s word alone before the figure after “Fit” leaves', async () => {
    draw()
    const sentence = () => foot().querySelector<HTMLElement>('.chrome-status__hint')!
    expect([sentence().firstElementChild?.className, sentence().firstElementChild?.textContent, sentence().getAttribute('data-claim')]).toEqual(['lean-foot__words', says(), `${keyNames(IS_MAC).mod}-drag on empty space selects several;…`])
    status.hint = DRAG_A_DOT
    draw()
    expect([sentence().firstElementChild?.textContent, sentence().hasAttribute('data-claim')]).toEqual([DRAG_A_DOT, false])
    // A page without layout lays nothing out: the row says how wide it is in each form, in a room of 1,000 px, and the line is fitted again when its words change.
    const box = (width: number) => ({ width, height: 24, left: 0, top: 0, right: width, bottom: 24, x: 0, y: 0, toJSON: () => ({}) })
    let widths: Record<string, number> = { 'short-says': 1040, 'layer-alone': 990, 'no-zoom': 950 }
    foot().getBoundingClientRect = () => box(1000)
    ;(foot().firstElementChild as HTMLElement).getBoundingClientRect = () => box(widths[foot().getAttribute('data-form') ?? ''] ?? 2000)
    const saysNow = async (hint: string): Promise<string | null> => {
      status.hint = hint
      await act(async () => {
        page.root.render(<FootLine />)
        await Promise.resolve()
      })
      return foot().getAttribute('data-form')
    }
    expect(await saysNow(AT_REST)).toBe('layer-alone')
    widths = { ...widths, 'layer-alone': 1010 }
    expect(await saysNow(DRAG_A_DOT)).toBe('no-zoom')
    widths = { ...widths, 'no-zoom': 1001 }
    expect(await saysNow(AT_REST)).toBe('least')
  })

  it('claims its first sentence as it claims its first clause, whichever ends first: to a full stop that words follow after a space, with the mark of the cut; the dot of a figure, of a file’s name and of a name between its marks ends no sentence, and neither does the line’s last full stop', () => {
    const claimed = (hint: string): string | null => {
      status.hint = hint
      draw()
      return foot().querySelector('.chrome-status__hint')!.getAttribute('data-claim')
    }
    const rows: [says: string, claim: string | null][] = [
      // The sentence of an empty drawing: the pointer's way is its first sentence.
      ['Double-click anywhere to add a box. Pick other shapes from the rail on the left.', 'Double-click anywhere to add a box.…'],
      ['Drop it here. Hold it to wait; let go to place it.', 'Drop it here.…'],
      ['Drag to move it; drop to place it. Then name it.', 'Drag to move it;…'],
      ['Keeps “Dr. No” as it stands. Type to change it.', 'Keeps “Dr. No” as it stands.…'],
      ['Grows 1.5 times as tall, then stops.', null],
      ['Kept as plan.v2.json beside the others.', null],
      ['Zoom 26%.', null],
    ]
    for (const [hint, claim] of rows) expect(claimed(hint), hint).toBe(claim)
  })

  it('says the zoom at a rest of the pointer on “Fit”, in the one sentence that also names the button for speech: where the line is short of room the figure leaves, and the zoom is still a rest of the pointer away', () => {
    draw()
    const fit = buttons()[0]
    const says = `Zoom 26%. ${getCommand('view.fit')?.title}`
    expect([atARestOn(fit).says.startsWith(says), fit.getAttribute('aria-label')]).toEqual([true, says])
  })

  it('says the key of “Find a command” at a rest of the pointer on “Find”, after the command’s title, in the caps that the button prints: where the line is short of room the key leaves the button, and it is still a rest of the pointer away; where the registry prints no key the tip is the title alone', () => {
    draw()
    const find = () => buttons()[2]
    const title = getCommand('help.palette')?.title
    const printed = find().querySelector('kbd')?.textContent
    expect(printed).toMatch(/K$/i)
    expect(atARestOn(find())).toEqual({ says: title, key: printed })
    listLosesItsKeys()
    expect(atARestOn(find())).toEqual({ says: title, key: null })
  })
})
