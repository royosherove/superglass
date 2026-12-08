// @vitest-environment jsdom
import { act } from 'react'
import type { ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { forgetCommandMeta, splitDefs } from '../../../commands/meta'
import { chordTokens, registerCommands, unregisterCommands } from '../../../commands/registry'
import { engine, factoryGraph, openScenario, pickScenario, runReader, useRun } from '../../../factory'
import { doorway, ticketToPr, toldTicketSteps } from '../../../factory/engine/testcases'
import { factoryDoc } from '../../../factory/engine/testkit'
import { rowsOf } from '../../../factory/story/facts'
import { withWorkName } from '../../../factory/story/path'
import { formatClock, formatMoney } from '../../../factory/words'
import { stopWords } from '../../../factory/words/stops'
import { createDocument, createLayer } from '../../../model/defaults'
import { isTour } from '../../../model/factory'
import type { ArchDocument, ID } from '../../../model/types'
import { bridge } from '../../../scene/bridge'
import { useDoc } from '../../../store/docStore'
import { startStoreSync } from '../../../store/sync'
import { useUI } from '../../../store/uiStore'
import { Dock } from '../Dock'
import { focusDock } from '../shell'
import { FROM_PATH_TITLE, KEEP_PATH_TITLE, ONE_PIECE } from '../shellWords'
import { registerFactoryView } from '../slots'
import { addNote, addStep, goToStep, keepPath } from './actions'
import { Extras } from './Extras'
import { StepCard } from './StepCard'
import { runBeats, STORY_DEFAULTS, useStory } from './store'
import { StoryDock } from './StoryDock'
import { NAME_WORK_TITLE } from './commands'
import { NO_STEPS_YET } from './nextStep'
import { OWN_PATH, STORY_IS } from './storyWords'
import { WorkCard } from './WorkCard'

/**
 * The storyboard, the card on the stage and the two buttons, on the real stores and the real engine, in a DOM
 * without layout (docs/design/ai-factory-spec.md, 9.5 and 2.2; docs/design/ai-factory-story.md, 3.6). Where
 * things sit, what a low dock leaves out and how the row scrolls are checked against the running app; this
 * covers what each part shows and what the pointer and the keys do. No time and no sum is pinned: what a run
 * says is read from the run. The factories are the engine's own fixtures (src/factory/engine/testcases.ts), not
 * the examples that ship, which change with what they are to show.
 *
 * The actions are the real ones. Three of them are also watched (`keepPath`, `addStep`, `addNote`): what a cell
 * or a button calls is this file's to pin; what keeping a path then does is the shared command's
 * (`scenario.fromHere`).
 */

vi.setConfig({ testTimeout: 60_000 })

vi.mock('./actions', async (original) => {
  const real = await original<typeof import('./actions')>()
  return { ...real, keepPath: vi.fn(real.keepPath), addStep: vi.fn(real.addStep), addNote: vi.fn(real.addNote) }
})

/**
 * A stand-in for the shared command that keeps a path as a story, under its own id: whether it can run and why
 * not are this file's to set, so that what the cell and the button show of it can be told from what they do.
 */
const fromHere = { enabled: true, why: 'Press P first: there is no path to keep yet', run: vi.fn() }

function registerFromHere(): () => void {
  registerCommands(
    splitDefs([
      {
        id: 'scenario.fromHere',
        title: FROM_PATH_TITLE,
        group: 'Factory',
        keys: ['Shift+7'],
        run: fromHere.run,
        enabled: () => fromHere.enabled,
        meta: { unavailable: () => fromHere.why },
      },
    ]),
  )
  return () => {
    unregisterCommands(['scenario.fromHere'])
    forgetCommandMeta(['scenario.fromHere'])
  }
}
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

startStoreSync()

let host: HTMLDivElement
let root: Root

const q = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector)
const all = (selector: string) => [...document.querySelectorAll<HTMLElement>(selector)]
const words = (el: Element | null | undefined) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim()
const list = () => q('[role="listbox"]')!
const cards = () => all('.story-card:not(.story-card--title)')
const card = (index: number) => q(`.story-card[data-index="${index}"]`)!
const lit = () => all('.story-card.is-lit').map((el) => Number(el.dataset.index))
const run = () => useRun.getState()
const story = () => useStory.getState()
const steps = () => openScenario().steps
const undoSteps = () => useDoc.getState().past.length

/** What the cards of a story are called: steps (a scenario with none has stops). */
const A_STORYS = stopWords({ steps: ['told'] })

function mount(node: ReactNode): void {
  act(() => root.render(node))
}

/** Opens a document in Story, with its run worked out and the playhead at the start. */
function open(doc: ArchDocument): void {
  act(() => {
    useDoc.getState().setDocument(doc)
    goToStep(-1)
  })
}

/** A title for each of the fixture's fourteen told steps, in their order. */
const TITLES = [
  'A ticket',
  'A pickup note',
  'Ask the model',
  'Through the gateway',
  'Run the tests',
  'Open a pull request',
  'CI runs',
  'CI goes red',
  'Push a fix',
  'CI runs again',
  'A first pass',
  'A person reads it',
  'Approved',
  'Shipped',
]

/** The engine's fixture "ticket to PR" as a document on two layers: the line, and under it what the agent calls. */
function ticketLine(spec = ticketToPr()): ArchDocument {
  const doc = factoryDoc(spec.shapes, spec.connectors)
  doc.layers[0].name = 'The line'
  const under = createLayer('What the agent calls', 1, 'under')
  doc.layers.push(under)
  for (const id of ['computers', 'gateway', 'model', 'tools', 'conversation']) doc.nodes[id].layerId = under.id
  return doc
}

/**
 * That fixture with its told path as the scenario in hand, "Ticket to merged pull request": fourteen steps, in
 * which CI goes red once, the agent fixes it and a person approves.
 */
function openTold(line = ticketLine()): void {
  open(line)
  act(() => {
    const id = useDoc.getState().addScenario({
      name: 'Ticket to merged pull request',
      starts: [{ at: { node: 'ticket' }, when: 0 }],
      steps: toldTicketSteps.map((step, i) => ({ ...step, hops: step.hops.map((hop) => ({ ...hop })), title: TITLES[i] })),
    })
    pickScenario(id)
    goToStep(-1)
  })
}

/** The engine's fixture "a doorway": the path goes into the shape "Build", through the diagram inside it, and out. */
function withAnInside(): ArchDocument {
  const spec = doorway()
  return factoryDoc(spec.shapes, spec.connectors, spec.inner)
}

/** A key pressed with the keyboard in the list, as a browser sends it. */
function key(name: string, init: KeyboardEventInit = {}): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...init })
  act(() => void list().dispatchEvent(event))
  return event
}

function mouse(type: 'mousedown' | 'click' | 'dblclick', el: Element): MouseEvent {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true })
  act(() => void el.dispatchEvent(event))
  return event
}

/** The told example without its step "CI runs": the work never reaches CI the first time, so what follows there cannot happen. */
function breakTheStory(): ID[] {
  act(() => {
    const told = openScenario()
    useDoc.getState().updateScenario(told.id, { steps: told.steps.filter((step) => step.title !== 'CI runs') })
    goToStep(-1)
  })
  const bad = engine
    .checkScenario(factoryGraph(), openScenario())
    .map((problem) => ('step' in problem.at ? problem.at.step : undefined))
    .filter((step): step is ID => step !== undefined)
  expect(bad.length).toBeGreaterThan(0)
  return bad
}

beforeEach(() => {
  useUI.setState({
    appMode: 'factory',
    factoryView: 'story',
    scenarioId: null,
    toasts: [],
    selection: { nodeIds: [], edgeIds: [] },
    exporting: false,
    showUI: true,
    sidePanel: 'design',
  })
  useRun.setState({ speed: 1, motion: 'beats', lightBeats: true })
  useStory.setState({ settings: { ...STORY_DEFAULTS }, recording: false, asking: null, route: false, angle: null, focus: null, draft: null })
  vi.mocked(keepPath).mockClear()
  vi.mocked(addStep).mockClear()
  vi.mocked(addNote).mockClear()
  fromHere.enabled = true
  fromHere.run.mockClear()
  bridge.camera = null
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

describe('the storyboard', () => {
  it('is a list box named "Steps of the story": the title, then one card a step, each read as the design says', () => {
    openTold()
    mount(<StoryDock />)
    expect(list().getAttribute('aria-label')).toBe('Steps of the story')
    expect(list().getAttribute('aria-orientation')).toBe('horizontal')
    expect(cards()).toHaveLength(14)
    expect(all('[role="listbox"] [role="option"]')).toHaveLength(15)

    const told = steps()
    cards().forEach((el, i) => {
      expect(el.querySelector('.story-card__number')?.textContent).toBe(String(i + 1))
      expect(el.querySelector('.story-card__title')?.textContent).toBe(told[i].title)
      expect(el.querySelector('.story-card__say')?.textContent).toBe(told[i].say)
      expect(el.getAttribute('aria-label')).toBe(`Step ${i + 1} of 14: ${told[i].title}. ${told[i].say}`)
      expect(el.querySelector('.story-card__when')?.firstElementChild?.textContent).toBe(formatClock(run().run!, runBeats()[i].start))
    })

    // Before the first: the story's name, which stands for the start. After the last: the cell that adds a step.
    const title = q('.story-card--title')!
    expect([...title.children].map(words)).toEqual(['Title', 'Ticket to merged pull request'])
    // No stop of this story tells more than one step: no card says so.
    expect(all('[data-testid="step-more"]')).toEqual([])
    expect(title.dataset.index).toBe('-1')
    expect(title.getAttribute('aria-label')).toBe('The start, before step 1 of 14: Ticket to merged pull request')
    expect(words(q('.story-add'))).toBe('Add a step')
    expect(q('.story-add')?.dataset.command).toBe('story.addStep')
    expect(q('.story-add')?.closest('[role="listbox"]')).toBeNull()
  })

  it('puts the outcome a step leaves on, in its tone, and the lap on its card', () => {
    openTold()
    mount(<StoryDock />)
    const red = cards().find((el) => el.querySelector('.story-card__title')?.textContent === 'CI goes red')!
    expect(red.dataset.tone).toBe('bad')
    expect(all('.story-chip').filter((chip) => red.contains(chip)).map(words)).toEqual(['failed', 'lap 2'])
    expect(red.querySelector<HTMLElement>('.story-chip')?.dataset.tone).toBe('bad')
    // A step that leaves on nothing in particular has no edge and no chips.
    const first = card(0)
    expect(first.dataset.tone).toBeUndefined()
    expect(first.querySelector('.story-card__chips')).toBeNull()
    // Never more than two chips on a card.
    for (const el of cards()) expect(el.querySelectorAll('.story-chip').length).toBeLessThanOrEqual(2)
  })

  it('draws the band over the cards: consecutive steps on one layer share a piece, in the layer’s colour', () => {
    openTold()
    mount(<StoryDock />)
    const chapters = all('.story-chapter[role="group"]')
    const layers = Object.fromEntries(useDoc.getState().doc.layers.map((layer) => [layer.name, layer.color]))
    // Each piece names its layer, is in that layer's colour, and no two neighbours are the same layer.
    chapters.forEach((chapter, i) => {
      const band = chapter.querySelector<HTMLElement>('.story-band')!
      const label = words(band.querySelector('.story-band__label'))
      expect(chapter.getAttribute('aria-label')).toBe(label)
      expect(band.style.getPropertyValue('--band')).toBe(layers[label])
      expect(band.classList.contains('story-band--inside')).toBe(false)
      // The layer's colour is beside its name on every piece, before it, whatever the name leaves of the bar.
      expect([...band.querySelector('.story-band__label')!.children].map((el) => el.className)).toEqual(['story-band__swatch', 'story-band__name'])
      if (i > 0) expect(label).not.toBe(words(chapters[i - 1].querySelector('.story-band__label')))
    })
    expect(chapters.length).toBeLessThan(14)
    expect(chapters.reduce((sum, chapter) => sum + chapter.querySelectorAll('.story-card').length, 0)).toBe(14)
    expect(chapters.some((chapter) => chapter.querySelectorAll('.story-card').length > 1)).toBe(true)
  })

  it('names the band "Inside Build", in the accent, over a stop inside that shape', () => {
    // The path the lead finds by itself goes into the shape and out again: a card for each stop of it.
    open(withAnInside())
    mount(<StoryDock />)
    expect(cards()).toHaveLength(run().beats)
    const bands = all('.story-chapter[role="group"] .story-band')
    const labels = bands.map((band) => words(band.querySelector('.story-band__label')))
    expect(labels).toContain('Inside Build')
    const layer = useDoc.getState().doc.layers[0]
    bands.forEach((band, i) => {
      const inside = labels[i].startsWith('Inside ')
      expect(band.classList.contains('story-band--inside'), labels[i]).toBe(inside)
      // The accent is the style sheet's: no colour of a layer is given to the inside of a shape, and no swatch.
      expect(band.style.getPropertyValue('--band'), labels[i]).toBe(inside ? '' : layer.color)
      expect(band.querySelector('.story-band__swatch') !== null, labels[i]).toBe(!inside)
      if (!inside) expect(labels[i]).toBe(layer.name)
    })
    // It goes in from the main diagram and comes out to it again.
    expect(labels[0]).toBe(layer.name)
    expect(labels.at(-1)).toBe(layer.name)
  })

  it('shows a stop that tells several steps as one card: the first step’s title and caption, and how many more it tells', () => {
    openTold()
    const reader = runReader()!
    const rows = rowsOf(useDoc.getState().doc, factoryGraph(), run().run!, reader, openScenario(), runBeats(), [])
    const row = { ...rows[4], folded: [{ id: 'x1', title: 'Post to the thread' }, { id: 'x2', title: 'Ask the model again' }] }
    mount(
      <div role="listbox">
        <StepCard id="one" row={{ ...rows[3], folded: [] }} count={12} stop={A_STORYS} lit={false} />
        <StepCard id="two" row={row} count={12} stop={A_STORYS} lit={false} />
      </div>,
    )
    const [plain, told] = cards()
    expect(plain.querySelector('[data-testid="step-more"]')).toBeNull()
    expect(plain.getAttribute('title')).toBeNull()
    // One card: the title and the caption are the first step's, as the row has them.
    expect(told.querySelector('.story-card__title')?.textContent).toBe(rows[4].title)
    expect(told.querySelector('.story-card__say')?.textContent).toBe(rows[4].say)
    expect(words(told.querySelector('[data-testid="step-more"]'))).toBe('+2')
    expect(told.getAttribute('title')).toBe('Told with 2 more steps: Post to the thread, Ask the model again')
    expect(told.getAttribute('aria-label')).toBe(`Step 5 of 12: ${rows[4].title}. ${rows[4].say} Told with 2 more steps: Post to the thread, Ask the model again.`)

    // One more step is said as one; why a step cannot happen stays the card's tooltip and is read last.
    act(() =>
      root.render(
        <div role="listbox">
          <StepCard id="two" row={{ ...row, folded: [{ id: 'x1', title: 'Post to the thread' }], problem: 'Step 5 cannot happen: nothing leads there.' }} count={12} stop={A_STORYS} lit />
        </div>,
      ),
    )
    const again = cards()[0]
    expect(words(again.querySelector('[data-testid="step-more"]'))).toBe('+1')
    expect(again.getAttribute('title')).toBe('Step 5 cannot happen: nothing leads there.')
    expect(again.getAttribute('aria-label')).toBe(
      `Step 5 of 12: ${rows[4].title}. ${rows[4].say} Told with one more step: Post to the thread. Step 5 cannot happen: nothing leads there.`,
    )
  })

  it('flags a step that cannot happen, dashes its card and says why', () => {
    openTold()
    const bad = breakTheStory()
    mount(<StoryDock />)
    const told = steps()
    const flagged = cards().filter((el) => el.classList.contains('is-impossible'))
    expect(flagged.map((el) => told[Number(el.dataset.index)].id)).toEqual(told.filter((step) => bad.includes(step.id)).map((step) => step.id))
    for (const el of flagged) {
      const i = Number(el.dataset.index)
      expect(el.querySelector('[data-testid="step-flag"]')).not.toBeNull()
      const why = el.getAttribute('title')
      expect(why).toMatch(new RegExp(`^Step ${i + 1} cannot happen: `))
      // The card is read as its step and then why, in the sentence's own words: "cannot happen" is said once.
      expect(el.getAttribute('aria-label')).toBe(`Step ${i + 1} of ${told.length}: ${told[i].title}. ${told[i].say} ${why}`)
      expect(el.getAttribute('aria-label')?.match(/cannot happen/g)).toHaveLength(1)
    }
    for (const el of cards().filter((one) => !flagged.includes(one))) {
      expect(el.querySelector('[data-testid="step-flag"]')).toBeNull()
      expect(el.getAttribute('title')).toBeNull()
    }
  })

  it('shows a title that is cut short on its card whole with the pointer on it, then what the card says, and says nothing twice for one that fits', () => {
    openTold()
    const bad = breakTheStory()
    mount(<StoryDock />)
    const told = steps()
    const titleOf = (el: HTMLElement) => el.querySelector<HTMLElement>('.story-card__title')!
    const pointerOn = (el: HTMLElement) => act(() => void el.dispatchEvent(new MouseEvent('pointerover', { bubbles: true })))
    /** As a browser reports two lines that do not hold the words, or do: a DOM without layout measures nothing. */
    const measure = (el: HTMLElement, lines: number) => {
      Object.defineProperty(el, 'scrollHeight', { configurable: true, value: lines * 16 })
      Object.defineProperty(el, 'clientHeight', { configurable: true, value: 32 })
    }

    // A step that can happen: the card has no tooltip, and its title has one only while it is cut.
    const plain = cards().find((el) => !el.classList.contains('is-impossible'))!
    const title = titleOf(plain)
    const whole = told[Number(plain.dataset.index)].title
    pointerOn(title)
    expect(title.hasAttribute('title')).toBe(false)
    measure(title, 3)
    pointerOn(title)
    expect(title.title).toBe(whole)
    expect(plain.getAttribute('title')).toBeNull()
    // A pixel of rounding is not a third line.
    Object.defineProperty(title, 'scrollHeight', { configurable: true, value: 33 })
    pointerOn(title)
    expect(title.hasAttribute('title')).toBe(false)
    measure(title, 2)
    pointerOn(title)
    expect(title.hasAttribute('title')).toBe(false)

    // A step that cannot happen: over its cut title the browser shows the title's tooltip, not the card's, so
    // why it cannot happen comes after the title there. The card's own tooltip stays what it was.
    const flagged = cards().find((el) => el.classList.contains('is-impossible'))!
    expect(bad).toContain(told[Number(flagged.dataset.index)].id)
    const why = flagged.getAttribute('title')
    expect(why).toMatch(/cannot happen: /)
    const cut = titleOf(flagged)
    measure(cut, 4)
    pointerOn(cut)
    expect(cut.title).toBe(`${told[Number(flagged.dataset.index)].title}\n${why}`)
    expect(flagged.getAttribute('title')).toBe(why)
    // What the card is read as does not change with the pointer.
    expect(flagged.getAttribute('aria-label')?.match(/cannot happen/g)).toHaveLength(1)
  })

  it('lights the card on the stage, and only that one, as the playhead moves', () => {
    openTold()
    mount(<StoryDock />)
    expect(lit()).toEqual([-1])
    expect(list().getAttribute('aria-activedescendant')).toBe(q('.story-card--title')!.id)
    act(() => run().stepForward())
    expect(lit()).toEqual([0])
    act(() => run().seekBeat(8))
    expect(lit()).toEqual([8])
    expect(card(8).getAttribute('aria-selected')).toBe('true')
    expect(card(7).getAttribute('aria-selected')).toBe('false')
    expect(list().getAttribute('aria-activedescendant')).toBe(card(8).id)
  })

  it('a click goes to the step and gives the keyboard back to the stage; a double-click goes to its caption', () => {
    openTold()
    mount(<StoryDock />)
    const field = document.createElement('input')
    document.body.append(field)
    field.focus()
    expect(document.activeElement).toBe(field)

    // A press on a card does not bring the keyboard to the dock.
    expect(mouse('mousedown', card(4)).defaultPrevented).toBe(true)
    act(() => run().play())
    mouse('click', card(4).querySelector('.story-card__title')!)
    expect(run().beat).toBe(4)
    expect(run().playing).toBe(false)
    expect(lit()).toEqual([4])
    expect(document.activeElement).toBe(document.body)

    mouse('click', q('.story-card--title')!)
    expect(run().beat).toBe(-1)

    mouse('click', card(6))
    mouse('click', card(6))
    mouse('dblclick', card(6))
    expect(run().beat).toBe(6)
    expect(story().focus).toBe('caption')
    expect(useUI.getState().sidePanel).toBe('view')
    field.remove()
  })

  it('leaves "Go to the list of steps" to the Story tab: the wish is not the dock’s to take or to clear', () => {
    openTold()
    act(() => goToStep(3))
    mount(<StoryDock />)
    act(() => useStory.setState({ focus: 'steps' }))
    expect(document.activeElement).not.toBe(list())
    expect(story().focus).toBe('steps')
  })

  it('takes the keyboard the way every dock does, through the shell: the list, with the card on the stage as its active option', async () => {
    // A DOM without layout gives nothing a box; the shell goes to the first control that has one.
    const realRects = HTMLElement.prototype.getClientRects
    HTMLElement.prototype.getClientRects = function rects(this: HTMLElement) {
      return (this.isConnected ? [{}] : []) as unknown as DOMRectList
    }
    // Story's dock in the view's place, closed as it starts, in the frame the shell draws round a dock.
    const unregister = registerFactoryView('story', { Dock: StoryDock, dock: { open: false, height: 132 } })
    try {
      openTold()
      act(() => goToStep(3))
      act(() => useUI.getState().setDock({ open: false }))
      mount(
        <div className="app__dock">
          <Dock />
        </div>,
      )
      expect(q('[data-testid="story-dock"]')).toBeNull()
      let moved = false
      act(() => {
        moved = focusDock()
      })
      expect(moved).toBe(true)
      expect(useUI.getState().dock.story.open).toBe(true)
      // After the event that asked, once the dock is on the page.
      await act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)))
      expect(document.activeElement).toBe(list())
      expect(list().getAttribute('aria-activedescendant')).toBe(card(3).id)
      // And its own keys work from there.
      key('ArrowRight')
      expect(run().beat).toBe(4)
    } finally {
      act(() => useUI.getState().setDock({ open: false }))
      unregister()
      HTMLElement.prototype.getClientRects = realRects
    }
  })

  it('the keys of the list: arrows, Home and End, the page keys and a typed number go to a step and take the stage along', () => {
    openTold()
    mount(<StoryDock />)
    act(() => list().focus())
    const at = () => run().beat
    const pressed: Array<[string, number, boolean]> = []
    const press = (name: string) => {
      const event = key(name)
      pressed.push([name, at(), event.defaultPrevented])
    }
    for (const name of ['ArrowRight', 'ArrowRight', 'ArrowLeft', 'End', 'ArrowRight', 'Home', 'ArrowLeft', 'PageDown', 'PageDown', 'PageUp', '1', '4', '5', '9', '9', '0']) press(name)
    expect(pressed).toEqual([
      ['ArrowRight', 0, true],
      ['ArrowRight', 1, true],
      ['ArrowLeft', 0, true],
      ['End', 13, true],
      ['ArrowRight', 13, true],
      ['Home', -1, true],
      ['ArrowLeft', -1, true],
      ['PageDown', 0, true],
      ['PageDown', 1, true],
      ['PageUp', 0, true],
      // 1: step 1. 14: step 14. 145 names no step, so 5: step 5. 59 names none, so 9; 99 none, so 9 again; 90 none, and 0 none.
      ['1', 0, true],
      ['4', 13, true],
      ['5', 4, true],
      ['9', 8, true],
      ['9', 8, true],
      ['0', 8, true],
    ])
    expect(lit()).toEqual([8])
    expect(document.activeElement).toBe(list())

    // What is not the list's goes on to the commands: the step keys, the view's chords, a letter.
    for (const [name, init] of [["'", {}], [';', {}], ['p', {}], ['%', { shiftKey: true }], ['ArrowRight', { metaKey: true }], ['ArrowUp', {}]] as const) {
      expect(key(name, init).defaultPrevented, name).toBe(false)
    }
    expect(at()).toBe(8)
  })

  it('Enter goes to the caption of the step on the stage', () => {
    openTold()
    mount(<StoryDock />)
    act(() => list().focus())
    key('ArrowRight')
    expect(key('Enter').defaultPrevented).toBe(true)
    expect(story().focus).toBe('caption')
    expect(useUI.getState().sidePanel).toBe('view')
  })

  it('Delete removes the step on the stage as one undo step, and leaves the selection of the diagram alone', () => {
    openTold()
    mount(<StoryDock />)
    const shape = Object.keys(useDoc.getState().doc.nodes)[0]
    act(() => useUI.getState().select({ nodeIds: [shape], edgeIds: [] }))
    act(() => list().focus())
    key('End')
    const before = steps().map((step) => step.id)
    const undo = undoSteps()
    expect(key('Delete').defaultPrevented).toBe(true)
    expect(steps().map((step) => step.id)).toEqual(before.slice(0, -1))
    expect(undoSteps()).toBe(undo + 1)
    expect(Object.keys(useDoc.getState().doc.nodes)).toContain(shape)
    expect(useUI.getState().selection.nodeIds).toEqual([shape])
    expect(cards()).toHaveLength(13)
    // The keyboard is still in the list, on the card that is on the stage now.
    expect(document.activeElement).toBe(list())
    expect(lit()).toEqual([run().beat])
    expect(list().getAttribute('aria-activedescendant')).toBe(card(run().beat).id)

    // The same from the key a laptop calls Delete; at the start there is no step to remove.
    expect(key('Backspace').defaultPrevented).toBe(true)
    expect(steps()).toHaveLength(12)
    key('Home')
    expect(key('Delete').defaultPrevented).toBe(true)
    expect(steps()).toHaveLength(12)
  })

  it('Alt with Left and Right moves the step on the stage, and the stage stays with it', () => {
    openTold()
    mount(<StoryDock />)
    act(() => list().focus())
    key('5')
    const before = steps().map((step) => step.id)
    expect(key('ArrowRight', { altKey: true }).defaultPrevented).toBe(true)
    const later = steps().map((step) => step.id)
    expect(later[5]).toBe(before[4])
    expect(later[4]).toBe(before[5])
    expect(steps()[run().beat].id).toBe(before[4])
    expect(key('ArrowLeft', { altKey: true }).defaultPrevented).toBe(true)
    expect(steps().map((step) => step.id)).toEqual(before)
    expect(steps()[run().beat].id).toBe(before[4])
    // The first step has nowhere earlier to go: the key is still the list's, and nothing moves.
    key('Home')
    key('ArrowRight')
    expect(key('ArrowLeft', { altKey: true }).defaultPrevented).toBe(true)
    expect(steps().map((step) => step.id)).toEqual(before)
  })

  it('Escape gives the keyboard back to the stage and is not passed on', () => {
    openTold()
    mount(<StoryDock />)
    act(() => useUI.getState().select({ nodeIds: [Object.keys(useDoc.getState().doc.nodes)[0]], edgeIds: [] }))
    act(() => list().focus())
    expect(key('Escape').defaultPrevented).toBe(true)
    expect(document.activeElement).toBe(document.body)
    expect(useUI.getState().selection.nodeIds).toHaveLength(1)
  })

  it('for a scenario with no steps the cards are the path the work takes by itself, and the cell after them adds the first step', () => {
    open(ticketLine())
    mount(<StoryDock />)
    expect(openScenario().steps).toHaveLength(0)
    expect(cards()).toHaveLength(run().beats)
    const cell = () => q<HTMLButtonElement>('.story-add')!
    expect(cell().dataset.command).toBe('story.addStep')
    expect(words(cell().querySelector('span'))).toBe('Add the first step')
    expect(cell().disabled).toBe(false)
    vi.useFakeTimers()
    try {
      act(() => cell().click())
      act(() => void vi.runAllTimers())
      // One press adds the first step along the only way; the path is not kept whole.
      expect(vi.mocked(addStep).mock.calls).toEqual([[]])
      expect(vi.mocked(keepPath)).not.toHaveBeenCalled()
      expect(openScenario().steps).toHaveLength(1)
      expect(words(cell().querySelector('span'))).toBe('Add a step')
    } finally {
      vi.useRealTimers()
    }
  })

  it('for a scenario with no steps the title card counts the stops of the work\'s own path, as the playback bar does: never "step 1 of" a story nobody told', () => {
    open(ticketLine())
    mount(<StoryDock />)
    expect(openScenario().steps).toHaveLength(0)
    expect(run().beats).toBeGreaterThan(1)
    expect(q('.story-card--title')?.getAttribute('aria-label')).toBe(`The start, before stop 1 of ${run().beats}: ${openScenario().name}`)
    // And each card after it is a stop of that path.
    expect(cards().map((card) => card.getAttribute('aria-label')?.split(':')[0])).toEqual(cards().map((_, at) => `Stop ${at + 1} of ${run().beats}`))
  })

  it('"Add a step" runs once the click is over, so that the keyboard stays where the command puts it', () => {
    openTold()
    mount(<StoryDock />)
    expect(q('.story-add')?.dataset.command).toBe('story.addStep')
    vi.useFakeTimers()
    try {
      act(() => q('.story-add')!.click())
      // Not inside the click: the kit takes the keyboard from whatever a click leaves it on.
      expect(vi.mocked(addStep)).not.toHaveBeenCalled()
      act(() => void vi.runAllTimers())
      expect(vi.mocked(addStep).mock.calls).toEqual([[]])
      expect(vi.mocked(keepPath)).not.toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
  })

  it('for a tour the cell after the cards reads "Add a caption": nothing travels, so no way leads on, and its next stop is a caption', () => {
    openTold()
    const shapes = Object.keys(useDoc.getState().doc.nodes).slice(0, 3)
    act(() => {
      // Captions only, and nothing listed: it tells the drawing and has no lead (2.3).
      const id = useDoc.getState().addScenario({
        name: 'The line, part by part',
        starts: [],
        steps: shapes.map((node, i) => ({ id: `tour_${i}`, hops: [], at: { node }, say: `Part ${i + 1}.` })),
      })
      pickScenario(id)
      goToStep(-1)
    })
    expect(isTour(openScenario())).toBe(true)
    mount(<StoryDock />)
    // A card for each stop, and nothing said of connectors that are gone: a tour is captions by design.
    expect(cards()).toHaveLength(3)
    expect(all('[data-testid="story-note"]')).toHaveLength(0)
    const cell = () => q<HTMLButtonElement>('.story-add')!
    expect(cell().dataset.command).toBe('story.note')
    expect(words(cell().querySelector('span'))).toBe('Add a caption')
    expect(cell().disabled).toBe(false)
    vi.useFakeTimers()
    try {
      act(() => cell().click())
      // Not inside the click: the new caption takes the cursor, and the kit would take it back as the click ends.
      expect(vi.mocked(addNote)).not.toHaveBeenCalled()
      act(() => void vi.runAllTimers())
      expect(vi.mocked(addNote).mock.calls).toEqual([[]])
      expect(vi.mocked(addStep)).not.toHaveBeenCalled()
      expect(vi.mocked(keepPath)).not.toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
    // The real action: one caption more, with nothing moving, and the scenario is still a tour.
    expect(steps()).toHaveLength(4)
    expect(steps().every((step) => step.hops.length === 0)).toBe(true)
    expect(isTour(openScenario())).toBe(true)
  })

  it('says of the story as a whole what the design has a sentence for, in a cell at the head of the row', () => {
    const notes = () => all('[data-testid="story-note"]').map((el) => [el.dataset.about, words(el)])
    openTold()
    mount(<StoryDock />)
    // A story that can be told as written has nothing said of it.
    expect(notes()).toEqual([])

    // A scenario that sends a stream has nothing said of it either: Story tells its lead alone (2.3), so there is
    // no other piece of work on the stage to follow.
    act(() => {
      const id = useDoc.getState().addScenario({ name: 'A stream', load: 'stream' })
      pickScenario(id)
      goToStep(-1)
    })
    expect(openScenario().load).toBe('stream')
    expect(notes()).toEqual([])

    // The run on the stage is of the open inner diagram alone: the core's line.
    act(() => useRun.setState({ alone: true }))
    try {
      expect(notes()).toEqual([['alone', 'This diagram alone: no work reaches it from outside in this scenario.']])
      const note = q('[data-testid="story-note"]')!
      expect(note.getAttribute('role')).toBe('note')
      // Outside the list, which has options and nothing else, and after it in the document (the style sheet
      // draws it first): the first control of the dock, where F6 lands, stays the list of steps.
      expect(note.closest('[role="listbox"]')).toBeNull()
      expect(list().compareDocumentPosition(note) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    } finally {
      act(() => useRun.setState({ alone: false }))
    }
  })

  it('says that a story has lost its connectors, keeps its captions as cards, and records on from step 1', () => {
    openTold()
    mount(<StoryDock />)
    act(() => {
      const told = openScenario()
      useDoc.getState().updateScenario(told.id, { steps: told.steps.map(({ at: _at, ...step }) => ({ ...step, hops: [] })) })
      goToStep(-1)
    })
    const note = q('[data-testid="story-note"][data-about="gone"]')!
    expect(words(note.querySelector('p'))).toBe("This story's connectors are no longer in the diagram. Its captions are kept.")
    // The note's button is a stop after the list of steps, never before it.
    expect(all('[data-testid="story-dock"] [tabindex="0"], [data-testid="story-dock"] button')[0]).toBe(list())
    expect(cards()).toHaveLength(14)
    const record = [...note.querySelectorAll('button')].find((button) => words(button) === 'Record from step 1')!
    act(() => record.click())
    expect(steps()).toHaveLength(1)
    expect(story().recording).toBe(true)
  })

  it('says the core\'s sentence, with "Fix it in Build", where nothing starts work', () => {
    // A circle of three shapes: a hand-off arrives at each, so no shape stands in as the start.
    open(
      factoryDoc(
        [
          { id: 'one', label: 'One', by: 'agent' },
          { id: 'two', label: 'Two', by: 'agent' },
          { id: 'three', label: 'Three', by: 'agent' },
        ],
        [
          { id: 'a', from: 'one', to: 'two' },
          { id: 'b', from: 'two', to: 'three' },
          { id: 'c', from: 'three', to: 'one' },
        ],
      ),
    )
    mount(<StoryDock />)
    const said = factoryGraph().problems.find((problem) => problem.code === 'noSource')?.say
    expect(said).toBeTruthy()
    const note = q('[data-testid="story-note"][data-about="noSource"]')!
    expect(words(note.querySelector('p'))).toBe(said)
    const fix = [...note.querySelectorAll('button')].find((button) => words(button).startsWith('Fix it in Build'))!
    act(() => fix.click())
    expect(useUI.getState().factoryView).toBe('build')
  })

  it('says nothing of a shape that stands in as the start once a person has said that it is meant to be the start', () => {
    const notes = () => all('[data-testid="story-note"]').map((el) => [el.dataset.about, words(el.querySelector('p'))])
    open(
      factoryDoc(
        [
          { id: 'a', label: 'Agent', by: 'agent', takes: 100, varies: 0 },
          { id: 'b', label: 'CI pipeline', by: 'code', takes: 200, varies: 0 },
        ],
        [{ id: 'ab', from: 'a', to: 'b' }],
      ),
    )
    mount(<StoryDock />)
    // No trigger: Agent stands in as the start, and the core's sentence is at the head of the row of cards.
    const said = factoryGraph().problems.find((problem) => problem.code === 'noSource')?.say
    expect(said).toBeTruthy()
    expect(notes()).toEqual([['noSource', said]])
    expect(cards().length).toBeGreaterThan(0)

    // As "That is intended" and "Make Agent the start" write it in Build.
    act(() => {
      const agent = useDoc.getState().doc.nodes.a
      useDoc.getState().updateNode('a', { factory: { ...agent.factory, facts: { ...agent.factory?.facts, 'intended.noSource': 'yes' } } })
    })
    // The engine still says that Agent only stands in; Build's list has nothing to fix there, and the dock sends nobody to it.
    expect(factoryGraph().problems.some((problem) => problem.code === 'noSource')).toBe(true)
    expect(notes()).toEqual([])
    expect(all('button').some((button) => words(button).startsWith('Fix it in Build'))).toBe(false)
    expect(cards().length).toBeGreaterThan(0)
  })

  it('says one line where there is nothing to tell', () => {
    open(createDocument('Empty'))
    mount(<StoryDock />)
    expect(q('[role="listbox"]')).toBeNull()
    expect(words(q('[data-testid="story-dock"]'))).toBe(`Nothing to tell yet. ${STORY_IS} Draw a factory first, or open one.`)
  })

  it('draws a story of 200 steps, one card a step, and still goes to the last by a typed number', () => {
    openTold()
    act(() => {
      const told = openScenario()
      // The same caption with nothing moving, two hundred times: a long story costs the engine nothing to tell.
      const many = Array.from({ length: 200 }, (_, i) => ({ id: `note_${i}`, hops: [], say: `Note ${i + 1}.` }))
      useDoc.getState().updateScenario(told.id, { steps: many })
      goToStep(-1)
    })
    mount(<StoryDock />)
    expect(cards()).toHaveLength(200)
    act(() => list().focus())
    key('2')
    key('0')
    key('0')
    expect(run().beat).toBe(199)
    expect(lit()).toEqual([199])
  })
})

describe('the card on the stage', () => {
  const work = () => q('[data-testid="work-card"]')
  const lines = () => all('[data-testid="work-card"] .story-work__line').map(words)
  const kinds = () => all('.story-work__kind').map((el) => [words(el), el.dataset.when])

  it('before the first step: the piece of work, what it is, "not started", and the key that begins', () => {
    openTold()
    mount(<WorkCard />)
    expect(work()?.getAttribute('aria-label')).toBe(ONE_PIECE)
    expect(words(q('.story-work__head'))).toBe(ONE_PIECE)
    // The lead of the example has no name: the first line is its kind's, the second what it is now.
    expect(words(q('.story-work__name'))).toBe('Task')
    expect(words(q('[data-testid="work-count"]'))).toBe('14 steps')
    expect(lines()).toEqual(['task, not started', 'Step forward for the first step'])
    expect(q('.story-work__tile svg')).not.toBeNull()
    expect(q('[data-testid="work-clock"]')).toBeNull()
    expect(q('.story-work__lineage')).toBeNull()
  })

  it('at a step: what it is and where, the stop, what it has been and is (never what it will become), the clock, the time in and the money so far', () => {
    openTold()
    mount(<WorkCard />)
    act(() => goToStep(0))
    expect(words(q('[data-testid="work-count"]'))).toBe('1 of 14')
    expect(words(q('.story-work__name'))).toBe('Task')
    expect(lines()).toEqual(['task, at agent'])
    // It becomes a pull request later in the story: the card does not say so ahead of it.
    expect(kinds()).toEqual([['task', 'now']])
    expect(q('.story-work__lineage')?.getAttribute('aria-label')).toBe('What the work has been and is')

    const opened = steps().findIndex((step) => step.title === 'Open a pull request')
    act(() => goToStep(opened))
    const beat = runBeats()[opened]
    expect(words(q('[data-testid="work-count"]'))).toBe(`${opened + 1} of 14`)
    expect(words(q('.story-work__name'))).toBe('Pull request')
    expect(lines()).toEqual(['pull request, at pr'])
    expect(kinds()).toEqual([
      ['task', 'before'],
      ['pull request', 'now'],
    ])
    expect(q('.story-work__kind[data-when="now"]')?.getAttribute('aria-current')).toBe('step')
    const clock = all('[data-testid="work-clock"] > span').map(words)
    expect(clock[0]).toBe(formatClock(run().run!, beat.start))
    expect(clock[1]).toMatch(/ in$/)
    expect(clock[2]).toBe(`${formatMoney(runReader()!.totals(beat.end).cost)} so far`)

    // The money counts with the playhead: by the last step it is the whole run's.
    act(() => goToStep(13))
    expect(all('[data-testid="work-clock"] > span').map(words)[2]).toBe(`${formatMoney(run().run!.totals.cost)} so far`)
    // The second visit to the agent says its lap.
    const red = steps().findIndex((step) => step.title === 'CI goes red')
    act(() => goToStep(red))
    expect(all('[data-testid="work-clock"] > span').map(words)).toContain('lap 2')
  })

  it('on a drawing that names no cost the clock says no money at any step: the clock, the time in and the lap alone', () => {
    const spec = ticketToPr()
    openTold(ticketLine({ ...spec, shapes: spec.shapes.map(({ cost: _cost, costPerHour: _anHour, ...shape }) => shape) }))
    mount(<WorkCard />)
    expect(run().run!.totals.cost).toBe(0)
    const clock = () => all('[data-testid="work-clock"] > span').map(words)
    for (const step of steps().keys()) {
      act(() => goToStep(step))
      expect(clock().filter((part) => part.includes('$')), `step ${step + 1}`).toEqual([])
    }
    act(() => goToStep(steps().findIndex((step) => step.title === 'CI goes red')))
    expect(clock().slice(2)).toEqual(['lap 2'])
  })

  it('says the lead\'s name on the first line when it has one, and what it is now and where on the second', () => {
    openTold()
    act(() => {
      const told = openScenario()
      // Wherever the name is kept (on the start, or on the first hop of a story written before).
      const named = withWorkName(told, 'Dark mode for the dashboard', factoryGraph())
      useDoc.getState().updateScenario(told.id, { starts: named.starts, steps: named.steps })
      goToStep(-1)
    })
    mount(<WorkCard />)
    expect(words(q('.story-work__name'))).toBe('Dark mode for the dashboard')
    expect(lines()).toEqual(['task, not started', 'Step forward for the first step'])
    act(() => goToStep(0))
    expect([words(q('.story-work__name')), words(q('[data-testid="work-count"]'))]).toEqual(['Dark mode for the dashboard', '1 of 14'])
    expect(lines()).toEqual(['task, at agent'])
    // Folded to one line, it is the name and the step.
    act(() => story().set({ cardFolded: true }))
    expect([words(q('.story-work__name')), words(q('[data-testid="work-count"]'))]).toEqual(['Dark mode for the dashboard', '1 of 14'])
    expect(lines()).toEqual([])
  })

  it('a click on the name goes to naming the lead', () => {
    openTold()
    mount(<WorkCard />)
    act(() => goToStep(2))
    const name = q<HTMLButtonElement>('button.story-work__name')!
    expect(name.title).toBe(NAME_WORK_TITLE)
    act(() => name.click())
    expect(story().focus).toBe('work')
    expect(useUI.getState().sidePanel).toBe('view')
  })

  describe('at the story\'s last step: the button that adds a step', () => {
    const add = () => q<HTMLButtonElement>('[data-testid="work-card"] .k-btn[data-command="story.addStep"]')

    it('stands on the card with its words, where a press goes on with the story; at an earlier step and before the first there is none', () => {
      openTold()
      mount(<WorkCard />)
      expect(add()).toBeNull()
      act(() => goToStep(12))
      expect(words(q('[data-testid="work-count"]'))).toBe('13 of 14')
      expect(add()).toBeNull()
      act(() => goToStep(13))
      expect(words(q('[data-testid="work-count"]'))).toBe('14 of 14')
      expect(words(add()?.querySelector('.k-btn__label') ?? null)).toBe('Add a step')
      // It is the card's last line: what the work is and the clock stand where they stood.
      expect(work()?.lastElementChild).toBe(add())
      const before = openScenario().steps.length
      vi.useFakeTimers()
      try {
        act(() => add()!.click())
        act(() => void vi.runAllTimers())
      } finally {
        vi.useRealTimers()
      }
      expect(openScenario().steps).toHaveLength(before + 1)
    })

    it('folds with the card, and is not drawn while Record is on (the recording part under the card is then the way) or while presenting', () => {
      openTold()
      mount(<WorkCard />)
      act(() => goToStep(13))
      expect(add()).not.toBeNull()
      act(() => story().set({ cardFolded: true }))
      expect(add()).toBeNull()
      act(() => story().set({ cardFolded: false }))
      act(() => useStory.setState({ recording: true }))
      expect(add()).toBeNull()
      act(() => useStory.setState({ recording: false }))
      act(() => useUI.getState().setPresenting(true))
      expect(add()).toBeNull()
      act(() => useUI.getState().setPresenting(false))
      expect(add()).not.toBeNull()
    })
  })

  it('with no steps, at the start: "No steps yet.", the button that adds the first step, then the path the work takes by itself and the way to keep it', () => {
    open(ticketLine())
    mount(<WorkCard />)
    act(() => goToStep(-1))
    expect(openScenario().steps).toHaveLength(0)
    expect(words(q('[data-testid="work-count"]'))).toBe(NO_STEPS_YET)
    const buttons = all('[data-testid="work-card"] .k-btn')
    expect(buttons.map((button) => [button.dataset.command, words(button.querySelector('.k-btn__label') ?? button)])).toEqual([
      ['story.addStep', 'Add the first step'],
      ['scenario.fromHere', KEEP_PATH_TITLE],
    ])
    expect(lines()).toEqual([OWN_PATH, 'Step forward to step through it'])
    expect(words(q('[data-testid="work-card"]'))).not.toContain('the lead')
    // The press adds the first step once the click is over, and brings the Story tab to the front.
    act(() => useUI.getState().setSidePanel('agent'))
    vi.useFakeTimers()
    try {
      act(() => buttons[0].click())
      act(() => void vi.runAllTimers())
    } finally {
      vi.useRealTimers()
    }
    expect(vi.mocked(addStep).mock.calls).toEqual([[]])
    expect(openScenario().steps).toHaveLength(1)
    expect(useUI.getState().sidePanel).toBe('view')
  })

  it('with no steps, at a step of the path: "The path the work takes by itself" and the way to keep it, the shared command with its chord and its reason', () => {
    const unregister = registerFromHere()
    try {
      open(ticketLine())
      mount(<WorkCard />)
      act(() => goToStep(0))
      expect(openScenario().steps).toHaveLength(0)
      expect(words(q('[data-testid="work-count"]'))).toBe(`1 of ${run().beats}`)
      expect(words(q('.story-work__name'))).toBe('task, at agent')
      expect(lines()).toEqual([OWN_PATH])
      expect(q('[data-testid="work-clock"]')).toBeNull()
      expect(q('.story-work__lineage')).toBeNull()
      const keep = () => q<HTMLButtonElement>('[data-testid="work-card"] button.story-work__keep')!
      expect(keep().dataset.command).toBe('scenario.fromHere')
      expect(words(keep().querySelector('.k-btn__label') ?? keep())).toContain(KEEP_PATH_TITLE)
      expect([...keep().querySelectorAll('.k-kbd__key')].map(words)).toEqual(chordTokens('Shift+7'))
      expect(keep().disabled).toBe(false)
      // A click is the actions' `keepPath()`, once and with nothing.
      act(() => keep().click())
      expect(vi.mocked(keepPath).mock.calls).toEqual([[]])

      // While the shared command cannot run the button is off and says the command's own reason.
      vi.mocked(keepPath).mockClear()
      fromHere.enabled = false
      act(() => useUI.getState().toast('A change the card hears of'))
      expect(keep().disabled).toBe(true)
      expect(keep().title).toBe(fromHere.why)
      act(() => keep().click())
      expect(vi.mocked(keepPath)).not.toHaveBeenCalled()
    } finally {
      unregister()
    }
  })

  it('with a shape selected the row that keeps the path shows no key: pressed then, that key makes a scenario from the selection', () => {
    const unregister = registerFromHere()
    try {
      open(ticketLine())
      mount(<WorkCard />)
      const caps = () => [...q('[data-testid="work-card"] button.story-work__keep')!.querySelectorAll('.k-kbd__key')].map(words)
      expect(caps()).toEqual(chordTokens('Shift+7'))
      act(() => useUI.getState().select({ nodeIds: [Object.keys(useDoc.getState().doc.nodes)[0]], edgeIds: [] }))
      expect(caps()).toEqual([])
    } finally {
      unregister()
    }
  })

  it('for a tour reads "A tour", the scenario’s name with the stop and "Nothing travels in this scenario.": nothing names a lead', () => {
    openTold()
    const shapes = Object.keys(useDoc.getState().doc.nodes).slice(0, 3)
    act(() => {
      // Captions only, and nothing listed: it tells the drawing and has no lead (2.3).
      const id = useDoc.getState().addScenario({
        name: 'The line, part by part',
        starts: [],
        steps: shapes.map((node, i) => ({ id: `tour_${i}`, hops: [], at: { node }, say: `Part ${i + 1}.` })),
      })
      pickScenario(id)
      goToStep(-1)
    })
    expect(isTour(openScenario())).toBe(true)
    mount(<WorkCard />)
    const text = () => [words(q('.story-work__head')), words(q('.story-work__name')), words(q('[data-testid="work-count"]')), ...lines()]
    expect(work()?.getAttribute('aria-label')).toBe('A tour')
    expect(work()?.dataset.tour).toBe('')
    expect(text()).toEqual(['A tour', 'The line, part by part', '3 steps', 'Nothing travels in this scenario.', 'Step forward for the first step'])

    act(() => goToStep(1))
    expect(run().beat).toBe(1)
    expect(text()).toEqual(['A tour', 'The line, part by part', '2 of 3', 'Nothing travels in this scenario.'])
    // No work: no tile, no name to give, nothing it is or was, no clock, and no way to keep a path.
    expect(q('.story-work__tile')).toBeNull()
    expect(q('button.story-work__name')).toBeNull()
    expect(q('.story-work__lineage')).toBeNull()
    expect(q('[data-testid="work-clock"]')).toBeNull()
    expect(q('.story-work__keep')).toBeNull()
    // Nothing in it says "lead" or "the work": not its words, not a label, not a tooltip.
    const said = [words(work()), ...all('[data-testid="work-card"], [data-testid="work-card"] *').flatMap((el) => [el.getAttribute('aria-label') ?? '', el.getAttribute('title') ?? ''])]
    for (const one of said) expect(one).not.toMatch(/\blead\b|the work\b/i)

    // Folded, it is the name and the stop.
    act(() => q<HTMLButtonElement>('.story-work__fold')!.click())
    expect(story().settings.cardFolded).toBe(true)
    expect(text()).toEqual(['', 'The line, part by part', '2 of 3'])
    expect(q<HTMLButtonElement>('.story-work__fold')?.getAttribute('aria-label')).toBe('Show more about the tour')
  })

  it('says where the piece of work that is followed is, when another than the first is followed', () => {
    // Two requests, each from its own door to its own desk: the second is not the one a story would follow.
    const doc = factoryDoc(
      [
        { id: 'door1', label: 'Front door', role: 'source', by: 'system', makes: 'request', every: 600, varies: 0 },
        { id: 'desk1', label: 'Front desk', by: 'person', takes: 60, varies: 0 },
        { id: 'door2', label: 'Back door', role: 'source', by: 'system', makes: 'request', every: 600, varies: 0 },
        { id: 'desk2', label: 'Back desk', by: 'person', takes: 60, varies: 0 },
      ],
      [
        { id: 'e1', from: 'door1', to: 'desk1' },
        { id: 'e2', from: 'door2', to: 'desk2' },
      ],
    )
    open(doc)
    act(() => {
      const id = useDoc.getState().addScenario({
        name: 'Two doors',
        starts: [
          { at: { node: 'door1' }, when: 0 },
          { at: { node: 'door2' }, when: 0 },
        ],
      })
      pickScenario(id)
      // Story plays the lead alone (2.3); the load is on the stage when a person brings it there from another view.
      run().setPart('load')
      goToStep(0)
    })
    mount(<WorkCard />)
    const pieces = run().run!.items.filter((item) => item.parent === null && !item.call).map((item) => item.case)
    expect(pieces).toHaveLength(2)
    expect(words(q('.story-work__name'))).toBe('request, at Front desk')
    act(() => {
      run().follow(pieces[1])
      run().seekBeat(0)
    })
    expect(words(q('.story-work__name'))).toBe('request, at Back desk')
    expect(words(q('[data-testid="work-count"]'))).toBe(`1 of ${run().beats}`)
  })

  it('folds to its first line by the fold mark, and remembers it', () => {
    openTold()
    mount(<WorkCard />)
    act(() => goToStep(6))
    const fold = () => q<HTMLButtonElement>('.story-work__fold')!
    expect(fold().getAttribute('aria-label')).toBe('Show the first line only')
    act(() => fold().click())
    expect(story().settings.cardFolded).toBe(true)
    expect(q('.story-work__head')).toBeNull()
    expect(q('.story-work__lineage')).toBeNull()
    expect(q('[data-testid="work-clock"]')).toBeNull()
    // One line is all there is: work with no name says on it what it is and where.
    expect([words(q('.story-work__name')), words(q('[data-testid="work-count"]'))]).toEqual(['pull request, at ci', '7 of 14'])
    expect(all('[data-testid="work-card"] > *')).toHaveLength(2)
    expect(fold().getAttribute('aria-label')).toBe('Show more about the work')
    act(() => fold().click())
    expect(story().settings.cardFolded).toBe(false)
    expect(q('[data-testid="work-clock"]')).not.toBeNull()
  })

  it('in a low window is as the specification draws it at 1280 × 720: what the lead has been is behind the fold mark, the clock stays', () => {
    const matchMedia = vi.fn(() => ({ matches: true, addEventListener: () => {}, removeEventListener: () => {} }))
    vi.stubGlobal('matchMedia', matchMedia)
    try {
      openTold()
      mount(<WorkCard />)
      act(() => goToStep(6))
      const fold = () => q<HTMLButtonElement>('.story-work__fold')!
      expect(q('.story-work__lineage')).toBeNull()
      expect(words(q('.story-work__head'))).toBe(ONE_PIECE)
      // The name and the stop, what it is and where, and the clock (9.2).
      expect([words(q('.story-work__name')), ...lines()]).toEqual(['Pull request', 'pull request, at ci'])
      expect(all('[data-testid="work-clock"] > span').map(words)[0]).toBe(formatClock(run().run!, runBeats()[6].start))
      expect(fold().getAttribute('aria-label')).toBe('Show more about the work')
      act(() => fold().click())
      expect(q('.story-work__lineage')).not.toBeNull()
      expect(q('[data-testid="work-clock"]')).not.toBeNull()
      expect(story().settings.cardFolded).toBe(false)
      act(() => fold().click())
      expect(story().settings.cardFolded).toBe(true)
      expect(q('[data-testid="work-clock"]')).toBeNull()
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('is not there when there is nothing to run, nor while a picture or a video is made', () => {
    open(createDocument('Empty'))
    mount(<WorkCard />)
    expect(host.innerHTML).toBe('')
    openTold()
    expect(work()).not.toBeNull()
    act(() => useUI.setState({ exporting: true }))
    expect(host.innerHTML).toBe('')
    act(() => useUI.setState({ exporting: false }))
    expect(work()).not.toBeNull()
  })
})

describe('the buttons of the playback bar', () => {
  it('are Record and Export the story, each running its action; Record is lit while recording', () => {
    openTold()
    mount(<Extras />)
    const buttons = () => all('button')
    expect(buttons().map((button) => [button.dataset.command, button.getAttribute('aria-label')])).toEqual([
      ['story.record', 'Record steps'],
      ['story.export', 'Export the story'],
    ])
    act(() => buttons()[0].click())
    expect(story().recording).toBe(true)
    expect(buttons()[0].getAttribute('aria-pressed')).toBe('true')
    expect(buttons()[0].getAttribute('aria-label')).toBe('Stop recording')
    act(() => buttons()[0].click())
    expect(story().recording).toBe(false)
  })

  it('have no Present of their own: that button is the shell’s, in every view, and presenting is the shared command', () => {
    openTold()
    mount(<Extras />)
    expect(all('button').map((button) => button.dataset.command)).not.toContain('story.present')
    expect(all('button').some((button) => /present/i.test(button.getAttribute('aria-label') ?? ''))).toBe(false)
  })
})
