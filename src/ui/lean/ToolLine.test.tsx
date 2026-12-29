// @vitest-environment jsdom
import { act, createElement } from 'react'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { startedSomething } from '../../commands/defs/startedTestkit'
import { resetApp } from '../../commands/defs/testkit'
import { commandHint, commandUnavailable } from '../../commands/meta'
import { formatChord, getCommand, isFunctionKey, liveChord, onCommandRan, registerCommands, runCommand } from '../../commands/registry'
import { openScenario, useRun } from '../../factory'
import { factoryDoc } from '../../factory/engine/testkit'
import { takeRunOff } from '../../factory/runStore'
import { CONNECT, MORE, NOTHING_TO_PLAY, nothingToPlayFrom, PLAY, PRESSED_WORDS_STOPPED, SHAPE, SHAPE_SAYS_TYPED, SHAPES, TEXT, TOOL_LINE_STOPPED, TOOLS, WHAT_IT_DOES } from '../../factory/words/leanLines'
import { createDocument, createLayer, createNode } from '../../model/defaults'
import { asSentence, kindName } from '../../model/shapeWords'
import { LESS_MOTION_HOLDS_LOOPS } from '../../factory/words/nothingPlays'
import { connectShapes } from '../../scene/interaction/create'
import { ARRIVE_MS, edgeArrival, resetLiveChanges, startLiveChanges } from '../../scene/liveChanges'
import { useLoopsAlone } from '../../sim/loopsPlay'
import { advanceFlow, flowEngine, WAVE_BOUND_SECONDS, waveUnderWay } from '../../sim/simStore'
import { somethingPlays } from '../../sim/pulse'
import { docOf } from '../../sim/testkit'
import { useDoc } from '../../store/docStore'
import { breakpointsNow } from '../../store/runDebug'
import { chooseShell, startShell } from '../../store/shellChoice'
import { chooseTypedLetters, resetTypedLetters } from '../../store/typedLetters'
import { useUI } from '../../store/uiStore'
import { placeInPage, takeOutOfPage } from '../agent/testing/panelDom'
import { Boundary } from '../Boundary'
import { BREAKPOINT } from '../breakpoints/ids'
import { useShell } from '../factory/shell'
import { asWhereNoFolderCame, folderHasCome, openShapes, toolLineFailed, toolLineStands, useToolLineStands } from '../chrome/leanStands'
import { PART_TITLE } from '../inspector/partNames'
import { HOVER_DELAY } from '../kit/Tooltip'
import { partShown } from '../modes/parts'
import { usePutIn } from '../putIn/store'
import { SelectionToolbar } from '../SelectionToolbar'
import { FOLDED_TOOLS } from '../stageRoom/FoldedTools'
import { ToolLine } from './ToolLine'
import { startToolLineFault } from './toolLineFault'

/*
 * The tool line of the simple UI (UI-v2), in a page without layout: its three tools, which of them is lit, the
 * list and the door behind the first (./ShapeList.test.tsx holds the list itself), “Play”, which stands apart
 * from the three in Build alone, the scenario's picker, which stands before “Play” once it was asked for, the
 * words of what is pressed at the line's right end, and what becomes of a tool line, or of those words, that
 * throw. The interface's store, the app's commands, the boundary and the veto are
 * the real ones. Where the app mounts it is ./toolLineMount.test.ts's; where the line stands in
 * the window, and its height, are the browser cases' (e2e/lean-build.spec.ts).
 */

vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())
/** Whether the words of what is pressed work: a row turns it off to see them throw. */
const pressedWords = vi.hoisted(() => ({ work: true }))
// The words of what is pressed as they are, but that they throw where a row says so.
vi.mock('./PressedTools', async (original) => {
  const { PressedTools } = await original<typeof import('./PressedTools')>()
  return {
    PressedTools: () => {
      if (!pressedWords.work) throw new Error('The words of what is pressed were made to fail')
      return createElement(PressedTools)
    },
  }
})
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const LIST = 'help.palette'
/** The commands of the line's two tools, the Select tool that a lit button runs, and Escape's. */
const CONNECT_TOOL = 'tool.connect'
const TEXT_IN_HAND = 'insert.text'
const SELECT_TOOL = 'tool.select'
const CANCEL = 'tool.cancel'
/** The command of the key of Play, which “Play” runs. */
const PLAY_OR_PAUSE = 'run.toggle'
let page: { host: HTMLDivElement; root: Root }
const line = () => page.host.querySelector<HTMLElement>('[data-testid="lean-tools"]')
/** The line's three tools: its own buttons but “Play”, which stands apart from them in Build and has rows of its own below, as the scenario's picker has. */
const buttons = () => [...(line()?.querySelectorAll<HTMLButtonElement>('button.lean-tools__button:not(.lean-tools__play)') ?? [])]
const play = () => line()?.querySelector<HTMLButtonElement>('button.lean-tools__play') ?? null
const press = (on: Element) => act(() => void on.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })))
const said = () => useUI.getState().toasts.map(({ message }) => message)
/** The three buttons by their words, and of each whether it is lit and the command a press runs. */
const words = () => buttons().map((button) => button.querySelector('.k-btn__label')?.textContent)
const lit = () => buttons().map((button) => button.getAttribute('aria-pressed') === 'true')
const runs = () => buttons().map((button) => button.getAttribute('data-command'))
const inHand = () => [useUI.getState().tool, useUI.getState().placing]

/** What a control says at a rest of the pointer. */
function atRest(on: Element): string {
  const pointer = (kind: string) => {
    const event = new MouseEvent(kind, { bubbles: true })
    Object.defineProperty(event, 'pointerType', { value: 'mouse' })
    act(() => void on.dispatchEvent(event))
  }
  pointer('pointerover')
  act(() => void vi.advanceTimersByTime(HOVER_DELAY))
  const tip = document.querySelector('[role="tooltip"]')
  const told = [tip?.firstElementChild?.textContent ?? '', tip?.querySelector('kbd')?.textContent].filter((part) => part !== undefined).join(' | ')
  pointer('pointerout')
  act(() => void vi.advanceTimersByTime(HOVER_DELAY))
  return told
}
/** The list of shapes, while it is open: the kit's panel under the list's name. */
const shapeList = () => document.querySelector(`[role="dialog"][aria-label="${SHAPES}"]`)

/** What the button of a command says at a rest of the pointer: the command's own title, its second line and its key, as the registry has them. */
const tipOf = (id: string): string => [`${getCommand(id)!.title}. ${commandHint(id)}.`, ...[liveChord(id)].flatMap((chord) => (chord ? [formatChord(chord)] : []))].join(' | ')

/** The status bar's cell as the app lays it (src/App.tsx): the tool line in a boundary of its own that is handed the veto, only while it stands, above the foot line. */
function Cell({ Line }: { Line: () => React.ReactNode }) {
  const stands = useToolLineStands()
  return (
    <footer>
      {stands && (
        <Boundary name="Tool line" onCatch={toolLineFailed}>
          <Line />
        </Boundary>
      )}
      <p>the foot line</p>
    </footer>
  )
}

beforeEach(() => {
  vi.useFakeTimers()
  localStorage.clear()
  resetApp()
  registerAllCommands()
  useUI.setState({ appMode: 'factory', factoryView: 'build', showUI: true, buildOnly: false, dialog: null, toasts: [] })
  startShell('lean')
  folderHasCome()
  page = placeInPage()
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
  takeOutOfPage(page)
  startShell(null)
  asWhereNoFolderCame()
  useUI.setState({ dialog: null, toasts: [] })
})

describe('the tool line of the simple UI', () => {
  it('holds three tools, “Shape…”, “Connect” and “Text”, in a group that a screen reader names: each the kit’s framed button with no key printed on it; at a rest of the pointer “Shape…” says what a press does; none is lit, and each tool is over its own command', () => {
    act(() => page.root.render(<ToolLine />))
    expect([line()?.getAttribute('role'), line()?.getAttribute('aria-label'), words()]).toEqual(['group', TOOLS, [SHAPE, CONNECT, TEXT]])
    const [shape, connect, text] = buttons()
    for (const button of [shape, connect, text]) expect(button.className).toMatch(/\bk-btn\b.*\bk-btn--default\b/)
    expect([shape.querySelector('kbd'), shape.disabled, shape.title]).toEqual([null, false, SHAPE_SAYS_TYPED])
    expect([connect.querySelector('kbd'), text.querySelector('kbd'), connect.disabled, text.disabled]).toEqual([null, null, false, false])
    expect([lit(), runs()]).toEqual([[false, false, false], [null, CONNECT_TOOL, TEXT_IN_HAND]])
  })

  it('lights “Connect” while the Connect tool is in the hand, by whatever road it came there, and a press on the lit button puts the tool down: unlit it runs the Connect tool’s command, lit the Select tool’s; Escape puts it down too', () => {
    act(() => page.root.render(<ToolLine />))
    press(buttons()[1])
    expect([inHand(), lit(), runs()]).toEqual([['connect', null], [false, true, false], [null, SELECT_TOOL, TEXT_IN_HAND]])
    press(buttons()[1])
    expect([inHand(), lit(), runs()]).toEqual([['select', null], [false, false, false], [null, CONNECT_TOOL, TEXT_IN_HAND]])
    act(() => void runCommand(CONNECT_TOOL))
    expect(lit()).toEqual([false, true, false])
    act(() => void runCommand(CANCEL))
    expect([inHand(), lit()]).toEqual([['select', null], [false, false, false]])
  })

  it('lights “Text” by its command’s own answer, while a text is in the hand, and a press on the lit button puts it down: “Shape…” is not lit for a text', () => {
    act(() => page.root.render(<ToolLine />))
    press(buttons()[2])
    expect([inHand(), lit(), runs()]).toEqual([['place', { kind: 'text' }], [false, false, true], [null, CONNECT_TOOL, SELECT_TOOL]])
    expect(getCommand(TEXT_IN_HAND)!.checked!()).toBe(true)
    press(buttons()[2])
    expect([inHand(), lit(), runs()]).toEqual([['select', null], [false, false, false], [null, CONNECT_TOOL, TEXT_IN_HAND]])
  })

  it('lights “Shape…” while a kind that is no text is in the hand, by whatever road it came there: a basic shape by its command, a concept, a picture; a text in the hand or the Connect tool lights its own button and not “Shape…”', () => {
    act(() => page.root.render(<ToolLine />))
    act(() => void runCommand('insert.roundedBox'))
    expect([inHand(), lit()]).toEqual([['place', { kind: 'roundedBox' }], [true, false, false]])
    act(() => useUI.getState().startPlacing({ concept: 'agent' }))
    expect(lit()).toEqual([true, false, false])
    act(() => useUI.getState().startPlacing({ kind: 'image', imageSrc: 'data:image/png;base64,AA==' }))
    expect(lit()).toEqual([true, false, false])
    act(() => void runCommand(TEXT_IN_HAND))
    expect(lit()).toEqual([false, false, true])
    act(() => void runCommand(CONNECT_TOOL))
    expect(lit()).toEqual([false, true, false])
    act(() => void runCommand(SELECT_TOOL))
    expect(lit()).toEqual([false, false, false])
  })

  it('says at a rest of the pointer on a tool its command’s own title and its second line, and its key only where the key runs it: none where a typed letter starts a name, and with the letters given to the shortcuts C for “Connect” and T for “Text”; lit, the Select tool’s with V, which is what a press then runs; none is a function key', () => {
    act(() => page.root.render(<ToolLine />))
    const keys = () => [CONNECT_TOOL, TEXT_IN_HAND, SELECT_TOOL].map((id) => tipOf(id).split(' | ')[1])
    expect(keys()).toEqual([undefined, undefined, undefined])
    expect([atRest(buttons()[1]), atRest(buttons()[2])]).toEqual([tipOf(CONNECT_TOOL), tipOf(TEXT_IN_HAND)])
    act(() => chooseTypedLetters('shortcuts'))
    try {
      expect(keys()).toEqual(['C', 'T', 'V'])
      press(buttons()[1])
      expect(atRest(buttons()[1])).toBe(tipOf(SELECT_TOOL))
      press(buttons()[2])
      expect([atRest(buttons()[1]), atRest(buttons()[2])]).toEqual([tipOf(CONNECT_TOOL), tipOf(SELECT_TOOL)])
    } finally {
      act(() => resetTypedLetters())
    }
    for (const id of [CONNECT_TOOL, TEXT_IN_HAND, SELECT_TOOL]) expect(getCommand(id)!.keys!.some(isFunctionKey), id).toBe(false)
  })

  it('holds the same three tools on a plain diagram, in Build and in the distraction-free build; with the interface hidden no line stands in the cell, and shown again the three are back', () => {
    const cell = () => [...page.host.querySelectorAll('footer > *')].map((part) => part.getAttribute('data-testid') ?? part.textContent)
    const places: [string, Partial<ReturnType<typeof useUI.getState>>][] = [
      ['a plain diagram', { appMode: 'basic' }],
      ['Build', { appMode: 'factory', factoryView: 'build' }],
      ['the distraction-free build', { buildOnly: true }],
    ]
    act(() => page.root.render(<Cell Line={ToolLine} />))
    for (const [name, state] of places) {
      act(() => useUI.setState(state))
      expect([cell(), words()], name).toEqual([['lean-tools', 'the foot line'], [SHAPE, CONNECT, TEXT]])
    }
    act(() => useUI.setState({ buildOnly: false, showUI: false }))
    expect([cell(), words()]).toEqual([['the foot line'], []])
    act(() => useUI.setState({ showUI: true }))
    expect([cell(), words()]).toEqual([['lean-tools', 'the foot line'], [SHAPE, CONNECT, TEXT]])
  })

  it('opens the list of shapes at a press, and not the list of commands: that list’s command does not run, and the list of shapes stands open over the line', () => {
    const ran: string[] = []
    act(() => registerCommands([{ ...getCommand(LIST)!, run: () => void ran.push(LIST) }]))
    act(() => page.root.render(<ToolLine />))
    expect(shapeList()).toBeNull()
    press(buttons()[0])
    expect([ran, shapeList() !== null, buttons().length]).toEqual([[], true, 3])
  })

  it('lays the door of the list of shapes for as long as it is in the page: a card outside the folder opens through it what the button opens, and where the line is not in the page the door answers no', () => {
    expect(openShapes()).toBe(false)
    act(() => page.root.render(<ToolLine />))
    let opened = false
    act(() => void (opened = openShapes()))
    expect([opened, shapeList() !== null]).toEqual([true, true])
    act(() => page.root.render(null))
    expect([openShapes(), shapeList()]).toEqual([false, null])
  })

  it('takes a tool line that throws out with its boundary in the same turn: nothing of the line and nothing of a boundary’s fallback stands in the cell, the foot line stands on, and one sentence says so, once; the switch to the classic UI and back brings the line again', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    startToolLineFault()
    const works = { now: true }
    const Line = () => {
      if (!works.now) throw new Error('The tool line was made to fail')
      return <ToolLine />
    }
    const cell = () => [...page.host.querySelectorAll('footer > *')].map((part) => part.getAttribute('data-testid') ?? part.textContent)
    act(() => page.root.render(<Cell Line={Line} />))
    expect([cell(), toolLineStands(), said()]).toEqual([['lean-tools', 'the foot line'], true, []])
    works.now = false
    act(() => page.root.render(<Cell Line={Line} />))
    expect([cell(), toolLineStands(), said()]).toEqual([['the foot line'], false, [TOOL_LINE_STOPPED]])
    expect(page.host.querySelector('.boundary-error')).toBeNull()
    // Drawn again, it stays out and says nothing more.
    works.now = true
    act(() => page.root.render(<Cell Line={Line} />))
    expect([cell(), said()]).toEqual([['the foot line'], [TOOL_LINE_STOPPED]])
    act(() => chooseShell('full'))
    act(() => chooseShell('lean'))
    expect([cell(), toolLineStands(), said()]).toEqual([['lean-tools', 'the foot line'], true, [TOOL_LINE_STOPPED]])
  })
})

describe('the scenario’s picker on the tool line of the simple UI', () => {
  const CHOOSE = 'scenario.pick'
  const picker = () => line()?.querySelector<HTMLElement>('[data-testid="scenario-picker"]') ?? null
  /** What the line holds, in its order: each tool and “Play” by its word, the picker by its name. */
  const holds = () => [...(line()?.children ?? [])].flatMap((part) => (part.classList.contains('lean-tools__scenario') ? ['the picker'] : [...(part.matches('button') ? [part] : part.querySelectorAll('button.lean-tools__button'))].map((button) => button.textContent)))

  // The kit's list scrolls to its ticked row as it opens, which a page without layout cannot do.
  beforeEach(() => {
    Element.prototype.scrollIntoView = () => {}
  })

  // Build is left and come back to after each row: no later row finds the picker asked for.
  afterEach(() => {
    Reflect.deleteProperty(Element.prototype, 'scrollIntoView')
    act(() => {
      useShell.setState({ renamingScenario: null })
      useUI.setState({ factoryView: 'observe' })
    })
    act(() => useUI.setState({ factoryView: 'build' }))
  })

  it('is not on the line until it is asked for; asked for in Build, by the command that chooses a scenario, the classic UI’s own picker stands directly before “Play”, and stays while Build stays; when Build is left it is gone, and back in Build it is not there until it is asked for again', () => {
    act(() => page.root.render(<ToolLine />))
    expect([picker(), holds()]).toEqual([null, [SHAPE, CONNECT, TEXT, PLAY]])
    act(() => void runCommand(CHOOSE))
    expect(holds()).toEqual([SHAPE, CONNECT, TEXT, 'the picker', PLAY])
    expect([picker()!.querySelector('.factory-picker__word')?.textContent, picker()!.querySelector('button')?.textContent]).toEqual(['Scenario', openScenario().name])
    act(() => void runCommand(CONNECT_TOOL))
    expect(holds()).toEqual([SHAPE, CONNECT, TEXT, 'the picker', PLAY])
    act(() => useUI.setState({ factoryView: 'story' }))
    expect([picker(), holds()]).toEqual([null, [SHAPE, CONNECT, TEXT]])
    act(() => useUI.setState({ factoryView: 'build' }))
    expect([picker(), holds()]).toEqual([null, [SHAPE, CONNECT, TEXT, PLAY]])
  })

  it('opens its list as it comes, after the turn, where the command that chooses a scenario asked for it; a line that is taken out of the page and drawn again while the picker stands, as at a hidden interface shown again, opens no list', () => {
    act(() => page.root.render(<ToolLine />))
    act(() => void runCommand(CHOOSE))
    const list = () => picker()!.querySelector('button')!.getAttribute('aria-expanded')
    expect(list()).toBe('false')
    act(() => void vi.advanceTimersByTime(1))
    expect(list()).toBe('true')
    act(() => page.root.render(null))
    act(() => page.root.render(<ToolLine />))
    act(() => void vi.advanceTimersByTime(1))
    expect([holds(), list()]).toEqual([[SHAPE, CONNECT, TEXT, 'the picker', PLAY], 'false'])
  })

  it('comes with the name’s field in its place where “Rename the scenario” asked for it, on a scenario of the drawing’s own, and opens no list', () => {
    act(() => page.root.render(<ToolLine />))
    act(() => void runCommand('scenario.new'))
    act(() => void runCommand('scenario.rename'))
    act(() => void vi.advanceTimersByTime(1))
    expect([holds(), picker()!.querySelector('input') !== null, picker()!.querySelector('button[aria-expanded="true"]')]).toEqual([[SHAPE, CONNECT, TEXT, 'the picker', PLAY], true, null])
  })

  it('is not asked for of the tool line in another place, whose place line keeps the picker, nor on a plain diagram (a guard)', () => {
    act(() => page.root.render(<ToolLine />))
    act(() => useUI.setState({ factoryView: 'observe' }))
    act(() => void runCommand(CHOOSE))
    expect([picker(), holds()]).toEqual([null, [SHAPE, CONNECT, TEXT]])
  })
})

describe('“Play” on the tool line of the simple UI', () => {
  /** A drawing of the engine's test kit on the stage: its shapes take part in a run, and its connectors are hand-offs. */
  const drawn = (shapes: readonly string[], connectors: readonly (readonly [string, string])[] = []) =>
    act(() => useDoc.getState().setDocument(factoryDoc(shapes.map((id) => ({ id })), connectors.map(([from, to]) => ({ id: `${from}-${to}`, from, to })))))
  /** The drawing on the stage with the data flow of every connector off: no dot would travel along one, so its flows do not play alone. */
  const noDataFlows = () =>
    act(() => {
      for (const id of Object.keys(useDoc.getState().doc.edges)) useDoc.getState().updateEdge(id, { flow: { enabled: false } })
    })
  const CONNECTED = [['a', 'b'], [['a', 'b']]] as const
  /** A lone shape that stands first in reading order, where work then starts, and two connected ones. */
  const LONE_FIRST = [['alone', 'a', 'b'], [['a', 'b']]] as const
  const run = () => useRun.getState()
  const grey = () => play()?.getAttribute('aria-disabled') === 'true'
  const isLit = () => play()?.getAttribute('aria-pressed') === 'true'
  /** Every word of the line, in its order. */
  const allWords = () => [...(line()?.querySelectorAll('.k-btn__label') ?? [])].map((word) => word.textContent)
  let ran: string[]
  let off: () => void

  beforeEach(() => {
    ran = []
    off = onCommandRan((id) => void ran.push(id))
  })

  afterEach(() => {
    off()
    act(() => {
      run().pause()
      takeRunOff()
    })
  })

  it('stands in Build alone, the line’s fourth, after the three tools: one word on it, its command’s own title as its name, no key printed on it; no other place and no plain diagram has it', () => {
    act(() => page.root.render(<ToolLine />))
    drawn(...CONNECTED)
    expect(allWords()).toEqual([SHAPE, CONNECT, TEXT, PLAY])
    expect([play()!.getAttribute('aria-label'), play()!.getAttribute('data-command'), play()!.querySelector('kbd'), play()!.className]).toEqual([getCommand(PLAY_OR_PAUSE)!.title, PLAY_OR_PAUSE, null, expect.stringMatching(/\bk-btn--default\b.*\blean-tools__button\b/)])
    for (const elsewhere of [{ factoryView: 'observe' }, { factoryView: 'story' }, { appMode: 'basic', factoryView: 'build' }] as const) {
      act(() => useUI.setState(elsewhere))
      expect([play(), allWords()], JSON.stringify(elsewhere)).toEqual([null, [SHAPE, CONNECT, TEXT]])
    }
    act(() => useUI.setState({ appMode: 'factory', factoryView: 'build' }))
    expect(allWords()).toEqual([SHAPE, CONNECT, TEXT, PLAY])
  })

  it('is grey on an empty drawing, with one shape and with two that nothing connects: by `aria-disabled`, not disabled for the browser; its tip ends in why; a press says that one sentence, once however often it is pressed, runs no command and makes no run', () => {
    act(() => page.root.render(<ToolLine />))
    const drawings: [string, string[]][] = [['an empty drawing', []], ['one shape', ['a']], ['two that nothing connects', ['a', 'b']]]
    for (const [name, shapes] of drawings) {
      drawn(shapes)
      expect([grey(), play()!.disabled, isLit(), atRest(play()!)], name).toEqual([true, false, false, tipOf(PLAY_OR_PAUSE).replace(' | ', ` ${NOTHING_TO_PLAY} | `)])
      press(play()!)
      press(play()!)
      expect([said(), ran, run().run, run().playing], name).toEqual([[NOTHING_TO_PLAY], [], null, false])
      act(() => useUI.setState({ toasts: [] }))
    }
  })

  it('is live on a drawing, with its tip as on every drawing: a press runs its command, starts something, lights it and says no sentence', () => {
    act(() => page.root.render(<ToolLine />))
    drawn(...CONNECTED)
    const tip = atRest(play()!)
    expect([grey(), isLit(), atRest(play()!)]).toEqual([false, false, tip])
    press(play()!)
    expect([ran, startedSomething(), isLit(), said()]).toEqual([[PLAY_OR_PAUSE], true, true, []])
  })

  it('is live on a drawing that shows a loop: a press starts something and lights it, the next press pauses it, and no sentence is said', () => {
    act(() => page.root.render(<ToolLine />))
    drawn(...CONNECTED)
    act(() => void useDoc.getState().addHomeLoop({ home: 'a', end: 'b' }))
    expect([grey(), isLit()]).toEqual([false, false])
    press(play()!)
    expect([grey(), isLit(), startedSomething(), somethingPlays(), said()]).toEqual([false, true, true, true, []])
    press(play()!)
    expect([grey(), isLit(), somethingPlays(), said()]).toEqual([false, false, false, []])
  })

  it('stays live on a drawing while a run comes and goes', () => {
    act(() => page.root.render(<ToolLine />))
    drawn(...CONNECTED)
    const live = [grey()]
    act(() => run().stepForward())
    live.push(grey())
    act(() => takeRunOff())
    live.push(grey())
    expect(live).toEqual([false, false, false])
    press(play()!)
    expect([ran, run().playing]).toEqual([[PLAY_OR_PAUSE], true])
  })

  it('is grey with a sentence exactly where the key of Play would say that sentence, state by state', () => {
    act(() => page.root.render(<ToolLine />))
    const states: [string, () => void][] = [
      ['no loop', () => {}],
      ['a loop', () => act(() => void useDoc.getState().addHomeLoop({ home: 'a', end: 'b' }))],
      ['a loop that less motion holds', () => {
        vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('prefers-reduced-motion') }))
        act(() => void useDoc.getState().addHomeLoop({ home: 'a', end: 'b' }))
      }],
      ['a run on the stage', () => act(() => run().stepForward())],
    ]
    for (const [name, lay] of states) {
      act(() => takeRunOff())
      drawn(...CONNECTED)
      lay()
      act(() => useUI.setState({ toasts: [] }))
      const tip = atRest(play()!)
      const greySays = grey() ? [LESS_MOTION_HOLDS_LOOPS].filter((sentence) => tip.includes(sentence)) : []
      expect(greySays.length, name).toBe(grey() ? 1 : 0)
      act(() => void runCommand(PLAY_OR_PAUSE))
      expect(said(), name).toEqual(greySays)
      act(() => {
        run().pause()
        void runCommand('run.restart')
      })
      vi.unstubAllGlobals()
    }
  })

  it('is live on two shapes with one loop and no connector: a press plays the loops alone and lights it, with no run made and nothing said; the next press pauses', () => {
    act(() => page.root.render(<ToolLine />))
    drawn(['a', 'b'])
    act(() => void useDoc.getState().addHomeLoop({ home: 'a', end: 'b' }))
    expect([grey(), isLit()]).toEqual([false, false])
    press(play()!)
    expect([grey(), isLit(), somethingPlays(), run().run, said()]).toEqual([false, true, true, null, []])
    press(play()!)
    expect([grey(), isLit(), somethingPlays(), run().run, said()]).toEqual([false, false, false, null, []])
  })

  /** A box that uses a database on the stage: a resource in use hands no work on, and data flows along it unless it is turned off. */
  const boxUsesDatabase = (flow: 'data flows' | 'data flow off' = 'data flows') =>
    act(() => {
      const doc = docOf([{ id: 'box', label: 'Box', sim: { rate: 4 } }, { id: 'data', x: 240, label: 'Database' }], [{ id: 'uses', source: 'box', target: 'data' }])
      doc.edges.uses.factory = { role: 'uses' }
      if (flow === 'data flow off') doc.edges.uses.flow = { ...doc.edges.uses.flow, enabled: false }
      useDoc.getState().setDocument(doc)
    })

  it('is live on a box that uses a database, where no piece of work would take a step and the connector carries data: a press plays the flows alone and lights it, with no run made and nothing said; the next press ends them', () => {
    act(() => page.root.render(<ToolLine />))
    boxUsesDatabase()
    expect([grey(), isLit(), atRest(play()!)]).toEqual([false, false, tipOf(PLAY_OR_PAUSE)])
    press(play()!)
    expect([grey(), isLit(), useLoopsAlone.getState().flows, ran, run().run, said()]).toEqual([false, true, true, [PLAY_OR_PAUSE], null, []])
    press(play()!)
    expect([grey(), isLit(), useLoopsAlone.getState().flows, run().run, said()]).toEqual([false, false, false, null, []])
  })

  /** A connector that comes between two shapes that stay out of a run by a change that is no drag, as the app notes it; the answer lets it stand. */
  function connectorComes(): { fires: string; stands: () => void } {
    const CAME = 70_000
    const now = vi.spyOn(performance, 'now').mockReturnValue(CAME)
    // The listener of the app, started before the line is drawn: it notes an arrival at the change itself.
    const stop = startLiveChanges()
    onTestFinished(() => {
      stop()
      resetLiveChanges()
    })
    act(() => page.root.render(<ToolLine />))
    act(() => useDoc.getState().setDocument(docOf([{ id: 'kiln', concept: 'threat-process' }, { id: 'shelf', x: 240, concept: 'threat-data-store' }])))
    expect(grey()).toBe(true)
    let fires = ''
    act(() => void (fires = useDoc.getState().addEdge({ source: 'kiln', target: 'shelf' })!))
    return { fires, stands: () => void now.mockReturnValue(CAME + ARRIVE_MS + 1) }
  }
  const dotsAlong = (connector: string): number => flowEngine.packets.filter((dot) => dot.edgeId === connector).length

  it('is live from the moment a connector comes between two shapes that stay out of a run by a change that is no drag, and once the connector has drawn itself in with no further change of the drawing: a press then sends a dot along it, with no run made and nothing said', () => {
    const { fires, stands } = connectorComes()
    expect([edgeArrival(fires) < 1, grey()]).toEqual([true, false])
    stands()
    expect([edgeArrival(fires) < 1, grey()]).toEqual([false, false])
    press(play()!)
    act(() => advanceFlow(1 / 30, true))
    expect([ran, dotsAlong(fires) > 0, said(), run().run]).toEqual([[PLAY_OR_PAUSE], true, [], null])
  })

  it('pressed while that connector still draws itself in, is lit at once with no run made and nothing said; the dot leaves in the first frame in which the connector stands', () => {
    const { fires, stands } = connectorComes()
    press(play()!)
    act(() => advanceFlow(1 / 30, true))
    expect([edgeArrival(fires) < 1, isLit(), dotsAlong(fires), ran, said(), run().run]).toEqual([true, true, 0, [PLAY_OR_PAUSE], [], null])
    stands()
    act(() => advanceFlow(1 / 30, true))
    expect([isLit(), dotsAlong(fires), said(), run().run]).toEqual([true, 1, [], null])
  })

  it('is live on two shapes that stay out of a run once a person has joined them in AI factory: a press sends a dot along the connector, with no run made and nothing said', () => {
    act(() => page.root.render(<ToolLine />))
    act(() => useDoc.getState().setDocument(docOf([{ id: 'gauge', concept: 'threat-process' }, { id: 'vault', x: 240, concept: 'threat-data-store' }])))
    expect(grey()).toBe(true)
    let joint: string | null = null
    act(() => void (joint = connectShapes('gauge', 'vault', 'auto', false)))
    expect([joint !== null, grey()]).toEqual([true, false])
    press(play()!)
    act(() => advanceFlow(1 / 30, true))
    expect([ran, flowEngine.packets.filter((dot) => dot.edgeId === joint).length > 0, said(), run().run]).toEqual([[PLAY_OR_PAUSE], true, [], null])
  })

  it('is live and unlit again once the wave of that press has ended by itself, as the full interface shows Play then; a press plays the wave again and lights it', () => {
    act(() => page.root.render(<ToolLine />))
    boxUsesDatabase()
    press(play()!)
    expect([grey(), isLit(), waveUnderWay()]).toEqual([false, true, true])
    act(() => {
      for (let frame = 0; frame < (WAVE_BOUND_SECONDS / 2) * 30; frame++) advanceFlow(1 / 30, true)
    })
    expect([grey(), isLit(), waveUnderWay(), useLoopsAlone.getState(), getCommand(PLAY_OR_PAUSE)?.checked?.(), atRest(play()!), said()]).toEqual([false, false, false, { playing: false, flows: false }, false, tipOf(PLAY_OR_PAUSE), []])
    press(play()!)
    expect([grey(), isLit(), waveUnderWay(), run().run, said()]).toEqual([false, true, true, null, []])
  })

  it('stays live on two shapes that stay out of a run and one connector while the empty run that a step key makes stands on the stage: a press sends the wave beside it and says no sentence', () => {
    act(() => page.root.render(<ToolLine />))
    act(() => useDoc.getState().setDocument(docOf([{ id: 'sorter', concept: 'threat-process' }, { id: 'ledger', x: 240, concept: 'threat-data-store' }], [{ id: 'files', source: 'sorter', target: 'ledger' }])))
    act(() => run().stepForward())
    expect([run().run?.items.length, run().beats, grey(), isLit(), atRest(play()!)]).toEqual([0, 0, false, false, tipOf(PLAY_OR_PAUSE)])
    press(play()!)
    expect([said(), ran, run().playing, isLit(), waveUnderWay()]).toEqual([[], [PLAY_OR_PAUSE], false, true, true])
  })

  it('is grey on that drawing while a run with no step stands on the stage, where a press would move nothing: its tip ends in why and a press says that sentence; live again once the run is off the stage', () => {
    act(() => page.root.render(<ToolLine />))
    boxUsesDatabase()
    act(() => run().stepForward())
    expect([run().run !== null, grey(), isLit(), atRest(play()!)]).toEqual([true, true, false, tipOf(PLAY_OR_PAUSE).replace(' | ', ` ${NOTHING_TO_PLAY} | `)])
    press(play()!)
    expect([said(), ran, run().playing, useLoopsAlone.getState().playing]).toEqual([[NOTHING_TO_PLAY], [], false, false])
    act(() => takeRunOff())
    expect([grey(), isLit()]).toEqual([false, false])
  })

  it('is grey on that drawing where nothing could move: with the data flow of its one connector off, and while the database is not among the shapes that are shown; live again with everything shown', () => {
    act(() => page.root.render(<ToolLine />))
    boxUsesDatabase('data flow off')
    expect([grey(), atRest(play()!)]).toEqual([true, tipOf(PLAY_OR_PAUSE).replace(' | ', ` ${NOTHING_TO_PLAY} | `)])
    press(play()!)
    expect([said(), ran, run().run, useLoopsAlone.getState().playing]).toEqual([[NOTHING_TO_PLAY], [], null, false])
    boxUsesDatabase()
    expect(grey()).toBe(false)
    act(() => useUI.setState({ shownNodeIds: ['box'] }))
    expect(grey()).toBe(true)
    act(() => useUI.setState({ shownNodeIds: null }))
    expect(grey()).toBe(false)
  })

  it('plays that drawing in the 3D view too and through a turn of the view; it is grey where less motion is asked of the system, with the sentence that says so', () => {
    act(() => page.root.render(<ToolLine />))
    drawn(['a', 'b'])
    act(() => void useDoc.getState().addHomeLoop({ home: 'a', end: 'b' }))
    act(() => useUI.setState({ viewMode: '3d' }))
    expect(grey()).toBe(false)
    press(play()!)
    expect([grey(), isLit(), somethingPlays(), said(), run().run]).toEqual([false, true, true, [], null])
    act(() => useUI.setState({ viewMode: '2d' }))
    expect([grey(), isLit(), somethingPlays(), said(), run().run]).toEqual([false, true, true, [], null])
    press(play()!)
    expect([grey(), isLit(), somethingPlays()]).toEqual([false, false, false])
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('prefers-reduced-motion') }))
    drawn(['a', 'b'])
    act(() => void useDoc.getState().addHomeLoop({ home: 'a', end: 'b' }))
    press(play()!)
    expect([grey(), isLit(), said(), run().run]).toEqual([true, false, [LESS_MOTION_HOLDS_LOOPS], null])
    vi.unstubAllGlobals()
  })

  it('is grey where the work would start at a shape that leads nowhere, a lone shape before two connected ones, and no connector carries data: its tip ends in the sentence that names that shape; a press says that sentence, once however often it is pressed, runs no command and makes no run; once a hand-off leaves the lone shape it is live', () => {
    act(() => page.root.render(<ToolLine />))
    drawn(...LONE_FIRST)
    noDataFlows()
    const why = nothingToPlayFrom('“alone”')
    expect([grey(), play()!.disabled, isLit(), atRest(play()!)]).toEqual([true, false, false, tipOf(PLAY_OR_PAUSE).replace(' | ', ` ${why} | `)])
    press(play()!)
    press(play()!)
    expect([said(), ran, run().run, run().playing]).toEqual([[why], [], null, false])
    drawn(LONE_FIRST[0], [...LONE_FIRST[1], ['alone', 'a']])
    noDataFlows()
    expect(grey()).toBe(false)
  })

  it('is live on that drawing while its hand-off carries data: a press plays the flows alone, makes no run and says nothing', () => {
    act(() => page.root.render(<ToolLine />))
    drawn(...LONE_FIRST)
    expect([grey(), atRest(play()!)]).toEqual([false, tipOf(PLAY_OR_PAUSE)])
    press(play()!)
    expect([isLit(), useLoopsAlone.getState().flows, run().run, said()]).toEqual([true, true, null, []])
    press(play()!)
    expect([isLit(), grey()]).toEqual([false, false])
  })

  it('names that shape as the stage draws it: by the name that the phase in hand gives it, and by the name of the file with no phase in hand', () => {
    act(() => page.root.render(<ToolLine />))
    drawn(...LONE_FIRST)
    noDataFlows()
    act(() =>
      useDoc.getState().apply((doc) => {
        doc.phases = [{ id: 'p1', name: 'First' }, { id: 'p2', name: 'Later' }]
        doc.nodes.alone.later = [{ from: 'p2', label: 'Mail slot' }]
      }),
    )
    const phase = (id: string | null) => act(() => useUI.getState().showPhase(id))
    onTestFinished(() => phase(null))
    const says = (shape: string) => tipOf(PLAY_OR_PAUSE).replace(' | ', ` ${nothingToPlayFrom(shape)} | `)
    expect(atRest(play()!)).toBe(says('“alone”'))
    phase('p2')
    expect(atRest(play()!)).toBe(says('“Mail slot”'))
    phase(null)
    expect(atRest(play()!)).toBe(says('“alone”'))
  })

  it('names that shape by the word of its kind where its name shows nothing: no name, blanks alone, a mark that nobody sees; a name of two lines is said on one, between quotation marks', () => {
    act(() => page.root.render(<ToolLine />))
    const tipWith = (label: string) => {
      act(() => useDoc.getState().setDocument(factoryDoc([{ id: 'alone', label }, { id: 'a' }, { id: 'b' }], [{ id: 'a-b', from: 'a', to: 'b' }])))
      noDataFlows()
      return atRest(play()!)
    }
    const says = (shape: string) => tipOf(PLAY_OR_PAUSE).replace(' | ', ` ${nothingToPlayFrom(shape)} | `)
    for (const label of ['', '   ', '\u200b', '\u200e \n']) expect(tipWith(label), JSON.stringify(label)).toBe(says(kindName(useDoc.getState().doc.nodes.alone)))
    expect(tipWith('Order\nservice')).toBe(says('“Order service”'))
  })

  it('hears the scenario in hand as well as the drawing: on that drawing it is live once a scenario whose work starts at a connected shape is taken in hand, and grey again with the scenario that was in hand before', () => {
    act(() => page.root.render(<ToolLine />))
    drawn(...LONE_FIRST)
    noDataFlows()
    const before = openScenario().id
    let fromA = ''
    act(() => void (fromA = useDoc.getState().addScenario({ name: 'From a', starts: [{ at: { node: 'a' }, when: 0 }] })))
    const greyWith = (inHand: string) => {
      act(() => useUI.getState().setScenario(inHand))
      return grey()
    }
    expect([greyWith(fromA), greyWith(before), greyWith(fromA)]).toEqual([false, true, false])
  })

  it('with two connected shapes is live and says its command’s title, its second line and the key Space; a press plays, by the command of that key, and the button is lit under the same word; a second press pauses, and it stands unlit and live', () => {
    act(() => page.root.render(<ToolLine />))
    drawn(...CONNECTED)
    expect([grey(), isLit(), atRest(play()!), tipOf(PLAY_OR_PAUSE).split(' | ')[1]]).toEqual([false, false, tipOf(PLAY_OR_PAUSE), 'Space'])
    press(play()!)
    expect([run().playing, run().run !== null, isLit(), grey(), allWords()[3], ran, said()]).toEqual([true, true, true, false, PLAY, [PLAY_OR_PAUSE], []])
    press(play()!)
    expect([run().playing, isLit(), grey(), allWords()[3], ran]).toEqual([false, false, false, PLAY, [PLAY_OR_PAUSE, PLAY_OR_PAUSE]])
  })

  it('stands in for the run bar at rest: while it is in the page and no run is on the stage the bar’s part is away; with a run that was played the bar’s part is there; in another place, where the line holds no “Play”, and once the line has left the page, it is there too', () => {
    const bar = () => partShown('playbackBar')
    expect(bar()).toBe(true)
    act(() => page.root.render(<ToolLine />))
    drawn(...CONNECTED)
    expect(bar()).toBe(false)
    press(play()!)
    expect([run().run !== null, bar()]).toEqual([true, true])
    act(() => takeRunOff())
    expect(bar()).toBe(false)
    act(() => useUI.setState({ factoryView: 'observe' }))
    expect([play(), bar()]).toEqual([null, true])
    act(() => useUI.setState({ factoryView: 'build' }))
    expect(bar()).toBe(false)
    act(() => page.root.render(null))
    expect(bar()).toBe(true)
  })

  it('pauses a run that plays where nothing can be played: played by its key on one shape, the button is lit and live, and a press pauses it; paused, it is grey again', () => {
    act(() => page.root.render(<ToolLine />))
    drawn(['a'])
    act(() => void runCommand(PLAY_OR_PAUSE))
    expect([run().playing, isLit(), grey()]).toEqual([true, true, false])
    press(play()!)
    expect([run().playing, isLit(), grey(), said()]).toEqual([false, false, true, []])
  })
})

describe('the words of what is pressed on the tool line of the simple UI', () => {
  const RENAME = 'edit.text'
  const DELETE = 'edit.delete'
  const holder = () => line()?.querySelector<HTMLElement>('[data-testid="lean-pressed"]') ?? null
  const held = () => [...(holder()?.querySelectorAll<HTMLButtonElement>('button') ?? [])]
  /** The word that is the button of a command. */
  const wordOf = (command: string) => held().find((word) => word.getAttribute('data-command') === command)!
  const bar = () => page.host.querySelector('[data-testid="selection-toolbar"]')
  const titleOf = (id: string): string => getCommand(id)!.title
  /** What the button of a command says at a rest: its title, its second line where it has one, and its first key, whose caps stand one after the other. */
  const tip = (id: string): string => `${titleOf(id)}.${commandHint(id) ? ` ${commandHint(id)}.` : ''} | ${formatChord(getCommand(id)!.keys![0]).replaceAll('+', '')}`
  /** One shape of the drawing pressed, as a press on it selects it. */
  const pressOne = (): string => {
    const [id] = Object.keys(useDoc.getState().doc.nodes)
    act(() => useUI.getState().select({ nodeIds: [id], edgeIds: [] }))
    return id
  }
  let ran: string[]
  let off: () => void

  beforeEach(() => {
    ran = []
    off = onCommandRan((id) => void ran.push(id))
  })

  afterEach(() => {
    off()
    pressedWords.work = true
  })

  it('the words stand in a holder of their own after Play, and none wears the class of the line’s tools: with a shape pressed the line’s three and Play are read as with nothing pressed (a guard)', () => {
    act(() => page.root.render(<ToolLine />))
    const lineReads = () => [words(), lit(), runs(), play()?.textContent, play()?.getAttribute('aria-pressed')]
    const withNothingPressed = lineReads()
    expect([holder(), words(), play()?.textContent]).toEqual([null, [SHAPE, CONNECT, TEXT], PLAY])
    pressOne()
    expect([line()!.lastElementChild === holder(), holder()!.previousElementSibling === play()]).toEqual([true, true])
    expect([holder()!.tagName, holder()!.className, holder()!.getAttribute('role'), holder()!.getAttribute('aria-label')]).toEqual(['DIV', 'lean-pressed', 'group', FOLDED_TOOLS])
    // The example's first shape has rows of a run: the word that opens them stands before the word that opens its colours, and that before “Delete”.
    expect(held().map((word) => word.textContent)).toEqual([titleOf(RENAME), WHAT_IT_DOES, PART_TITLE.colours, titleOf(DELETE), MORE])
    expect(held().map((word) => [word.classList.contains('lean-pressed__button'), word.classList.contains('lean-tools__button')])).toEqual([[true, false], [true, false], [true, false], [true, false], [true, false]])
    expect(lineReads()).toEqual(withNothingPressed)
    // Where a run is read the line has no “Play”, and the holder follows the three with the button of a breakpoint and “More”.
    act(() => useUI.setState({ factoryView: 'observe' }))
    expect([held().map((word) => word.textContent), words(), line()!.lastElementChild === holder()]).toEqual([[titleOf(BREAKPOINT), MORE], [SHAPE, CONNECT, TEXT], true])
  })

  it('Rename and Delete are the buttons of their commands: each says its command’s title on it and, at a rest, the title, the second line and the key; a press runs the command and leaves the keyboard on the drawing', () => {
    act(() => page.root.render(<ToolLine />))
    const id = pressOne()
    const [rename, remove] = [RENAME, DELETE].map(wordOf)
    expect([rename, remove].map((word) => [word.querySelector('.k-btn__label')?.textContent, word.getAttribute('data-command'), word.querySelector('kbd'), word.disabled])).toEqual([[titleOf(RENAME), RENAME, null, false], [titleOf(DELETE), DELETE, null, false]])
    for (const word of [rename, remove]) expect(word.className).toMatch(/\bk-btn\b.*\bk-btn--default\b/)
    expect([atRest(rename), atRest(remove)]).toEqual([tip(RENAME), tip(DELETE)])
    for (const command of [RENAME, DELETE]) expect(isFunctionKey(getCommand(command)!.keys![0]), command).toBe(false)
    // A press of the pointer takes the keyboard nowhere: the press itself is kept from moving it.
    for (const word of [rename, remove]) {
      const down = new MouseEvent('mousedown', { bubbles: true, cancelable: true })
      act(() => void word.dispatchEvent(down))
      expect(down.defaultPrevented, word.textContent ?? '').toBe(true)
    }
    press(rename)
    expect([ran, useUI.getState().editing]).toEqual([[RENAME], { type: 'node', id }])
    // The words stand through the typed name, and “Delete” then deletes the shape whose name is open.
    press(wordOf(DELETE))
    expect([ran, useDoc.getState().doc.nodes[id], holder()]).toEqual([[RENAME, DELETE], undefined, null])
  })

  it('at a rest the button of a command shows the key that the registry shows for it: a command that leads with a function key shows its first key on no function key; a command that leads with another key shows that one', () => {
    const rename = getCommand(RENAME)!
    const [said, leads] = [tip(RENAME), rename.keys![0]]
    // The same keys, a function key first: every key still runs the command.
    act(() => registerCommands([{ ...rename, keys: ['F2', ...rename.keys!.filter((key) => key !== 'F2')] }]))
    expect([getCommand(RENAME)!.keys![0], liveChord(RENAME)]).toEqual(['F2', leads])
    act(() => page.root.render(<ToolLine />))
    pressOne()
    expect([atRest(wordOf(RENAME)), atRest(wordOf(DELETE))]).toEqual([said, tip(DELETE)])
  })

  it('where a run is read the button of the breakpoint’s command stands directly before More for a pressed shape: its title on it and, at a rest, the title, the second line and the key that the registry shows, which is on no function key; a press sets the breakpoint, says nothing, and the word reads the command’s other title; a second press clears it and says so; over a text it is greyed for a person by `aria-disabled`, its tip ends in the command’s own reason, and a press says that reason, once however often it is pressed, and sets nothing', () => {
    const doc = createDocument('A run is read')
    doc.nodes.a = createNode({ id: 'a', layerId: doc.layers[0].id, kind: 'box', label: 'Alpha' })
    doc.nodes.words = createNode({ id: 'words', layerId: doc.layers[0].id, kind: 'text', x: 600, label: 'A title' })
    act(() => useDoc.getState().setDocument(doc))
    act(() => useUI.setState({ factoryView: 'observe' }))
    act(() => page.root.render(<ToolLine />))
    const pressed = (id: string) => act(() => useUI.getState().select({ nodeIds: [id], edgeIds: [] }))
    const breakpoint = () => wordOf(BREAKPOINT)
    const set = () => [...breakpointsNow(useDoc.getState().doc)]
    /** What the word says at a rest, as the command says it at that moment: its title, its second line, and the caps of the key that the registry shows. */
    const atItsRest = () => `${titleOf(BREAKPOINT)}. ${commandHint(BREAKPOINT)}. | ${formatChord(liveChord(BREAKPOINT)!).replaceAll('+', '')}`
    pressed('a')
    const toSet = titleOf(BREAKPOINT)
    expect(held().map((word) => [word.textContent, word.getAttribute('data-command'), word.classList.contains('lean-pressed__button')])).toEqual([[toSet, BREAKPOINT, true], [MORE, null, true]])
    expect([breakpoint().querySelector('.k-btn__label')?.textContent, breakpoint().getAttribute('aria-disabled'), breakpoint().disabled, breakpoint().getAttribute('aria-pressed')]).toEqual([toSet, null, false, null])
    // The command leads with a function key, which a Mac's keyboard reaches only with fn held: the tip shows its other key.
    const shown = liveChord(BREAKPOINT)!
    expect([isFunctionKey(getCommand(BREAKPOINT)!.keys![0]), isFunctionKey(shown), getCommand(BREAKPOINT)!.keys!.includes(shown)]).toEqual([true, false, true])
    expect(atRest(breakpoint())).toBe(atItsRest())
    // A press sets it: the sign on the stage says so, and no message; the word now says what the next press does.
    press(breakpoint())
    const toClear = titleOf(BREAKPOINT)
    expect([set(), ran, said(), toClear === toSet, breakpoint().textContent, atRest(breakpoint())]).toEqual([['a'], [BREAKPOINT], [], false, toClear, atItsRest()])
    expect(useUI.getState().selection.nodeIds).toEqual(['a'])
    // A second press clears it and says what a clear says; the word reads its first title again.
    press(breakpoint())
    expect([set(), ran, said().length, breakpoint().textContent]).toEqual([[], [BREAKPOINT, BREAKPOINT], 1, toSet])
    // A text takes no breakpoint: the word is grey, the pointer and the keyboard still reach it, and it says why.
    act(() => useUI.setState({ toasts: [] }))
    pressed('words')
    const why = asSentence(commandUnavailable(BREAKPOINT) ?? '')
    expect(why).not.toBe('')
    expect([breakpoint().getAttribute('aria-disabled'), breakpoint().disabled, atRest(breakpoint())]).toEqual(['true', false, atItsRest().replace(' | ', ` ${why} | `)])
    act(() => breakpoint().focus())
    expect(document.activeElement).toBe(breakpoint())
    press(breakpoint())
    press(breakpoint())
    expect([said(), ran, set()]).toEqual([[why], [BREAKPOINT, BREAKPOINT], []])
  })

  it('Put in… is the button of its command over shapes of one layer: live, at a rest its title, its second line and its key, and a press opens its menu; over shapes of two layers, where the command cannot run, it is greyed for a person by `aria-disabled` and not disabled for the browser: the keyboard reaches it, its tip ends in the command’s own reason, and a press says that reason, once however often it is pressed, and runs nothing', () => {
    const PUT_IN = 'shape.putIn'
    const doc = createDocument('Two layers')
    doc.layers.push(createLayer('Upper', 1, 'upper'))
    doc.nodes.a = createNode({ id: 'a', layerId: doc.layers[0].id, kind: 'box', label: 'Alpha' })
    doc.nodes.b = createNode({ id: 'b', layerId: doc.layers[0].id, kind: 'box', x: 300, label: 'Beta' })
    doc.nodes.c = createNode({ id: 'c', layerId: 'upper', kind: 'box', x: 600, label: 'Gamma' })
    act(() => useDoc.getState().setDocument(doc))
    act(() => page.root.render(<ToolLine />))
    const pressed = (...ids: string[]) => act(() => useUI.getState().select({ nodeIds: ids, edgeIds: [] }))
    const putIn = () => wordOf(PUT_IN)
    /** Its title ends in the three dots and takes no full stop after them. */
    const atItsRest = `${titleOf(PUT_IN)} ${commandHint(PUT_IN)}. | ${formatChord(getCommand(PUT_IN)!.keys![0]).replaceAll('+', '')}`
    // One layer: the word is live and says no reason.
    pressed('a', 'b')
    expect([putIn().textContent, putIn().getAttribute('aria-disabled'), putIn().disabled, atRest(putIn())]).toEqual([titleOf(PUT_IN), null, false, atItsRest])
    // Two layers: no one zone goes round them. Greyed, and the browser still lets the pointer and the keyboard reach the word.
    pressed('a', 'c')
    const why = asSentence(commandUnavailable(PUT_IN) ?? '')
    expect(why).toBe('These shapes stand on 2 layers: select shapes of one layer.')
    expect([putIn().getAttribute('aria-disabled'), putIn().disabled, atRest(putIn())]).toEqual(['true', false, atItsRest.replace(' | ', ` ${why} | `)])
    act(() => putIn().focus())
    expect(document.activeElement).toBe(putIn())
    press(putIn())
    press(putIn())
    expect([said(), ran, usePutIn.getState().menu]).toEqual([[why], [], null])
    // One layer again: a press runs the command, which opens its menu, and says nothing.
    act(() => useUI.setState({ toasts: [] }))
    pressed('a', 'b')
    press(putIn())
    expect([said(), ran, usePutIn.getState().menu !== null]).toEqual([[], [PUT_IN], true])
    act(() => usePutIn.setState({ menu: null }))
  })
  it('a group of words that throws is taken out with its boundary in the same turn: the line’s four stand on, the bar stood over the shape and stands, and one sentence says so, once; the switch to the advanced UI and back brings the words again', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    startToolLineFault()
    const draw = () =>
      act(() =>
        page.root.render(
          <>
            <SelectionToolbar />
            <ToolLine />
          </>,
        ),
      )
    const four = () => [...words(), play()?.textContent]
    draw()
    pressOne()
    expect([holder() !== null, bar() !== null, four(), said()]).toEqual([true, true, [SHAPE, CONNECT, TEXT, PLAY], []])
    pressedWords.work = false
    draw()
    expect([holder(), bar() !== null, four(), said()]).toEqual([null, true, [SHAPE, CONNECT, TEXT, PLAY], [PRESSED_WORDS_STOPPED]])
    expect(page.host.querySelector('.boundary-error')).toBeNull()
    // Drawn again, they stay out, the bar stays, and nothing more is said.
    pressedWords.work = true
    draw()
    expect([holder(), bar() !== null, said()]).toEqual([null, true, [PRESSED_WORDS_STOPPED]])
    act(() => chooseShell('full'))
    act(() => chooseShell('lean'))
    expect([holder() !== null, bar() !== null, four(), said()]).toEqual([true, true, [SHAPE, CONNECT, TEXT, PLAY], [PRESSED_WORDS_STOPPED]])
  })
})
