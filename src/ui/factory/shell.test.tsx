// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { HOVER_DELAY } from '../kit/Tooltip'
import { factoryCommands } from '../../commands/defs/factory'
import { commandHint, splitDefs } from '../../commands/meta'
import { getCommand, installHotkeys, registerCommands, setSingleKeysEnabled, unregisterCommands } from '../../commands/registry'
import type { Command } from '../../commands/registry'
import { chipWords, engine, factoryGraph, openScenario, useRun } from '../../factory'
import { createDocument } from '../../model/defaults'
import { createScenario, factoryOf } from '../../model/factory'
import type { FactoryRun } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { putCardAway } from '../../store/runDebug'
import { startStoreSync } from '../../store/sync'
import { useUI } from '../../store/uiStore'
import { Dock } from './Dock'
import { PLAY_KEY } from '../../factory/words/playKey'
import { PANEL_UNDER_DRAWING } from '../../factory/words/shellNames'
import { FactoryStrip } from './FactoryStrip'
import { InterfaceSwitch } from './InterfaceSwitch'
import { PlaybackBar } from './PlaybackBar'
import { focusDock, openFinding, openScenarioPicker, renameScenarioInHand, stopRenamingScenario, useShell } from './shell'
import { ARRIVING_FOR_A_DAY, ARRIVING_FOR_A_WEEK, COMPARE_AS_DRAWN_TITLE, KEEP_PATH_TITLE } from './shellWords'
import { registerFactoryView } from './slots'
import { CARD_TITLE } from '../runDebug/words'
import { StageCard } from './StageCard'
import { ViewPanel } from './ViewPanel'

/**
 * The shell wired to the real stores, in a DOM without layout. Where things sit and how they look are checked
 * against the running app; this covers what each part shows and what pressing it does.
 */

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

/**
 * Whether the one shape selected is the one a story's own swap of diagrams left selected (src/commands/
 * storySelection.ts): the stage's doing, which needs a story stepping through a diagram inside a shape. A test
 * says so here; the commands and the shell both ask the one function.
 */
const story = vi.hoisted(() => ({ leftItSelected: false }))
vi.mock('../../commands/storySelection', async (original) => {
  const real = await original<typeof import('../../commands/storySelection')>()
  return { ...real, selectionIsTheStorys: () => story.leftItSelected || real.selectionIsTheStorys() }
})

let host: HTMLDivElement
let root: Root
let undo: Array<() => void> = []
const initialRun = useRun.getState()

startStoreSync()

// jsdom lays nothing out and so scrolls nothing: the kit's menu asks for its highlighted row to be in view.
Element.prototype.scrollIntoView ??= () => {}

function Shell() {
  return (
    <>
      <InterfaceSwitch />
      <FactoryStrip />
      <PlaybackBar />
      <StageCard />
      <Dock />
      <ViewPanel />
    </>
  )
}

const q = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector)
const all = (selector: string) => [...document.querySelectorAll<HTMLElement>(selector)]
const tabs = () => all('.factory-tabs [role="tab"]')
const barButton = (command: string) => q<HTMLButtonElement>(`[data-testid="playback-bar"] [data-command="${command}"]`)!
/** The commands of the bar's buttons, in the order they stand in it. */
const barCommands = () => all('[data-testid="playback-bar"] [data-command]').map((button) => button.dataset.command)

/** A record of one piece of work that came to an end: what the bar and the chip need of a run on the stage. */
const aRun = (ended = 2940, cost = 1.47): FactoryRun =>
  ({
    ended,
    part: 'lead',
    scenario: createScenario({ name: 'A working day' }),
    items: [],
    spans: [],
    names: {},
    totals: { started: 1, done: 1, failed: 0, dropped: 0, open: 0, leadTime: { typical: ended, slow: ended }, cost, costPerDone: cost },
  }) as unknown as FactoryRun

/**
 * One shape that takes part in a run: an agent on the first layer. Without one there is nothing to run. What the
 * runtime finds to say about a shape that stands alone is put aside: each test gives the advice it is about.
 */
function addAgent(label = 'Agent'): string {
  const store = useDoc.getState()
  const id = store.addNode({ kind: 'box', layerId: store.doc.layers[0].id, label, concept: 'agent' })
  useRun.setState({ advice: [] })
  return id
}

function click(el: HTMLElement): void {
  act(() => el.click())
}

function press(el: HTMLElement, key: string, init: KeyboardEventInit = {}): void {
  act(() => {
    el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init }))
  })
}

/** Types into a controlled input the way React expects to hear about it. */
function type(input: HTMLInputElement, text: string): void {
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
  act(() => {
    setValue?.call(input, text)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

beforeEach(() => {
  useDoc.getState().setDocument(createDocument('Test'))
  useUI.setState({
    appMode: 'factory',
    factoryView: 'build',
    showUI: true,
    scenarioId: null,
    dock: {
      build: { open: false, height: 240 },
      story: { open: false, height: 240 },
      simulate: { open: false, height: 240 },
      observe: { open: false, height: 240 },
      bottleneck: { open: false, height: 240 },
      movie: { open: false, height: 240 },
      phases: { open: false, height: 240 },
    },
  })
  useRun.setState(initialRun, true)
  stopRenamingScenario()
  undo = []
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<Shell />))
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  for (const take of undo) take()
})

describe('the view tabs', () => {
  it('lists the five views in their order, with the open one showing', () => {
    expect(tabs().map((tab) => tab.textContent)).toEqual(['Build', 'Story', 'Simulate', 'Observe', 'Bottleneck', 'Movie', 'Phases'])
    expect(tabs().map((tab) => tab.getAttribute('aria-selected'))).toEqual(['true', 'false', 'false', 'false', 'false', 'false', 'false'])
  })

  it('opens a view when its tab is pressed', () => {
    click(tabs()[2])
    expect(useUI.getState().factoryView).toBe('simulate')
    expect(tabs()[2].getAttribute('aria-selected')).toBe('true')
  })

  it('moves between the tabs with the arrow keys', () => {
    act(() => tabs()[0].focus())
    press(tabs()[0], 'ArrowRight')
    expect(useUI.getState().factoryView).toBe('story')
    // The last tab is the seventh view's: it is on the strip from the first paint, as the fifth is.
    press(tabs()[1], 'End')
    expect(useUI.getState().factoryView).toBe('phases')
    press(tabs()[4], 'ArrowLeft')
    expect(useUI.getState().factoryView).toBe('observe')
  })
})

describe('the scenario picker', () => {
  const button = () => q<HTMLButtonElement>('button.factory-picker__button')
  const field = () => q<HTMLInputElement>('input[aria-label="Scenario name"]')

  it('shows the name of the scenario in hand', () => {
    expect(button()?.textContent).toBe('A working day')
    act(() => {
      const id = useDoc.getState().addScenario({ name: 'Night shift' })
      useUI.getState().setScenario(id)
    })
    expect(button()?.textContent).toBe('Night shift')
  })

  it('lists the scenarios when it opens, the one in hand ticked, and takes the one that is chosen', () => {
    act(() => void useDoc.getState().addScenario({ name: 'Night shift', load: 'stream', about: 'Alarms after midnight.' }))
    click(button()!)
    const rows = all('[role="menu"] [role="menuitemcheckbox"]')
    expect(rows.map((row) => row.querySelector('.k-menu__label')?.textContent)).toEqual(['Night shift', 'A working day'])
    expect(rows.map((row) => row.getAttribute('aria-checked'))).toEqual(['true', 'false'])
    // Three parts, each in a place of its own: the name, what it holds in muted ink, what it is about.
    expect(rows[0].querySelector('.k-menu__note')?.textContent).toBe('work keeps arriving for a working day')
    expect(rows[0].querySelector('.k-menu__desc')?.textContent).toBe('Alarms after midnight.')
    expect(rows[1].querySelector('.k-menu__note')?.textContent).toBe('work keeps arriving for a working day')
    expect(rows[1].querySelector('.k-menu__desc')?.textContent).toMatch(/^Every source sends work/)
    click(rows[1])
    expect(useUI.getState().scenarioId).toBe('builtin:day')
    expect(button()?.textContent).toBe('A working day')
  })

  /** The rows of the list that are not scenarios, by what they say. */
  const actions = () => all('[role="menu"] [role="menuitem"]')
  const labels = (rows: HTMLElement[]) => rows.map((row) => row.querySelector('.k-menu__label')?.textContent)
  const off = (rows: HTMLElement[]) => rows.map((row) => row.getAttribute('aria-disabled') === 'true')
  /** Opens the list and, in it, "New": the rows of its submenu. */
  function openNew(): HTMLElement[] {
    click(button()!)
    const before = actions()
    click(before[0])
    return actions().filter((row) => !before.includes(row))
  }

  it('offers New, Duplicate, Rename and Delete, the last two not for a built-in scenario', () => {
    click(button()!)
    expect(labels(actions())).toEqual(['New', 'Duplicate', 'Rename', 'Delete'])
    expect(off(actions())).toEqual([false, false, true, true])
    // New opens a list of its own.
    expect(actions()[0].getAttribute('aria-haspopup')).toBe('menu')
  })

  it('keeps New, Duplicate, Rename and Delete in view while the scenarios scroll: they are the list\'s pinned group', () => {
    act(() => {
      for (let n = 1; n <= 12; n++) useDoc.getState().addScenario({ name: `Shift ${n}` })
    })
    click(button()!)
    const menu = q('[role="menu"]')!
    expect(menu.classList.contains('k-menu--pinned')).toBe(true)
    // The scenarios are in the part that scrolls, the built-in one with them; the four actions are under it.
    expect(all('.k-menu__scroll [role="menuitemcheckbox"]')).toHaveLength(13)
    expect(all('.k-menu__scroll [role="menuitem"]')).toHaveLength(0)
    expect(labels(all('.k-menu__pinned [role="menuitem"]'))).toEqual(['New', 'Duplicate', 'Rename', 'Delete'])
    expect(all('.k-menu__pinned [role="menuitemcheckbox"]')).toHaveLength(0)
  })

  it('opened with the pointer, starts the arrow keys from the scenario in hand, not from the top of the list', () => {
    act(() => {
      const ids = ['Early shift', 'Late shift', 'Night shift'].map((name) => useDoc.getState().addScenario({ name }))
      useUI.getState().setScenario(ids[1])
    })
    const lit = () => {
      const id = q('[role="menu"]')!.getAttribute('aria-activedescendant')
      return id ? document.getElementById(id)!.querySelector('.k-menu__label')?.textContent : null
    }
    /** A real mouse opens a menu on the press, with no row highlighted. */
    const openWithMouse = () => {
      const down = new MouseEvent('pointerdown', { bubbles: true, cancelable: true, button: 0 })
      Object.defineProperty(down, 'pointerType', { value: 'mouse' })
      act(() => void button()!.dispatchEvent(down))
      expect(lit()).toBeNull()
    }
    openWithMouse()
    press(q('[role="menu"]')!, 'ArrowDown')
    expect(lit()).toBe('Night shift')
    press(q('[role="menu"]')!, 'Escape')
    openWithMouse()
    press(q('[role="menu"]')!, 'ArrowUp')
    expect(lit()).toBe('Early shift')
    press(q('[role="menu"]')!, 'Escape')
    // Opened from the keyboard it starts on its first row, as every list does.
    click(button()!)
    expect(lit()).toBe('Early shift')
  })

  it('holds every way of making a scenario under New, and says which one "from what is here" would be', () => {
    expect(labels(openNew())).toEqual(['An empty scenario', 'From the path this run took', 'Work keeps arriving for a working day', 'Work keeps arriving for a working week'])
    press(q('[role="menu"]')!, 'Escape')
    act(() => useUI.getState().select({ nodeIds: [addAgent()] }))
    expect(labels(openNew())).toEqual(['An empty scenario', 'From the selection', 'Work keeps arriving for a working day', 'Work keeps arriving for a working week'])
    // A connector alone is a selection too: the scenario is told along it.
    press(q('[role="menu"]')!, 'Escape')
    act(() => useUI.getState().select({ edgeIds: ['e1'] }))
    expect(labels(openNew())[1]).toBe('From the selection')
  })

  it('lists a scenario with no "about" on one line: its name, and what it holds beside it', () => {
    act(() => void useDoc.getState().addScenario({ name: 'Night shift' }))
    click(button()!)
    const row = all('[role="menu"] [role="menuitemcheckbox"]')[0]
    expect(row.querySelector('.k-menu__note')?.textContent).toBe('one piece of work')
    expect(row.querySelector('.k-menu__desc')).toBeNull()
  })

  it('greys the ways that are commands and nothing else, while no command is registered', () => {
    // An empty scenario is the one the shell can make by itself (scenarios.ts).
    expect(off(openNew())).toEqual([false, true, true, true])
  })

  it('makes a new scenario whose name is ready to be typed, and keeps what is typed on Enter', () => {
    click(openNew()[0])
    expect(factoryOf(useDoc.getState().doc).scenarios.map((s) => s.name)).toEqual(['Scenario 1'])
    expect(field()?.value).toBe('Scenario 1')
    expect(document.activeElement).toBe(field())
    type(field()!, 'Night shift')
    press(field()!, 'Enter')
    expect(field()).toBeNull()
    expect(button()?.textContent).toBe('Night shift')
    expect(factoryOf(useDoc.getState().doc).scenarios.map((s) => s.name)).toEqual(['Night shift'])
  })

  it('puts the old name back on Escape', () => {
    act(() => {
      const id = useDoc.getState().addScenario({ name: 'Night shift' })
      useUI.getState().setScenario(id)
      renameScenarioInHand()
    })
    type(field()!, 'Something else')
    press(field()!, 'Escape')
    expect(field()).toBeNull()
    expect(button()?.textContent).toBe('Night shift')
  })

  describe('when the scenario is given another name while its field is open', () => {
    const store = () => useDoc.getState()
    let id = ''
    const nameNow = () => factoryOf(store().doc).scenarios.find((scenario) => scenario.id === id)?.name
    const givenAnother = () => act(() => store().updateScenario(id, { name: 'Late shift' }))

    beforeEach(() =>
      act(() => {
        id = store().addScenario({ name: 'Night shift' })
        useUI.getState().setScenario(id)
        renameScenarioInHand()
      }),
    )

    it.each([
      ['Enter', () => press(field()!, 'Enter')],
      ['a press elsewhere', () => act(() => field()!.blur())],
    ])('shows that name, whole selected, and keeps it on %s with nothing typed: no step of Undo is made', (_, leave) => {
      givenAnother()
      expect([field()!.value, field()!.selectionStart, field()!.selectionEnd]).toEqual(['Late shift', 0, 10])
      const steps = store().past.length
      leave()
      expect(field()).toBeNull()
      expect(nameNow()).toBe('Late shift')
      expect(store().past).toHaveLength(steps)
    })

    it('keeps that name on Escape, whatever was typed', () => {
      type(field()!, 'Half a na')
      givenAnother()
      expect(field()!.value).toBe('Half a na')
      press(field()!, 'Escape')
      expect(nameNow()).toBe('Late shift')
    })

    it('takes the first name again where a person typed it', () => {
      givenAnother()
      type(field()!, 'Night shift')
      press(field()!, 'Enter')
      expect(nameNow()).toBe('Night shift')
    })
  })

  /** Lets what was put off to "after this event" happen: the scripted click, and the look at where the keyboard is. */
  const later = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)))

  /** Opens the list as the hotkey does, closes it with Escape, and waits for the keyboard to settle. */
  async function hotkeyThenEscape(): Promise<void> {
    expect(openScenarioPicker()).toBe(true)
    await later()
    const menu = q('[role="menu"]')!
    expect(menu.getAttribute('data-keyboard')).toBe('true')
    press(menu, 'Escape')
    await later()
    await later()
    expect(q('[role="menu"]')).toBeNull()
  }

  it('opened by its hotkey from the stage, gives the keyboard back to the stage on Escape', async () => {
    expect(document.activeElement).toBe(document.body)
    await hotkeyThenEscape()
    // Not on the button, where Enter would open the list again and the arrow keys would not reach the stage.
    expect(document.activeElement).toBe(document.body)
  })

  it('opened by its hotkey with the keyboard on a control, gives the keyboard back to that control', async () => {
    act(() => tabs()[1].focus())
    await hotkeyThenEscape()
    expect(document.activeElement).toBe(tabs()[1])
  })

  it('opened by its hotkey with the keyboard on its own button, leaves the keyboard there', async () => {
    act(() => button()!.focus())
    await hotkeyThenEscape()
    expect(document.activeElement).toBe(button())
  })
})

describe('the run chip', () => {
  const chip = () => q('[data-testid="run-chip"]')!
  const headline = () => q('[data-testid="run-chip-headline"]')!
  /** The headline's node where one is drawn: none before a first run where nothing will not run. */
  const headlineIfDrawn = () => q('[data-testid="run-chip-headline"]')
  const before = () => q('[data-testid="run-chip-before"]')
  const after = () => q('[data-testid="run-chip-after"]')
  /** Findings as advice gives them, as far as the chip reads them. */
  const findings = (...list: Array<[id: string, level: 'error' | 'warning' | 'hint']>) => list.map(([id, level]) => ({ id, level })) as never

  /** What `chipWords` writes from what the stores hold now: the chip must draw exactly this. */
  const written = (now = Date.now()) => {
    const state = useRun.getState()
    const scenario = openScenario()
    return chipWords({
      run: state.run,
      status: state.status,
      graph: factoryGraph(),
      scenario,
      part: state.part,
      advice: state.advice,
      whatIf: scenario.whatIfs?.find((whatIf) => whatIf.id === state.whatIf)?.name ?? null,
      alone: state.alone,
      lastChange: state.lastChange,
      now,
    })
  }
  /** The chip on the page, part by part, as `ChipWords` names them: a headline that is not drawn reads '' in the plain tone. */
  const drawn = () => ({
    before: before()?.textContent ?? '',
    text: headlineIfDrawn()?.textContent ?? '',
    tone: headlineIfDrawn()?.dataset.tone ?? 'plain',
    after: after()?.textContent ?? '',
    busy: chip().querySelector('[role="status"]') !== null,
  })
  const expectDrawnAsWritten = () => {
    const { toFix: _toFix, ...words } = written()
    expect(drawn()).toEqual(words)
  }

  it('says there is nothing to run in a diagram where no shape takes part', () => {
    expect(headline().textContent).toBe('Nothing to run yet')
    expect(chip().textContent).toBe('Nothing to run yet')
    expect(chip().querySelector('button')).toBeNull()
    expectDrawnAsWritten()
  })

  it('says nothing of a diagram before its first run where nothing is wrong: no headline is drawn, and the chip is empty', () => {
    act(() => void addAgent())
    expect(headlineIfDrawn()).toBeNull()
    expect(chip().childElementCount).toBe(0)
    expect(chip().textContent).toBe('')
    expect(after()).toBeNull()
    expect(chip().querySelector('button')).toBeNull()
    expectDrawnAsWritten()
  })

  it('says after the headline, in a part of its own, what is worth fixing, and never counts an idea', () => {
    act(() => {
      addAgent()
      useRun.setState({ advice: findings(['idea:a', 'hint'], ['worth:a', 'warning'], ['worth:b', 'warning']) })
    })
    expect(headlineIfDrawn()).toBeNull()
    expect(after()?.textContent).toBe('2 worth fixing')
    expect(chip().textContent).toBe('2 worth fixing')
    expectDrawnAsWritten()
    act(() => useRun.setState({ advice: findings(['idea:a', 'hint']) }))
    expect(chip().textContent).toBe('')
    expect(chip().querySelector('button')).toBeNull()
  })

  it('makes the words that say what is worth fixing a button, which opens Build on the first such finding', () => {
    act(() => void undo.push(registerFactoryView('build', { Dock: () => <p>To fix</p> })))
    act(() => {
      addAgent()
      useUI.getState().setFactoryView('simulate')
      useRun.setState({ run: aRun(), status: 'ready', part: 'lead', advice: findings(['idea:a', 'hint'], ['worth:a', 'warning'], ['worth:b', 'warning']) })
    })
    expect(headline().tagName).toBe('SPAN')
    expect(after()?.tagName).toBe('BUTTON')
    expect(after()?.dataset.level).toBe('warning')
    click(after()!)
    expect(useShell.getState().wantedFinding).toBe('worth:a')
    expect(useUI.getState().factoryView).toBe('build')
    expect(useUI.getState().dock.build.open).toBe(true)
  })

  it('before a run, what is worth fixing is the chip\'s one part and its button; a press opens Build on the first such finding', () => {
    act(() => void undo.push(registerFactoryView('build', { Dock: () => <p>To fix</p> })))
    act(() => {
      addAgent()
      useRun.setState({ advice: findings(['idea:a', 'hint'], ['worth:a', 'warning'], ['worth:b', 'warning']) })
    })
    expect(headlineIfDrawn()).toBeNull()
    expect(chip().childElementCount).toBe(1)
    expect(chip().textContent).toBe('2 worth fixing')
    expect(after()?.tagName).toBe('BUTTON')
    expect(after()?.dataset.level).toBe('warning')
    expectDrawnAsWritten()
    expect(useUI.getState().dock.build.open).toBe(false)
    click(after()!)
    expect(useShell.getState().wantedFinding).toBe('worth:a')
    expect(useUI.getState().factoryView).toBe('build')
    expect(useUI.getState().dock.build.open).toBe(true)
  })

  it('says in the bad tone what will not run, and makes those words the button, on the first such finding', () => {
    act(() => {
      addAgent()
      useUI.getState().setFactoryView('observe')
      useRun.setState({ advice: findings(['worth:a', 'warning'], ['broken:a', 'error'], ['broken:b', 'error']) })
    })
    expect(headline().textContent).toBe('2 will not run')
    expect(headline().dataset.tone).toBe('bad')
    expect(headline().tagName).toBe('BUTTON')
    expect(headline().dataset.level).toBe('error')
    // What is worth fixing is still said after it, as plain words: one button, on what will not run.
    expect(after()?.textContent).toBe('1 worth fixing')
    expect(after()?.tagName).toBe('SPAN')
    expectDrawnAsWritten()
    click(headline())
    expect(useShell.getState().wantedFinding).toBe('broken:a')
    expect(useUI.getState().factoryView).toBe('build')
    expect(useUI.getState().dock.build.open).toBe(true)
  })

  it('with a run on the stage and nothing after the headline, makes the headline the button, on what will not run', () => {
    act(() => {
      addAgent()
      useUI.getState().setFactoryView('story')
      useRun.setState({ run: aRun(), status: 'ready', part: 'lead', advice: findings(['idea:a', 'hint'], ['broken:a', 'error']) })
    })
    // The words are the run's, in their own tone: only that they can be pressed says there is something to fix.
    expect(headline().textContent).toBe('Done in 49 min, $1.47')
    expect(headline().dataset.tone).toBe('plain')
    expect(headline().tagName).toBe('BUTTON')
    expect(headline().dataset.level).toBe('error')
    expect(after()).toBeNull()
    expectDrawnAsWritten()
    click(headline())
    expect(useShell.getState().wantedFinding).toBe('broken:a')
    expect(useUI.getState().factoryView).toBe('build')
    expect(useUI.getState().dock.build.open).toBe(true)
  })

  it('says what the run came to, in the words of the headline', () => {
    act(() => {
      addAgent()
      useRun.setState({ run: aRun(), status: 'ready', part: 'lead' })
    })
    expect(headline().textContent).toBe('Done in 49 min, $1.47')
    expect(headline().dataset.tone).toBe('plain')
    expect(chip().dataset.status).toBe('ready')
    expectDrawnAsWritten()
    // A run that is out of date says the same until the new one is there: never "out of date".
    act(() => useRun.setState({ status: 'old' }))
    expect(chip().textContent).toBe('Done in 49 min, $1.47')
  })

  it('shows the spinner while the run is being worked out, and no count then', () => {
    act(() => {
      addAgent()
      useRun.setState({ run: aRun(), status: 'working', advice: findings(['worth:a', 'warning']) })
    })
    expect(drawn()).toMatchObject({ text: 'Working it out…', busy: true, after: '' })
    expect(chip().querySelector('button')).toBeNull()
    expectDrawnAsWritten()
  })

  it('names the what-if on the stage before the headline, in a part of its own', () => {
    act(() => {
      addAgent()
      const id = useDoc.getState().addScenario({ name: 'Month-end close', whatIfs: [{ id: 'w1', name: 'A second reviewer', changes: [] }] })
      useUI.getState().setScenario(id)
    })
    expect(before()).toBeNull()
    act(() => useRun.setState({ run: aRun(), status: 'ready', part: 'load', whatIf: 'w1' }))
    expect(before()?.textContent).toBe('What if: A second reviewer')
    expect(headline().textContent).toBe('Done in 49 min, $1.47')
    expectDrawnAsWritten()
    // A what-if the scenario in hand does not have is not named.
    act(() => useRun.setState({ whatIf: 'gone' }))
    expect(before()).toBeNull()
  })

  it('says of the open inner diagram that the run is of it alone', () => {
    act(() => {
      addAgent()
      useRun.setState({ run: aRun(), status: 'ready', alone: true })
    })
    expect(headline().textContent).toBe('This diagram alone: Done in 49 min, $1.47')
    expectDrawnAsWritten()
  })

  it('asks again when the scenario in hand is another one: a tour says so, run or not', () => {
    act(() => {
      addAgent()
      useRun.setState({ part: 'lead' })
    })
    expect(headlineIfDrawn()).toBeNull()
    act(() => {
      const steps = [1, 2, 3].map((n) => ({ id: `step${n}`, hops: [], say: `Part ${n}.` }))
      useUI.getState().setScenario(useDoc.getState().addScenario({ name: 'The platform, part by part', steps }))
    })
    expect(headline().textContent).toBe('A tour in 3 steps: nothing travels')
    expectDrawnAsWritten()
  })

  describe('for six seconds after an edit that changed the run', () => {
    const SAID = 'After your change: 19 done, was 18'

    beforeEach(() => {
      vi.useFakeTimers()
      vi.setSystemTime(new Date('2026-11-23T09:00:00Z'))
      undo.push(() => vi.useRealTimers())
      act(() => {
        addAgent()
        useRun.setState({ run: aRun(), status: 'ready' })
      })
    })

    const change = (ago: number) => act(() => useRun.setState({ lastChange: { say: SAID, before: aRun(3000), at: Date.now() - ago } }))

    it('says what the edit did in the headline\'s place, and then the headline again, by itself', () => {
      change(0)
      expect(headline().textContent).toBe(SAID)
      expectDrawnAsWritten()
      act(() => void vi.advanceTimersByTime(5900))
      expect(headline().textContent).toBe(SAID)
      // Nothing in the stores changes when the six seconds are over: the chip asks again by its own clock.
      act(() => void vi.advanceTimersByTime(200))
      expect(headline().textContent).toBe('Done in 49 min, $1.47')
      expectDrawnAsWritten()
    })

    it('says it for what is left of the six seconds of a change that is already some seconds old', () => {
      change(5000)
      expect(headline().textContent).toBe(SAID)
      act(() => void vi.advanceTimersByTime(900))
      expect(headline().textContent).toBe(SAID)
      act(() => void vi.advanceTimersByTime(200))
      expect(headline().textContent).toBe('Done in 49 min, $1.47')
    })

    it('says the headline of a change six seconds old, and of one seven seconds old', () => {
      change(6000)
      expect(headline().textContent).toBe('Done in 49 min, $1.47')
      change(7000)
      expect(headline().textContent).toBe('Done in 49 min, $1.47')
    })

    it('says the next edit for six seconds of its own', () => {
      change(0)
      act(() => void vi.advanceTimersByTime(4000))
      act(() => useRun.setState({ lastChange: { say: 'After your change: 21 done, was 19', before: aRun(3000), at: Date.now() } }))
      act(() => void vi.advanceTimersByTime(4000))
      expect(headline().textContent).toBe('After your change: 21 done, was 19')
      act(() => void vi.advanceTimersByTime(2100))
      expect(headline().textContent).toBe('Done in 49 min, $1.47')
    })
  })
})

describe('the playback bar', () => {
  it('says it floats on the stage, so the selection toolbar keeps off it', () => {
    expect(q('[data-testid="playback-bar"]')?.hasAttribute('data-stage-bar')).toBe(true)
  })

  it('is Play, Next step, Send one and Present until a run is on the stage, and nothing else', () => {
    expect(barCommands()).toEqual(['run.toggle', 'run.stepForward', 'run.sendOne', 'factory.present'])
    expect(q('[data-testid="playback-bar"]')?.dataset.run).toBe('none')
    // No scrubber, no words, no speed, no menu; and one toolbar, so one stop for Tab.
    expect(q('[data-testid="playback-bar"] [role="slider"]')).toBeNull()
    expect(q('[data-testid="playback-readout"]')).toBeNull()
    expect(q('button.factory-playback__speed')).toBeNull()
    expect(all('[data-testid="playback-bar"] button').length).toBe(4)
    expect(all('[data-testid="playback-bar"] [role="toolbar"]').length).toBe(1)
    expect(barButton('factory.present').getAttribute('aria-label')).toBe('Present')
  })

  it('leaves the open view\'s own buttons out until a run is on the stage', () => {
    act(() => void undo.push(registerFactoryView('build', { Extras: () => <button type="button">Fix</button> })))
    expect(q('[data-testid="playback-extras"]')).toBeNull()
    act(() => useRun.setState({ run: aRun(), status: 'ready' }))
    expect(q('[data-testid="playback-extras"]')?.textContent).toBe('Fix')
  })

  it('is all of it once a run is on the stage, Present in a group of its own before the view\'s buttons', () => {
    act(() => void undo.push(registerFactoryView('build', { Extras: () => <button type="button" data-command="build.own">Fix</button> })))
    act(() => useRun.setState({ run: aRun(), status: 'ready' }))
    expect(barCommands()).toEqual([
      'run.restart',
      'run.stepBack',
      'run.toggle',
      'run.stepForward',
      'run.sendOne',
      'run.follow',
      'run.compare',
      'factory.present',
      'build.own',
    ])
    expect(q('[data-testid="playback-bar"]')?.dataset.run).toBe('on')
    expect(q('[data-testid="playback-bar"] [role="slider"]')).not.toBeNull()
    expect(q('button.factory-playback__speed')).not.toBeNull()
    // A group of its own: Present alone in it.
    expect(q('[data-part="present"]')?.querySelectorAll('button').length).toBe(1)
    // And back to the few buttons when the run is gone (another document on the stage).
    act(() => useRun.setState({ run: null, status: 'none' }))
    expect(barCommands()).toEqual(['run.toggle', 'run.stepForward', 'run.sendOne', 'factory.present'])
  })

  it('has the button “Step through a piece of work” after Follow only while that card is put away: with the card up the bar is as it was', () => {
    act(() => useRun.setState({ run: aRun(), status: 'ready' }))
    expect(barCommands()).not.toContain('debug.card')
    act(() => putCardAway(true))
    expect(barCommands().slice(5, 8)).toEqual(['run.follow', 'debug.card', 'run.compare'])
    expect(barButton('debug.card').getAttribute('aria-label')).toBe(CARD_TITLE)
    act(() => putCardAway(false))
    expect(barCommands()).not.toContain('debug.card')
  })

  it('stays the few buttons after a press of Play on a diagram in which no shape takes part: nothing ran', () => {
    // What the store holds after P on an empty diagram: a record the engine made, with nothing in it.
    const nothing = engine.simulate(factoryGraph(), openScenario(), { part: 'lead' })
    expect([nothing.totals.started, nothing.items.length]).toEqual([0, 0])
    act(() => useRun.setState({ run: nothing, status: 'ready' }))
    expect(q('[data-testid="run-chip-headline"]')?.textContent).toBe('Nothing to run yet')
    expect(barCommands()).toEqual(['run.toggle', 'run.stepForward', 'run.sendOne', 'factory.present'])
    expect(q('[data-testid="playback-bar"]')?.dataset.run).toBe('none')
    expect(q('[data-testid="playback-bar"] [role="slider"]')).toBeNull()
    // A note takes no part in a run either.
    act(() => {
      const store = useDoc.getState()
      store.addNode({ kind: 'note', layerId: store.doc.layers[0].id, label: 'To do' })
    })
    expect(barCommands()).toEqual(['run.toggle', 'run.stepForward', 'run.sendOne', 'factory.present'])
    // The first shape that takes part: the same record is a run now, in which no work came in, and the bar is all of it.
    act(() => void addAgent())
    expect(q('[data-testid="playback-bar"]')?.dataset.run).toBe('on')
    expect(barCommands()).toContain('run.compare')
    // And the few buttons again when that shape is gone.
    act(() => useDoc.getState().undo())
    expect(q('[data-testid="playback-bar"]')?.dataset.run).toBe('none')
  })

  it('drives the playback itself while no command is registered', () => {
    const toggle = vi.fn()
    const stepForward = vi.fn()
    const stepBack = vi.fn()
    const sendOne = vi.fn()
    const restart = vi.fn()
    act(() => useRun.setState({ toggle, stepForward, stepBack, sendOne, restart }))
    // Before a run: the three buttons.
    click(barButton('run.toggle'))
    click(barButton('run.stepForward'))
    click(barButton('run.sendOne'))
    expect([toggle, stepForward, stepBack, sendOne, restart].map((fn) => fn.mock.calls.length)).toEqual([1, 1, 0, 1, 0])
    // With a run: all of them.
    act(() => useRun.setState({ run: aRun(), status: 'ready' }))
    click(barButton('run.toggle'))
    click(barButton('run.stepForward'))
    click(barButton('run.stepBack'))
    click(barButton('run.sendOne'))
    click(barButton('run.restart'))
    expect([toggle, stepForward, stepBack, sendOne, restart].map((fn) => fn.mock.calls.length)).toEqual([2, 2, 1, 2, 1])
  })

  it('presents from the bar while no command is registered, before a run and with one', () => {
    click(barButton('factory.present'))
    expect(useUI.getState().presenting).toBe(true)
    act(() => useUI.getState().setPresenting(false))
    act(() => {
      useUI.getState().setShowUI(true)
      useRun.setState({ run: aRun(), status: 'ready' })
    })
    click(barButton('factory.present'))
    expect(useUI.getState().presenting).toBe(true)
    act(() => useUI.getState().setPresenting(false))
  })

  it('says play or pause by what a press would do, and names what it plays: the story in steps, the run in time', () => {
    act(() => useRun.setState({ motion: 'beats' }))
    expect(barButton('run.toggle').getAttribute('aria-label')).toBe('Play the story')
    act(() => useRun.setState({ playing: true }))
    expect(barButton('run.toggle').getAttribute('aria-label')).toBe('Pause the story')
    expect(barButton('run.toggle').getAttribute('aria-pressed')).toBe('true')
    act(() => useRun.setState({ motion: 'time', run: aRun(), status: 'ready' }))
    expect(barButton('run.toggle').getAttribute('aria-label')).toBe('Pause the run')
    act(() => useRun.setState({ playing: false }))
    expect(barButton('run.toggle').getAttribute('aria-label')).toBe('Play the run')
  })

  it('says where the playhead is, and moves it with the scrubber\'s keys', () => {
    const seekBeat = vi.fn()
    const run = aRun(600, 0)
    act(() => useRun.setState({ run, status: 'ready', motion: 'beats', beat: -1, beats: 14, seekBeat }))
    // Before the first stop: the start, and how many there are. "A working day" has no steps of its own: they are stops.
    expect(q('[data-testid="playback-readout"]')?.textContent).toBe('The start, 14 stops')
    act(() => useRun.setState({ beat: 3 }))
    expect(q('[data-testid="playback-readout"]')?.textContent).toBe('Stop 4 of 14')
    const slider = q('[data-testid="playback-bar"] [role="slider"]')!
    expect(slider.getAttribute('aria-valuenow')).toBe('4')
    expect(slider.getAttribute('aria-valuemax')).toBe('14')
    expect(slider.getAttribute('aria-valuetext')).toBe('Stop 4 of 14')
    expect(q('.factory-playback__track')?.dataset.notches).toBe('14')
    press(slider, 'ArrowRight')
    // The scrubber's stop 5 is the beat with index 4.
    expect(seekBeat).toHaveBeenCalledWith(4)
    act(() => useRun.setState({ motion: 'time', time: 300 }))
    expect(q('[data-testid="playback-readout"]')?.textContent).toBe('Mon 09:05, 5 min in')
    expect(q('.factory-playback__track')?.dataset.notches).toBeUndefined()
  })

  it('shows the open view\'s own buttons at its right end, and only that view\'s', () => {
    act(() => useRun.setState({ run: aRun(), status: 'ready' }))
    expect(q('[data-testid="playback-extras"]')).toBeNull()
    act(() => void undo.push(registerFactoryView('story', { Extras: () => <button type="button">Record</button> })))
    expect(q('[data-testid="playback-extras"]')).toBeNull()
    act(() => useUI.getState().setFactoryView('story'))
    expect(q('[data-testid="playback-extras"]')?.textContent).toBe('Record')
    act(() => useUI.getState().setFactoryView('observe'))
    expect(q('[data-testid="playback-extras"]')).toBeNull()
  })
})

describe('the playback bar on a stage too narrow for all of it', () => {
  const bar = () => q('[data-testid="playback-bar"]')!
  const more = () => q<HTMLButtonElement>('[data-part="more"] button')
  const speed = () => q<HTMLButtonElement>('button.factory-playback__speed')
  const rows = () => all('[role="menu"] [role^="menuitem"]')
  const row = (label: string) => rows().find((item) => item.querySelector('.k-menu__label')?.textContent === label)!
  let stage = 0

  /**
   * jsdom lays nothing out, so each part of the bar is given the width it has in the app (a button 28 px, a
   * group after another one 6 px more for its hairline, 5 px between groups), and the stage the width asked
   * for. There is no stylesheet either: no padding, no gaps, and nothing taken by the view controls.
   */
  const widthOf = (el: Element): number => {
    if (el.classList.contains('factory-playback')) return stage
    if (el.classList.contains('k-toolbar')) return [...el.children].reduce((sum, group, at) => sum + widthOf(group) + (at > 0 ? 5 : 0), 0)
    if (el.classList.contains('factory-playback__readout') || el.classList.contains('factory-playback__ruler')) return 81
    if (el.matches('[data-part="send"] button')) return 28
    const first = el.previousElementSibling === null
    switch (el.getAttribute('data-part')) {
      case 'transport':
        return 118
      case 'send':
        return 34
      case 'speed':
        return 50
      case 'fold':
        return 64
      case 'more':
        return first ? 28 : 34
      case 'present':
        return 34
      default:
        return 0
    }
  }

  /** What the bar asked to be told about: jsdom has no ResizeObserver, so one that only keeps its listeners stands in. */
  const watching = new Set<() => void>()

  /** Makes the stage `width` px wide and says so, as the browser does when the stage changes size. */
  function narrowTo(width: number): void {
    stage = width
    act(() => {
      for (const tell of [...watching]) tell()
    })
  }

  beforeEach(() => {
    stage = 0
    watching.clear()
    const spy = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      const width = widthOf(this)
      return { x: 0, y: 0, top: 0, left: 0, right: width, bottom: 0, width, height: 0, toJSON: () => ({}) } as DOMRect
    })
    vi.stubGlobal(
      'ResizeObserver',
      class {
        private readonly tell: () => void
        constructor(listener: () => void) {
          this.tell = () => listener()
        }
        observe(): void {
          watching.add(this.tell)
        }
        unobserve(): void {}
        disconnect(): void {
          watching.delete(this.tell)
        }
      },
    )
    undo.push(() => {
      spy.mockRestore()
      vi.unstubAllGlobals()
    })
    // A run is on the stage: the bar is all of it. It is put on the page anew, now that there is something to
    // tell it when the stage changes size.
    act(() => root.unmount())
    act(() => useRun.setState({ run: aRun(), status: 'ready', motion: 'beats', beat: -1, beats: 14 }))
    root = createRoot(host)
    act(() => root.render(<Shell />))
  })

  // With these widths: all of it is 468 px, 387 without the words, 318 with the menu, 257 with the speeds in it, 185 at the barest.
  it('has all of it where there is room, and stands at the centre', () => {
    // A little to spare: a fuller bar is not taken on the very pixel it fits.
    narrowTo(470)
    expect(bar().dataset.fit).toBe('0')
    expect(q('.factory-playback__room')?.dataset.place).toBe('centre')
    expect(q('[data-testid="playback-readout"]')?.textContent).toBe('The start, 14 stops')
    expect(more()).toBeNull()
    expect(bar().style.minWidth).toBe('468px')
  })

  it('lets its words go first, and keeps every control', () => {
    narrowTo(467)
    expect(bar().dataset.fit).toBe('1')
    expect(q('[data-testid="playback-readout"]')).toBeNull()
    expect(q('[data-testid="playback-bar"] [role="slider"]')).not.toBeNull()
    expect(['run.sendOne', 'run.follow', 'run.compare', 'factory.present'].map((command) => barButton(command) !== null)).toEqual([true, true, true, true])
    expect(speed()).not.toBeNull()
    expect(bar().style.minWidth).toBe('387px')
  })

  it('then puts Send one, Follow and Compare into a menu, where they do what the buttons did', () => {
    const sendOne = vi.fn()
    const follow = vi.fn()
    const compare = vi.fn()
    // The load is on the stage: with the lead alone there is no piece of work to choose, and the key holds the camera.
    act(() => useRun.setState({ part: 'load', sendOne, follow, compare }))
    narrowTo(386)
    expect(bar().dataset.fit).toBe('2')
    expect(['run.sendOne', 'run.follow', 'run.compare'].map((command) => barButton(command))).toEqual([null, null, null])
    // Present is never one of the rows of the menu: it stays a button of the bar.
    expect(barButton('factory.present')).not.toBeNull()
    expect(speed()).not.toBeNull()
    expect(more()?.getAttribute('aria-label')).toBe('More: send one, follow and compare')
    click(more()!)
    expect(rows().map((item) => item.textContent)).toEqual(['Send one piece of work now', 'Follow a piece of work', COMPARE_AS_DRAWN_TITLE])
    click(row('Send one piece of work now'))
    click(more()!)
    click(row('Follow a piece of work'))
    click(more()!)
    click(row(COMPARE_AS_DRAWN_TITLE))
    expect(sendOne).toHaveBeenCalledTimes(1)
    expect(follow).toHaveBeenCalledTimes(1)
    expect(compare).toHaveBeenCalledWith('asDrawn')
  })

  it('says in the menu what the Compare command says, and why a row cannot run', () => {
    registerCommands(
      splitDefs([
        {
          id: 'run.compare',
          title: 'Compare with no what-if',
          group: 'Factory',
          keys: ['Shift+M'],
          run: () => {},
          enabled: () => false,
          meta: { unavailable: 'This scenario changes nothing, so there is nothing to compare with' },
        },
      ]),
    )
    try {
      narrowTo(386)
      click(more()!)
      const compare = row('Compare with no what-if')
      expect(compare.getAttribute('aria-disabled')).toBe('true')
      expect(compare.querySelector('.k-menu__desc')?.textContent).toBe('This scenario changes nothing, so there is nothing to compare with')
      // While the run is set beside another one, a press stops that.
      press(q('[role="menu"]')!, 'Escape')
      act(() => useRun.setState({ comparing: { what: 'noWhatIf', name: 'No what-if' } as never }))
      click(more()!)
      expect(rows().map((item) => item.querySelector('.k-menu__label')?.textContent)[2]).toBe('Stop comparing')
    } finally {
      unregisterCommands(['run.compare'])
    }
  })

  it('then the speeds too, with the one in use ticked', () => {
    const setSpeed = vi.fn()
    act(() => useRun.setState({ setSpeed, speed: 2 }))
    narrowTo(317)
    expect(bar().dataset.fit).toBe('3')
    expect(speed()).toBeNull()
    expect(q('[data-testid="playback-bar"] [role="slider"]')).not.toBeNull()
    expect(more()?.getAttribute('aria-label')).toBe('More: send one, follow, compare and speed')
    click(more()!)
    expect(rows().find((item) => item.getAttribute('aria-checked') === 'true')?.textContent).toBe('2×')
    click(row('8×'))
    expect(setSpeed).toHaveBeenCalledWith(8)
  })

  it('and its scrubber last, keeping the transport, the menu, Present and the view\'s own buttons', () => {
    act(() => void undo.push(registerFactoryView('build', { Extras: () => <button type="button">Fix</button> })))
    narrowTo(150)
    expect(bar().dataset.fit).toBe('4')
    expect(q('[data-testid="playback-bar"] [role="slider"]')).toBeNull()
    expect(['run.restart', 'run.stepBack', 'run.toggle', 'run.stepForward', 'factory.present'].map((command) => barButton(command) !== null)).toEqual([
      true,
      true,
      true,
      true,
      true,
    ])
    expect(more()).not.toBeNull()
    expect(q('[data-testid="playback-extras"]')?.textContent).toBe('Fix')
  })

  it('takes its parts back as the stage widens, only with a little to spare', () => {
    narrowTo(150)
    expect(bar().dataset.fit).toBe('4')
    // Wide enough for the scrubber by a hair: not yet.
    narrowTo(258)
    expect(bar().dataset.fit).toBe('4')
    narrowTo(259)
    expect(bar().dataset.fit).toBe('3')
    narrowTo(1000)
    expect(bar().dataset.fit).toBe('0')
    expect(q('[data-testid="playback-readout"]')).not.toBeNull()
    expect(more()).toBeNull()
  })

  it('says what following does in the open view, on the button and in the menu', () => {
    // A piece of work of the load is followed: the lead alone is never let go.
    act(() => useRun.setState({ part: 'load', followCase: 3 }))
    narrowTo(1000)
    expect(barButton('run.follow').getAttribute('aria-label')).toBe('Stop following')
    expect(barButton('run.follow').getAttribute('aria-pressed')).toBe('true')
    narrowTo(330)
    click(more()!)
    expect(rows().map((item) => item.textContent)[1]).toBe('Stop following')
  })
})

describe('the dock', () => {
  const dock = () => q('[data-testid="factory-dock"]')
  const edge = () => q('.factory-dock__edge')!

  it('is nothing at all while it is closed', () => {
    expect(dock()).toBeNull()
  })

  it('shows the open view\'s dock when it is open, at its own height', () => {
    act(() => void undo.push(registerFactoryView('build', { Dock: () => <p>Things to fix</p> })))
    act(() => useUI.getState().setDock({ open: true, height: 300 }))
    expect(dock()?.textContent).toBe('Things to fix')
    expect(dock()?.style.height).toBe('300px')
    // Another view has a dock of its own, and it is closed.
    act(() => useUI.getState().setFactoryView('story'))
    expect(dock()).toBeNull()
    act(() => useUI.getState().setFactoryView('build'))
    expect(dock()?.style.height).toBe('300px')
  })

  it('is called “the panel under the drawing” wherever it is named, never “the dock”: the edge that sizes it, the edge’s tooltip and its region', () => {
    act(() => void undo.push(registerFactoryView('build', { Dock: () => <p>Things to fix</p> })))
    act(() => useUI.getState().setDock({ open: true }))
    expect(edge().getAttribute('aria-label')).toBe(`Height of the ${PANEL_UNDER_DRAWING}`)
    expect(edge().title).toBe(`Drag to make the ${PANEL_UNDER_DRAWING} taller or lower. Double-click for the standard height.`)
    expect(q('.factory-dock__body')?.getAttribute('aria-label')).toBe(`The ${PANEL_UNDER_DRAWING} of Build`)
    for (const el of [dock()!, ...dock()!.querySelectorAll('*')]) for (const name of ['aria-label', 'title']) expect(el.getAttribute(name) ?? '', name).not.toMatch(/\bdock\b/i)
  })

  it('is nothing at all for a view that has no dock, open or not', () => {
    act(() => useUI.getState().setDock({ open: true }))
    expect(dock()).toBeNull()
    // The view's dock arrives (its module loads): it is as it was left.
    act(() => void undo.push(registerFactoryView('build', { Dock: () => <p>Things to fix</p> })))
    expect(dock()?.textContent).toBe('Things to fix')
  })

  it('is made taller and lower with the keys on its edge', () => {
    act(() => void undo.push(registerFactoryView('build', { Dock: () => <p>Things to fix</p> })))
    act(() => useUI.getState().setDock({ open: true, height: 240 }))
    expect(edge().getAttribute('role')).toBe('separator')
    expect(edge().getAttribute('aria-valuenow')).toBe('240')
    press(edge(), 'ArrowUp')
    expect(useUI.getState().dock.build.height).toBe(256)
    press(edge(), 'ArrowDown')
    press(edge(), 'ArrowDown')
    expect(useUI.getState().dock.build.height).toBe(224)
    press(edge(), 'Home')
    expect(useUI.getState().dock.build.height).toBe(120)
    expect(edge().getAttribute('aria-valuenow')).toBe('120')
  })
})

/*
 * The two things a view or a command asks of the shell about the dock (docs/design/ai-factory-spec.md, 5.7).
 * jsdom lays nothing out, so nothing has a box and the kit finds no place for Tab to stop at: here every element
 * that is in the page counts as on the screen. The dock stands in the app's own region, as in App.tsx.
 */
describe('the keyboard in the dock, and a finding opened in Build', () => {
  const realRects = HTMLElement.prototype.getClientRects
  /** Lets what was put off to "after this event" happen: the keyboard moves once the dock is on the page. */
  const later = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)))
  const twoRows = () => (
    <>
      <button type="button" id="first">
        The first thing to fix
      </button>
      <button type="button">The second</button>
    </>
  )

  beforeAll(() => {
    HTMLElement.prototype.getClientRects = function rects(this: HTMLElement) {
      return (this.isConnected ? [{}] : []) as unknown as DOMRectList
    }
  })
  afterAll(() => {
    HTMLElement.prototype.getClientRects = realRects
  })

  beforeEach(() => {
    useShell.setState({ wantedFinding: null })
    act(() =>
      root.render(
        <div className="app__dock">
          <Dock />
        </div>,
      ),
    )
  })

  it('does nothing, and says so, for a view that has no dock and in Basic', async () => {
    expect(focusDock()).toBe(false)
    expect(useUI.getState().dock.build.open).toBe(false)
    act(() => void undo.push(registerFactoryView('build', { Dock: twoRows })))
    act(() => useUI.getState().setAppMode('basic'))
    expect(focusDock()).toBe(false)
    await later()
    expect(useUI.getState().dock.build.open).toBe(false)
    expect(document.activeElement).toBe(document.body)
  })

  it('opens the dock and puts the keyboard on the first control of what the view put there', async () => {
    act(() => void undo.push(registerFactoryView('build', { Dock: twoRows })))
    let moved = false
    act(() => {
      moved = focusDock()
    })
    expect(moved).toBe(true)
    expect(useUI.getState().dock.build.open).toBe(true)
    await later()
    // Not the edge that makes the dock taller, which comes first in the page.
    expect(document.activeElement?.id).toBe('first')
  })

  it('puts the keyboard on the edge of the dock when the view put nothing there that takes it', async () => {
    act(() => void undo.push(registerFactoryView('build', { Dock: () => <p>Nothing to fix</p> })))
    act(() => void focusDock())
    await later()
    expect(document.activeElement).toBe(q('.factory-dock__edge'))
  })

  it('goes into a dock that is open as it is, and shows the interface when it is hidden', async () => {
    act(() => void undo.push(registerFactoryView('build', { Dock: twoRows })))
    act(() => useUI.getState().setDock({ open: true, height: 300 }))
    act(() => useUI.getState().setShowUI(false))
    act(() => void focusDock())
    expect(useUI.getState().showUI).toBe(true)
    expect(useUI.getState().dock.build).toEqual({ open: true, height: 300 })
    await later()
    expect(document.activeElement?.id).toBe('first')
  })

  it('opens Build and its dock on a finding asked for from another view, and leaves the id where Build finds it', () => {
    act(() => void undo.push(registerFactoryView('build', { Dock: () => <p>Things to fix</p> })))
    act(() => useUI.getState().setFactoryView('simulate'))
    act(() => openFinding('releaseWithoutReview:prod'))
    expect(useShell.getState().wantedFinding).toBe('releaseWithoutReview:prod')
    expect(useUI.getState()).toMatchObject({ appMode: 'factory', factoryView: 'build' })
    expect(useUI.getState().dock.build.open).toBe(true)
    expect(q('[data-testid="factory-dock"]')?.textContent).toBe('Things to fix')
    // The dock of the view it was asked from is as it was.
    expect(useUI.getState().dock.simulate.open).toBe(false)
  })

  it('opens a finding from Basic and with the interface hidden', () => {
    act(() => useUI.getState().setShowUI(false))
    act(() => useUI.getState().setAppMode('basic'))
    act(() => openFinding('noWayOn:agent'))
    expect(useUI.getState()).toMatchObject({ appMode: 'factory', factoryView: 'build', showUI: true })
    expect(useUI.getState().dock.build.open).toBe(true)
    expect(useShell.getState().wantedFinding).toBe('noWayOn:agent')
  })

  it('keeps the finding asked for last, until Build has gone to it and put null back', () => {
    act(() => openFinding('noWayOn:agent'))
    act(() => openFinding('releaseWithoutReview:prod'))
    expect(useShell.getState().wantedFinding).toBe('releaseWithoutReview:prod')
    act(() => useShell.setState({ wantedFinding: null }))
    expect(useUI.getState().dock.build.open).toBe(true)
  })
})

describe('the card on the stage and the view\'s panel', () => {
  it('shows no card until the open view has one', () => {
    expect(q('[data-testid="stage-card"]')).toBeNull()
    act(() => void undo.push(registerFactoryView('build', { Card: () => <p>Three things to fix</p> })))
    const card = q('[data-testid="stage-card"]')!
    expect(card.textContent).toBe('Three things to fix')
    expect(card.hasAttribute('data-stage-bar')).toBe(true)
    expect(card.classList.contains('factory-card--under-crumbs')).toBe(false)
  })

  it('moves the card under the breadcrumb while the diagram inside a shape is open', () => {
    act(() => void undo.push(registerFactoryView('build', { Card: () => <p>Card</p> })))
    act(() => {
      const store = useDoc.getState()
      const nodeId = store.addNode({ kind: 'box', layerId: store.doc.layers[0].id, label: 'Agent' })
      useDoc.getState().createSubDiagram(nodeId, 'Inside')
      useDoc.getState().enterDiagram(nodeId)
    })
    expect(q('[data-testid="stage-card"]')?.classList.contains('factory-card--under-crumbs')).toBe(true)
  })

  it('shows the view\'s panel, and nothing while it has none', () => {
    expect(q('[data-testid="view-panel"]')).toBeNull()
    act(() => useUI.getState().setFactoryView('story'))
    expect(q('[data-testid="view-panel"]')).toBeNull()
    act(() => void undo.push(registerFactoryView('story', { Panel: () => <p>Steps</p> })))
    expect(q('[data-testid="view-panel"]')?.textContent).toBe('Steps')
  })
})

describe('entering a view from the strip', () => {
  it('enters a view that registers while it is the open one, and leaves it when its parts are taken back', async () => {
    const calls: string[] = []
    let take: () => void = () => {}
    await act(async () => {
      take = registerFactoryView('build', { enter: () => calls.push('enter'), leave: () => calls.push('leave') })
    })
    expect(calls).toEqual(['enter'])
    await act(async () => take())
    expect(calls).toEqual(['enter', 'leave'])
  })
})

describe('the interface switch', () => {
  const options = () => all('.factory-interface [role="radio"]')

  it('offers AI factory, Basic and Record, with the one in use chosen', () => {
    expect(options().map((option) => option.textContent)).toEqual(['AI factory', 'Basic', 'Record'])
    expect(options().map((option) => option.getAttribute('aria-checked'))).toEqual(['true', 'false', 'false'])
  })

  it('changes the interface', () => {
    click(options()[1])
    expect(useUI.getState().appMode).toBe('basic')
    expect(options().map((option) => option.getAttribute('aria-checked'))).toEqual(['false', 'true', 'false'])
  })
})

/*
 * Last in this file, because the registry has no way to take a command back: everything above runs with no
 * command registered (each control then does the plain thing itself), everything below with these.
 */
describe('with the commands of 7.1 registered, as in the app', () => {
  const ran: Record<string, number> = {}
  /** Whether PageDown steps: in the app, whether nothing is selected. */
  let pageKeysStep = true
  /** Whether a scenario can be made from what is here. */
  let fromHereRuns = true
  /** Whether there is something to set the run beside. */
  let compareRuns = true
  /** `run.compare` as the app has it: its title says what the run would be set beside, and it says why it cannot run. */
  const compareCommand = (title: string): Command =>
    splitDefs([
      {
        ...counting('run.compare', { title, keys: ['Shift+M'], enabled: () => compareRuns }),
        meta: { unavailable: 'This scenario changes nothing, so there is nothing to compare with' },
      },
    ])[0]
  const counting = (id: string, extra: Partial<Command> = {}): Command => ({
    id,
    title: id,
    group: 'Factory',
    run: () => void (ran[id] = (ran[id] ?? 0) + 1),
    ...extra,
  })

  beforeAll(() => {
    registerCommands([
      counting('factory.view.story', { keys: ['Shift+2'] }),
      counting('factory.interface.basic', { keys: ['Shift+0'] }),
      counting('run.toggle', { keys: ['P'] }),
      // As in the app (src/commands/defs/factory.ts): the step has its key, and a hidden twin has PageDown,
      // which runs only while nothing is selected.
      counting('run.stepForward', { keys: ["'"], enabled: () => false }),
      counting('run.stepForward.page', { keys: ['PageDown'], hidden: true, enabled: () => pageKeysStep }),
      counting('scenario.pick', { keys: ['\\'] }),
      counting('scenario.new'),
      counting('scenario.new.day'),
      counting('scenario.new.week'),
      counting('factory.present', { keys: ['Shift+5'] }),
      // As in the app while the command is a stand-in: it cannot run, and says why.
      ...splitDefs([
        counting('scenario.fromHere', { keys: ['Shift+7'], enabled: () => fromHereRuns, meta: { unavailable: 'Play the scenario first' } } as never),
      ]),
      compareCommand('Compare with no what-if'),
    ])
  })

  it('a tab runs its view\'s command and shows its chord', () => {
    expect(tabs()[1].getAttribute('aria-keyshortcuts')).toBe('Shift+2')
    click(tabs()[1])
    expect(ran['factory.view.story']).toBe(1)
    // The command of this test only counts: the view is what it was.
    expect(useUI.getState().factoryView).toBe('build')
  })

  it('a button of the bar runs its command, shows its chord and greys out with it', () => {
    const toggle = vi.fn()
    act(() => useRun.setState({ toggle }))
    expect(barButton('run.toggle').getAttribute('aria-keyshortcuts')).toBe('P')
    click(barButton('run.toggle'))
    expect(ran['run.toggle']).toBe(1)
    expect(toggle).not.toHaveBeenCalled()
    // Greyed for a person, not disabled for the browser: the pointer and the arrow keys still reach it.
    expect(barButton('run.stepForward').getAttribute('aria-disabled')).toBe('true')
    expect(barButton('run.stepForward').disabled).toBe(false)
    // Pressed, it runs nothing; a command that gives no reason has its name alone.
    click(barButton('run.stepForward'))
    expect(ran['run.stepForward']).toBeUndefined()
    expect(barButton('run.stepForward').getAttribute('aria-label')).toBe('Next step')
    // A command that is not registered still does the plain thing.
    act(() => useRun.setState({ run: aRun(), status: 'ready' }))
    expect(barButton('run.stepBack').getAttribute('aria-disabled')).toBeNull()
  })

  it('Compare says what its command says, so the bar, the menu and the palette cannot differ', () => {
    act(() => useRun.setState({ run: aRun(), status: 'ready' }))
    const says = () => barButton('run.compare').getAttribute('aria-label')
    expect(says()).toBe(getCommand('run.compare')?.title)
    expect(barButton('run.compare').getAttribute('aria-keyshortcuts')).toBe('Shift+M')
    // The commands change the title with what is on the stage: the button follows.
    act(() => registerCommands([compareCommand('Compare with no what-if')]))
    expect(says()).toBe('Compare with no what-if')
    act(() => registerCommands([compareCommand(COMPARE_AS_DRAWN_TITLE)]))
    expect(says()).toBe(COMPARE_AS_DRAWN_TITLE)
    // While the run is set beside another one, a press stops that.
    act(() => useRun.setState({ comparing: { what: 'asDrawn', name: 'As drawn' } as never }))
    expect(says()).toBe('Stop comparing')
    expect(barButton('run.compare').getAttribute('aria-pressed')).toBe('true')
  })

  it('a greyed button of the bar says why after its name, in the command\'s own words, and again when it is pressed', () => {
    act(() => useRun.setState({ run: aRun(), status: 'ready' }))
    const toasts = () => useUI.getState().toasts.map((one) => one.message)
    const before = toasts().length
    compareRuns = false
    try {
      act(() => useUI.setState({}))
      expect(barButton('run.compare').getAttribute('aria-disabled')).toBe('true')
      expect(barButton('run.compare').getAttribute('aria-label')).toBe(
        `${getCommand('run.compare')?.title}. This scenario changes nothing, so there is nothing to compare with`,
      )
      const ranBefore = ran['run.compare'] ?? 0
      click(barButton('run.compare'))
      expect(ran['run.compare'] ?? 0).toBe(ranBefore)
      expect(toasts().slice(before)).toEqual(['This scenario changes nothing, so there is nothing to compare with.'])
    } finally {
      compareRuns = true
      act(() => useUI.setState({ toasts: useUI.getState().toasts.slice(0, before) }))
    }
    // It can run again: its name alone, and a press runs it.
    expect(barButton('run.compare').getAttribute('aria-disabled')).toBeNull()
    expect(barButton('run.compare').getAttribute('aria-label')).toBe(getCommand('run.compare')?.title)
    click(barButton('run.compare'))
    expect(ran['run.compare']).toBe(1)
  })

  it('the switch runs the interface\'s command', () => {
    const basic = all('.factory-interface [role="radio"]')[1]
    expect(basic.getAttribute('aria-keyshortcuts')).toBe('Shift+0')
    click(basic)
    expect(ran['factory.interface.basic']).toBe(1)
    expect(useUI.getState().appMode).toBe('factory')
  })

  it('at a rest of the pointer the switch says of Basic its name and its key, and of AI factory what it is for', () => {
    const [factory, basic] = all('.factory-interface [role="radio"]')
    vi.useFakeTimers()
    const atRest = (on: Element): string => {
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
    try {
      // The name, then the caps of the key: no sentence between them.
      expect([atRest(basic), basic.getAttribute('aria-label'), basic.textContent]).toEqual(['BasicShift0', null, 'Basic'])
      expect(atRest(factory)).toContain('AI factory: build, tell, simulate and observe a factory')
    } finally {
      vi.useRealTimers()
    }
  })

  /** Opens the picker's list and, in it, "New": the rows of its submenu. */
  function openNew(): HTMLElement[] {
    click(q<HTMLButtonElement>('button.factory-picker__button')!)
    const before = all('[role="menu"] [role="menuitem"]')
    click(before[0])
    return all('[role="menu"] [role="menuitem"]').filter((row) => !before.includes(row))
  }

  it('a row of the picker runs its command, and not the plain thing', () => {
    click(openNew()[0])
    expect(ran['scenario.new']).toBe(1)
    expect(factoryOf(useDoc.getState().doc).scenarios).toEqual([])
  })

  it('every way of making a scenario under New runs its command, and "from what is here" shows its chord', () => {
    const rows = openNew()
    expect(rows.map((row) => row.getAttribute('aria-disabled') === 'true')).toEqual([false, false, false, false])
    expect(rows[1].getAttribute('aria-keyshortcuts')).toBe('Shift+7')
    click(rows[1])
    click(openNew()[2])
    click(openNew()[3])
    expect([ran['scenario.fromHere'], ran['scenario.new.day'], ran['scenario.new.week']]).toEqual([1, 1, 1])
  })

  it('greys a row whose command cannot run, and says why in the command\'s own words', () => {
    fromHereRuns = false
    try {
      const row = openNew()[1]
      expect(row.getAttribute('aria-disabled')).toBe('true')
      expect(row.querySelector('.k-menu__label')?.textContent).toBe('From the path this run took')
      expect(row.querySelector('.k-menu__desc')?.textContent).toBe('Play the scenario first')
      const ranBefore = ran['scenario.fromHere'] ?? 0
      click(row)
      expect(ran['scenario.fromHere'] ?? 0).toBe(ranBefore)
    } finally {
      fromHereRuns = true
    }
  })

  it('Present runs its command and shows its chord, before a run and with one', () => {
    expect(barButton('factory.present').getAttribute('aria-keyshortcuts')).toBe('Shift+5')
    click(barButton('factory.present'))
    expect(ran['factory.present']).toBe(1)
    expect(useUI.getState().presenting).toBe(false)
    act(() => useRun.setState({ run: aRun(), status: 'ready' }))
    expect(barButton('factory.present').getAttribute('aria-keyshortcuts')).toBe('Shift+5')
    click(barButton('factory.present'))
    expect(ran['factory.present']).toBe(2)
  })

  it('shows only a chord that works while single-character shortcuts are off', () => {
    act(() => setSingleKeysEnabled(false))
    try {
      // P is one character: nothing to show. The step's other chord is its twin's, a named key, which still works.
      expect(barButton('run.toggle').getAttribute('aria-keyshortcuts')).toBeNull()
      expect(barButton('run.stepForward').getAttribute('aria-keyshortcuts')).toBe('PageDown')
      // With a shape selected PageDown lowers the shape: the button does not promise a step for it.
      act(() => {
        pageKeysStep = false
        useUI.setState({})
      })
      expect(barButton('run.stepForward').getAttribute('aria-keyshortcuts')).toBeNull()
    } finally {
      pageKeysStep = true
      act(() => setSingleKeysEnabled(true))
    }
  })

  it('shows the step\'s own key, not its twin\'s, while single-character shortcuts are on', () => {
    expect(barButton('run.stepForward').getAttribute('aria-keyshortcuts')).toBe("'")
  })
})

/**
 * With the app's own commands of the Factory group (src/commands/defs/factory.ts). New's second row is one
 * command with two meanings, and the row must say the one a press would have (2.4): both read the selection in
 * the same way, and this holds them to it. Last in the file: these commands stay registered.
 */
describe('with the app\'s own factory commands: what "from what is here" says against what the command does', () => {
  /** What the palette says the command would make: this, exactly when it would tell the selection. */
  const TOLD_ALONG = 'Told along the selected shapes'

  beforeAll(() => {
    registerCommands(splitDefs(factoryCommands()))
  })

  afterEach(() => {
    story.leftItSelected = false
  })

  /** The row as the list has it now, and whether the command would tell the selection. */
  function fromHere(): { row: string | null | undefined; tellsTheSelection: boolean } {
    click(q<HTMLButtonElement>('button.factory-picker__button')!)
    const before = all('[role="menu"] [role="menuitem"]')
    click(before[0])
    const rows = all('[role="menu"] [role="menuitem"]').filter((row) => !before.includes(row))
    const row = rows[1].querySelector('.k-menu__label')?.textContent
    press(q('[role="menu"]')!, 'Escape')
    return { row, tellsTheSelection: commandHint('scenario.fromHere') === TOLD_ALONG }
  }

  it('nothing selected: the path this run took', () => {
    expect(fromHere()).toEqual({ row: 'From the path this run took', tellsTheSelection: false })
  })

  it('a shape selected: the selection', () => {
    act(() => useUI.getState().select({ nodeIds: [addAgent()] }))
    expect(fromHere()).toEqual({ row: 'From the selection', tellsTheSelection: true })
  })

  it('only a connector selected: the selection, as a press makes the scenario told along it', () => {
    let edge: string | null = null
    act(() => {
      const from = addAgent('Inbox')
      const to = addAgent('Reviewer')
      edge = useDoc.getState().addEdge({ source: from, target: to })
    })
    expect(edge).not.toBeNull()
    act(() => useUI.getState().select({ edgeIds: [edge!] }))
    expect(useUI.getState().selection).toMatchObject({ nodeIds: [], edgeIds: [edge] })
    expect(fromHere()).toEqual({ row: 'From the selection', tellsTheSelection: true })
  })

  it('the bar\'s Compare says what a press would set the run beside: "no what-if" while a what-if is on the stage (5.3)', () => {
    const says = () => barButton('run.compare').getAttribute('aria-label')
    act(() => useRun.setState({ run: aRun(), status: 'ready' }))
    expect(getCommand('run.compare')?.title).toBe(COMPARE_AS_DRAWN_TITLE)
    expect((says() ?? '').startsWith(COMPARE_AS_DRAWN_TITLE)).toBe(true)
    act(() => useRun.setState({ whatIf: 'w1' }))
    expect(getCommand('run.compare')?.title).toBe('Compare with no what-if')
    expect(says()).toMatch(/^Compare with no what-if/)
    act(() => useRun.setState({ whatIf: null }))
    expect((says() ?? '').startsWith(COMPARE_AS_DRAWN_TITLE)).toBe(true)
  })

  it('a scenario of the document\'s own with no steps in hand: the row is the command\'s title and stands above New, which no longer offers it', () => {
    const builtIn = useUI.getState().scenarioId
    act(() => useUI.getState().setScenario(useDoc.getState().addScenario({ name: 'No steps yet' })))
    try {
      expect(getCommand('scenario.fromHere')?.title).toBe(KEEP_PATH_TITLE)
      click(q<HTMLButtonElement>('button.factory-picker__button')!)
      const pinned = all('[role="menu"] [role="menuitem"]')
      const labels = (rows: HTMLElement[]) => rows.map((row) => row.querySelector('.k-menu__label')?.textContent)
      expect(labels(pinned.slice(0, 2))).toEqual([KEEP_PATH_TITLE, 'New'])
      expect(pinned[0].getAttribute('aria-keyshortcuts')).toBe('Shift+7')
      click(pinned[1])
      expect(labels(all('[role="menu"] [role="menuitem"]').filter((row) => !pinned.includes(row)))).toEqual(['An empty scenario', ARRIVING_FOR_A_DAY, ARRIVING_FOR_A_WEEK])
      press(q('[role="menu"]')!, 'Escape')
    } finally {
      act(() => useUI.getState().setScenario(builtIn))
    }
  })

  it('only the shape a story\'s own swap of diagrams left selected: the path, since the person selected nothing', () => {
    act(() => useUI.getState().select({ nodeIds: [addAgent()] }))
    story.leftItSelected = true
    expect(fromHere()).toEqual({ row: 'From the path this run took', tellsTheSelection: false })
  })
})

/** After the commands of the app have come to stay (the describe above): the time line hands Space on to the key's own command. */
describe('with the app\'s own factory commands: the keyboard on the time line of the run bar', () => {
  beforeAll(() => {
    registerCommands(splitDefs(factoryCommands()))
  })

  it('with the keyboard on the time line of the run bar Space plays and pauses the run, once for a held key, and an arrow still moves along the run', () => {
    expect(getCommand('run.toggle')!.keys).toEqual([PLAY_KEY])
    undo.push(installHotkeys(window))
    addAgent()
    const seek = vi.fn()
    act(() => useRun.setState({ run: aRun(), status: 'ready', motion: 'time', time: 300, seek }))
    const slider = q('[data-testid="playback-bar"] [role="slider"]')!
    // The keyboard comes to the time line as Tab brings it: this DOM draws the focus ring on whatever has the keyboard.
    act(() => slider.focus())
    const plays = () => getCommand('run.toggle')!.checked?.() === true
    press(slider, ' ')
    expect(plays()).toBe(true)
    press(slider, ' ', { repeat: true })
    expect(plays()).toBe(true)
    press(slider, ' ')
    expect([plays(), document.activeElement === slider]).toEqual([false, true])
    press(slider, 'ArrowRight')
    expect(seek).toHaveBeenCalledTimes(1)
  })
})
