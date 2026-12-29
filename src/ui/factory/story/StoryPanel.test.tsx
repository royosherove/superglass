// @vitest-environment jsdom
import { act, StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { applyOps } from '../../../api/ops'
import { commandDefs } from '../../../commands/defs/index'
import { isWidget, registerCommands, runCommand, unregisterCommands } from '../../../commands/registry'
import { selectedByGoing } from '../../../commands/selectedByGoing'
import { editableScenario, factoryGraph, openScenario, pickScenario, runReader, useRun } from '../../../factory'
import { ticketToPr, toldTicketSteps } from '../../../factory/engine/testcases'
import { factoryDoc, scenario as scenarioOf } from '../../../factory/engine/testkit'
import { stepsFromRun } from '../../../factory/story'
import { readStep } from '../../../factory/story/captions'
import { factsOf, waitInWords } from '../../../factory/story/facts'
import { formatMoney, formatSpan, readingSeconds } from '../../../factory/words'
import { factoryOf } from '../../../model/factory'
import { READY_STATES, STATE_MAX_LENGTH } from '../../../model/shapeState'
import type { ArchDocument, ID, ScenarioStep } from '../../../model/types'
import { bridge } from '../../../scene/bridge'
import { useDoc } from '../../../store/docStore'
import { startShell } from '../../../store/shellChoice'
import { useUI } from '../../../store/uiStore'
import { fillRunning } from '../../../tutorials/running'
import { NO_STATE, READY_STATES_BUTTON, stateFull } from '../../inspector/stateWords'
import { FROM_PATH_TITLE, KEEP_PATH_TITLE, ONE_PIECE } from '../shellWords'
import { addStep, editLook, moveStep, nextProblem, setLook, setRecorder } from './actions'
import { BRANCH_TITLE, CAMERA_TITLE, FOLD_TITLE, LIGHTS_TITLE, LOOK_TITLE, NAME_TAG_TITLE, NOTE_TITLE } from './commands'
import { storyHint } from './hint'
import { NEW_WORK, NO_STEPS_YET } from './nextStep'
import { nextStepNow } from './nextStepNow'
import { runBeats, STORY_DEFAULTS, useStory, waysOnNow } from './store'
import { StoryPanel } from './StoryPanel'
import { ALSO_CHOOSE, LIGHTS_OFF, LIT_AT_STEP, LOOK_FILL, LOOK_NAME, LOOK_NOT_KEPT, LOOK_STATE, LOOK_STAYS, LOOKS_AT_STEP, OWN_PATH, STORY_IS } from './storyWords'
import { WorkCard } from './WorkCard'

/**
 * The Story tab with the real stores, the real engine and the view's real actions, in a DOM without layout
 * (docs/design/ai-factory-spec.md, 9.4): the five parts in their order and the two kept after them, which
 * state the tab shows for which case, words typed as a draft and written once, the keys of the list of steps,
 * the ways on, what a step brings onto the stage, a step told together with the one before it. The view's
 * commands are not registered here, so every control does what its command would through the same action. How
 * the tab looks, and real keys in the real app, are checked against the running app.
 *
 * On the engine's fixture "ticket to pull request" (15.3) with its told path as a story of 14 steps, and on a
 * small factory drawn here. No time and no sum is pinned: what the tab prints is compared with what the run
 * says.
 */

vi.setConfig({ testTimeout: 60_000 })

/** The shapes of the engine's fixture, named as a person would name them. */
const NAMES: Record<string, string> = {
  ticket: 'New ticket',
  agent: 'Coding agent',
  computers: 'Cloud computers',
  gateway: 'LLM gateway',
  model: 'Bedrock',
  tools: 'Tools',
  conversation: 'Conversation',
  pr: 'Pull request',
  ci: 'CI pipeline',
  reviewerAgent: 'Reviewer agent',
  reviewer: 'Reviewer',
  merge: 'Merge',
  production: 'Main branch',
}

/** A title for each of the fourteen steps of the fixture's told path. */
const TITLES = [
  'A ticket comes in',
  'A pickup note',
  'Asks a model',
  'Through the gateway',
  'Runs the tests',
  'Open a pull request',
  'CI runs',
  'CI goes red',
  'The agent fixes it',
  'CI runs again',
  'Green',
  'A person reads it',
  'Approved',
  'Ships',
]

/** The fixture's told path (CI goes red once, the agent fixes it, a person approves), each step with its title. */
function toldSteps(): ScenarioStep[] {
  return toldTicketSteps.map((step, at) => ({ ...step, hops: step.hops.map((hop) => ({ ...hop })), title: TITLES[at] }))
}

/** The engine's fixture "ticket to pull request" with one story of its own, "Ticket to merged pull request". */
function told(steps: ScenarioStep[] = toldSteps()): ArchDocument {
  const spec = ticketToPr()
  const drawn = factoryDoc(
    spec.shapes.map((shape) => ({ ...shape, label: NAMES[shape.id] })),
    spec.connectors,
  )
  drawn.factory = { ...factoryOf(drawn), scenarios: [scenarioOf({ id: 's_told', name: 'Ticket to merged pull request', steps })] }
  return drawn
}

/** Chat message → Agent (asks Model) → CI pipeline → Main branch, and a way back from CI on `failed`. */
function small(): ArchDocument {
  return factoryDoc(
    [
      { id: 'chat', label: 'Chat message', role: 'source', by: 'system', makes: 'request', every: 600, varies: 0 },
      { id: 'agent', label: 'Agent', by: 'agent', takes: 100, varies: 0 },
      { id: 'model', label: 'Model', by: 'system', takes: 5, varies: 0 },
      { id: 'ci', label: 'CI pipeline', by: 'code', takes: 200, varies: 0, outcomes: { passed: 1 } },
      { id: 'main', label: 'Main branch', by: 'system', takes: 1, varies: 0 },
    ],
    [
      { id: 'e1', from: 'chat', to: 'agent' },
      { id: 'e2', from: 'agent', to: 'model', role: 'call', times: 1, carries: 'model-call' },
      { id: 'e3', from: 'agent', to: 'ci' },
      { id: 'e4', from: 'ci', to: 'main', on: 'passed' },
    ],
  )
}

/** Chat message → Agent → CI pipeline, with a diagram inside Agent: Guardrail → Agent loop. */
function nested(): ArchDocument {
  return factoryDoc(
    [
      { id: 'chat', label: 'Chat message', role: 'source', by: 'system', makes: 'request', every: 600, varies: 0 },
      { id: 'agent', label: 'Agent', by: 'agent', takes: 100, varies: 0, inside: 'g' },
      { id: 'ci', label: 'CI pipeline', by: 'code', takes: 200, varies: 0 },
    ],
    [
      { id: 'e1', from: 'chat', to: 'agent' },
      { id: 'e3', from: 'agent', to: 'ci' },
    ],
    {
      g: {
        shapes: [
          { id: 'guard', label: 'Guardrail', by: 'code', takes: 5, varies: 0 },
          { id: 'loop', label: 'Agent loop', by: 'agent', takes: 50, varies: 0 },
        ],
        connectors: [{ id: 'i1', from: 'guard', to: 'loop' }],
      },
    },
  )
}

let host: HTMLDivElement
let root: Root
/** What was asked to scroll into view, in order: a DOM without layout has no `scrollIntoView` of its own. */
let scrolled: Element[]

const doc = () => useDoc.getState().doc
const run = () => useRun.getState()
const story = () => useStory.getState()
const own = () => factoryOf(doc()).scenarios
const undoSteps = () => useDoc.getState().past.length
const says = () => openScenario().steps.map((step) => step.say)
const titles = () => openScenario().steps.map((step) => step.title ?? '')

const tab = () => host.querySelector<HTMLElement>('[data-testid="story-tab"]')
const words = () => (tab()?.textContent ?? '').replace(/\s+/g, ' ')
const headings = () => [...host.querySelectorAll('.k-section__title')].map((title) => title.textContent)
const buttons = () => [...host.querySelectorAll<HTMLButtonElement>('button')].filter((button) => !button.closest('[hidden]'))
/** What a button says: its words, without the key caps of the chord it shows. */
const said = (one: HTMLButtonElement) => (one.querySelector('.k-btn__label')?.textContent ?? one.textContent ?? '').trim()
const button = (name: string) => {
  const found = buttons().find((one) => said(one) === name)
  if (!found) throw new Error(`No button "${name}": there are ${buttons().map(said).join(' | ')}`)
  return found
}
const hasButton = (name: string) => buttons().some((one) => said(one) === name)
const rows = () => [...host.querySelectorAll<HTMLElement>('.story-steps__list [role="option"]')]
/** A row as it is read: its number and its title; a step told together with the one before it has no number. */
const rowWords = (row: HTMLElement) => `${row.querySelector('.story-steps__number')?.textContent ?? '·'} ${row.querySelector('.story-steps__title')?.textContent}`
const onStage = () => rows().filter((row) => row.getAttribute('aria-selected') === 'true').map(rowWords)
const tabStops = () => rows().filter((row) => row.tabIndex === 0)
const caption = () => {
  const field = host.querySelector<HTMLTextAreaElement>('.story-step textarea')
  if (!field) throw new Error('No Caption field')
  return field
}
const titleField = () => {
  const field = host.querySelector<HTMLInputElement>('.story-step input[type="text"]')
  if (!field) throw new Error('No Title field')
  return field
}
/** A field of the step in hand, by its label. */
const stepField = (label: string) => [...host.querySelectorAll('.story-step .k-field')].find((one) => one.querySelector('.k-field__label')?.textContent === label)
const notesField = () => {
  const field = stepField('Notes for the presenter')?.querySelector('textarea')
  if (!field) throw new Error('No Notes field')
  return field
}
/** The heading of the step in hand: "The start", "Step 3 of 14". */
const stepHeading = () => host.querySelector('.story-step .k-section__title')?.textContent
/** The block that ends the list of steps: its button, the line under it, what is said above its rows. */
const addButton = () => host.querySelector<HTMLButtonElement>('.story-next [data-story-place="add"]') as HTMLButtonElement
const addLine = () => host.querySelector('[data-testid="add-step-line"]')?.textContent?.trim()
/** The rows under the button that adds a step, and their list: each row as its words, then what it is. */
const waysList = () => host.querySelector<HTMLElement>('.story-next [data-testid="ways-on"]')
const ways = () => [...host.querySelectorAll<HTMLElement>('.story-next [role="option"]')]
/** The lines said over rows of that list, in order. */
const waysSaid = () => [...(waysList()?.querySelectorAll('.story-note') ?? [])].map((one) => one.textContent)
const wayWords = (row: HTMLElement) => [row.querySelector('.story-ways__label')?.textContent, row.querySelector('.story-ways__note')?.textContent ?? '']
/** The section of the tab with that title. */
const sectionCalled = (title: string) => [...host.querySelectorAll<HTMLElement>('.k-section')].find((one) => one.querySelector('.k-section__title')?.textContent === title)
/** The select of a field of the head, by the field's label. */
const selectOf = (label: string) => {
  const field = [...host.querySelectorAll('.story-head__details .k-field')].find((one) => one.querySelector('.k-field__label')?.textContent === label)
  const found = field?.querySelector<HTMLElement>('[role="combobox"]')
  if (!found) throw new Error(`No select "${label}"`)
  return found
}
/** The options of the select that is open: each as its label, then its second line. */
const options = () => [...document.querySelectorAll<HTMLElement>('[role="listbox"] [role="option"]')].filter((one) => !one.closest('.story-steps__list, .story-next'))
const toasts = () => useUI.getState().toasts.map((toast) => toast.message)
/** The step of the document that is in hand: the one the list marks. */
const onStageStep = () => {
  const at = run().beat
  return openScenario().steps[at]?.id
}
const switches = () => [...host.querySelectorAll<HTMLInputElement>('input[role="switch"]')]
const switchCalled = (name: string) => {
  const found = switches().find((one) => one.closest('label')?.textContent?.trim() === name)
  if (!found) throw new Error(`No switch "${name}"`)
  return found
}

function mount(): void {
  act(() => root.render(<StoryPanel />))
}

/** The run of the scenario in hand, as the view makes it when it opens. */
function workOut(): void {
  act(() => useRun.getState().rerun())
}

function open(document: ArchDocument, scenario: ID | null = null): void {
  act(() => {
    useDoc.getState().setDocument(document)
    if (scenario !== null) pickScenario(scenario)
  })
  workOut()
  mount()
}

/** A click, and what a control leaves for the moment the click is over (the button that adds a step runs its command then). */
const click = (el: HTMLElement) =>
  act(() => {
    el.click()
    vi.advanceTimersByTime(0)
  })
/** Unfolds a part of the tab that starts folded: the scenario's fields in the head, or a section by its title. */
const unfoldHead = () => click(host.querySelector<HTMLButtonElement>('.story-head__fold') as HTMLButtonElement)
const unfold = (title: string) => click(sectionCalled(title)?.querySelector<HTMLButtonElement>('.k-section__toggle') as HTMLButtonElement)
const go = (change: () => void) => act(change)
/** The moment after which the run store works an edited factory out again. */
const settle = () => act(() => void vi.advanceTimersByTime(400))

/** Text typed into a field the way a browser reports it: the field's value changes and an input event follows. */
function type(field: HTMLInputElement | HTMLTextAreaElement, text: string): void {
  const proto = field instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
  const set = Object.getOwnPropertyDescriptor(proto, 'value')?.set
  act(() => {
    set?.call(field, text)
    field.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

/** A key pressed where the keyboard is. Returns the event, to see whether it was kept from the diagram's shortcuts. */
function press(key: string, init: KeyboardEventInit = {}): KeyboardEvent {
  const el = document.activeElement
  if (!(el instanceof HTMLElement) || el === document.body) throw new Error('Nothing has the keyboard')
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init })
  act(() => void el.dispatchEvent(event))
  return event
}

const focus = (el: HTMLElement) => act(() => el.focus())

/** The told story without its step "CI runs": the work never reaches CI the first time, so what follows there cannot happen. */
function breakTheStory(): void {
  const told = openScenario()
  go(() => useDoc.getState().updateScenario(told.id, { steps: told.steps.filter((step) => step.title !== 'CI runs') }))
  settle()
}

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  vi.useFakeTimers()
  useUI.setState({
    appMode: 'factory',
    factoryView: 'story',
    scenarioId: null,
    toasts: [],
    selection: { nodeIds: [], edgeIds: [] },
    exporting: false,
    showUI: true,
    sidePanel: 'view',
    panels: { layers: true, inspector: true },
  })
  useRun.setState({ speed: 1, motion: 'beats', lightBeats: true })
  // Story plays the lead alone (2.3): the view says so when it opens.
  useRun.getState().wantPart('lead')
  useStory.setState({ settings: { ...STORY_DEFAULTS }, recording: false, asking: null, route: false, angle: null, picked: null, focus: null, draft: null, opening: null })
  setRecorder(null)
  bridge.camera = null
  scrolled = []
  Element.prototype.scrollIntoView = function (this: Element) {
    scrolled.push(this)
  }
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  Reflect.deleteProperty(Element.prototype, 'scrollIntoView')
  vi.useRealTimers()
})

describe('a told story', () => {
  beforeEach(() => open(told()))

  it('shows the story, the start and the steps, then the two kept parts, top to bottom', () => {
    expect(tab()?.dataset.state).toBe('story')
    expect(host.querySelector('.story-head__name')?.textContent).toBe('Ticket to merged pull request')
    expect(headings()).toEqual(['Steps', 'The start', 'Other ways this goes', 'How it is told'])
    expect(rows()).toHaveLength(14)
    expect(rowWords(rows()[0])).toBe('1 A ticket comes in')
    expect(onStage()).toEqual([])
    // Folded to its name: the fields of the head are there, and not on the screen.
    expect(host.querySelector('.story-head__details')?.hasAttribute('hidden')).toBe(true)
  })

  it('shows the step on the stage: its number, its words, the connector it travels and what the run says of it', () => {
    go(() => run().seekBeat(5))
    expect(stepHeading()).toBe('Step 6 of 14')
    expect(titleField().value).toBe('Open a pull request')
    expect(caption().value).toBe('It opens a pull request.')
    expect(caption().readOnly).toBe(false)
    expect(words()).toContain(`24 characters, about ${formatSpan(Math.round(readingSeconds('It opens a pull request.')))} to read`)
    expect(host.querySelector('.story-moves__ends')?.textContent).toBe('Coding agent to Pull request')
    expect(host.querySelector('.story-moves__role')?.textContent).toBe('a hand-off')
    expect(onStage()).toEqual(['6 Open a pull request'])
    // The line of facts is the run's own, printed by words.ts.
    const cost = runReader()?.totals(run().run?.spans.find((span) => span.step === openScenario().steps[5].id)?.end).cost ?? 0
    expect(host.querySelector('.story-step__facts')?.textContent).toContain('Mon ')
    expect(host.querySelector('.story-step__facts')?.textContent).toContain('so far')
    expect(cost).toBeGreaterThanOrEqual(0)
  })

  it('"Change what it becomes in Design" is a going: the connector of the step is selected by a going until the store selects; a step whose connector is gone selects nothing', () => {
    go(() => run().seekBeat(5))
    const byGoing = (): boolean => selectedByGoing(useUI.getState().selection)
    click(button('Change what it becomes in Design'))
    expect(useUI.getState().selection).toEqual({ nodeIds: [], edgeIds: ['e7'] })
    expect(byGoing()).toBe(true)
    const shape = Object.keys(doc().nodes)[0]
    go(() => useUI.getState().select({ nodeIds: [shape], edgeIds: [] }))
    expect(byGoing()).toBe(false)
    // A step whose connector is inside a closed shape: said, and no going is said of what the store selected.
    open(nested())
    go(() => useUI.getState().select({ nodeIds: ['chat'], edgeIds: [] }))
    const ends = (): string | null | undefined => host.querySelector('.story-moves__ends')?.textContent
    for (let beat = 0; beat < 6 && ends() !== 'Guardrail to Agent loop'; beat++) go(() => run().seekBeat(beat))
    expect(ends()).toBe('Guardrail to Agent loop')
    click(button('Change what it becomes in Design'))
    expect(useUI.getState().toasts.at(-1)?.message).toBe('This connector is inside Agent. Open the diagram inside Agent first.')
    expect(useUI.getState().selection).toEqual({ nodeIds: ['chat'], edgeIds: [] })
    expect(byGoing()).toBe(false)
  })

  it('follows the stage from step to step', () => {
    go(() => run().stepForward())
    go(() => vi.advanceTimersByTime(50))
    expect(run().beat).toBe(0)
    expect(stepHeading()).toBe('Step 1 of 14')
    go(() => run().seekBeat(13))
    expect(stepHeading()).toBe('Step 14 of 14')
    expect(onStage()).toEqual(['14 Ships'])
  })

  it('says what a step that leaves on a bad outcome ended as, with a dot in its tone in the list', () => {
    go(() => run().seekBeat(7))
    expect(titleField().value).toBe('CI goes red')
    expect(host.querySelector('.story-step__outcome')?.textContent).toBe('failed')
    expect(host.querySelector('.story-moves__role')?.textContent).toBe('a hand-off, on failed')
    expect(rows()[7].querySelector('.story-steps__tone')).not.toBeNull()
  })

  it('says of a call that it is one', () => {
    go(() => run().seekBeat(1))
    expect(host.querySelector('.story-moves__ends')?.textContent).toBe('Coding agent to Conversation')
    expect(host.querySelector('.story-moves__role')?.textContent).toBe('a call')
  })

  it('says a wait in the line of facts in the words the stage has for it (the shared `waitInWords`)', () => {
    const found = run().run
    const reader = runReader()
    if (!found || !reader) throw new Error('No run')
    const graph = factoryGraph()
    let waits = 0
    runBeats().forEach((beat, at) => {
      const facts = factsOf(found, reader, graph, beat)
      go(() => run().seekBeat(at))
      const line = host.querySelector('.story-step__facts')?.textContent ?? ''
      if (facts.waited <= 0) {
        expect(line).not.toContain('waits ')
        return
      }
      waits += 1
      expect(line).toContain(`waits ${waitInWords(facts, readStep(found, graph, beat, reader).last?.to ?? null)}`)
    })
    // The fixture's work does wait somewhere: for a computer, for a person.
    expect(waits).toBeGreaterThan(0)
  })

  it('has "Add a step" under the list of a story with the line that says what a press does, and says there that Record is on', () => {
    expect(said(addButton())).toBe('Add a step')
    expect(addButton().dataset.command).toBe('story.addStep')
    expect(addLine()).toBe('No connector leads on from Main branch. This step is words alone.')
    expect(words()).not.toContain('Recording.')
    // At the end of the line a press adds a step of words alone after the last step, whatever step is on the
    // stage, with the cursor in its caption. It never turns Record on.
    go(() => run().seekBeat(3))
    click(addButton())
    expect(story().recording).toBe(false)
    expect(openScenario().steps).toHaveLength(15)
    expect(openScenario().steps[14]).toMatchObject({ hops: [], say: '', at: { node: 'production' } })
    expect(run().beat).toBe(14)
    expect(document.activeElement).toBe(caption())
    press('Escape')
    go(() => useStory.setState({ recording: true }))
    expect(addLine()).toBe('Recording. Click the shape the work goes to next.')
    go(() => useStory.setState({ recording: false }))
    expect(addLine()).toBe('No connector leads on from Main branch. This step is words alone.')
  })

  it('unfolds the head, where the story is named, started and timed', () => {
    click(host.querySelector<HTMLButtonElement>('.story-head__fold') as HTMLButtonElement)
    expect(host.querySelector('.story-head__details')?.hasAttribute('hidden')).toBe(false)
    const labels = [...host.querySelectorAll('.story-head__details .k-field__label')].map((label) => label.textContent)
    expect(labels).toEqual(['What it shows', ONE_PIECE, 'Starts at', 'as', 'When'])
    const selects = [...host.querySelectorAll<HTMLElement>('.story-head__details [role="combobox"], .story-head__details button.k-select')]
    expect(selects.map((one) => one.textContent)).toEqual(['New ticket', 'task', 'Monday', '09:00'])
  })

  it('renames the story where its name stands, as one undo step', () => {
    const before = undoSteps()
    click(host.querySelector<HTMLButtonElement>('.story-head__rename') as HTMLButtonElement)
    const field = host.querySelector<HTMLInputElement>('.story-head__top input') as HTMLInputElement
    expect(document.activeElement).toBe(field)
    type(field, 'A ticket, told slowly')
    expect(openScenario().name).toBe('Ticket to merged pull request')
    press('Enter')
    expect(openScenario().name).toBe('A ticket, told slowly')
    expect(undoSteps()).toBe(before + 1)
    expect(host.querySelector('.story-head__name')?.textContent).toBe('A ticket, told slowly')
  })
})

describe('where a step is explained: "Caption", first under the list, joined to what the room reads', () => {
  beforeEach(() => {
    open(told(toldSteps().map(({ title: _title, ...step }) => step)))
    go(() => run().seekBeat(1))
  })

  it('stands first in the step in hand, says where its words are shown, and wears the place a tutorial points at', () => {
    const field = stepField('Caption') as HTMLElement
    expect(field).toBe(host.querySelector('.story-step .k-field'))
    expect(caption().dataset.storyPlace).toBe('caption')
    expect(field.querySelector('.k-field__hint')?.textContent).toMatch(/^Shown under the drawing at this step\. \d+ characters, about .+ to read$/)
  })

  it('the row in hand says what is typed as it is typed, and Enter keeps it and gives the keyboard back to the stage', () => {
    focus(caption())
    type(caption(), 'The agent says what it will do')
    expect(onStage()).toEqual(['2 The agent says what it will…'])
    expect(says()[1]).not.toBe('The agent says what it will do')
    press('Enter')
    expect(says()[1]).toBe('The agent says what it will do')
    expect(onStage()).toEqual(['2 The agent says what it will…'])
    expect(document.activeElement).toBe(document.body)
  })

  it('the small button beside "Caption" puts the cursor in the box with the whole sentence selected, whoever wrote it', () => {
    const small = stepField('Caption')?.querySelector<HTMLButtonElement>('.k-field__label button') as HTMLButtonElement
    expect(small.dataset.command).toBe('story.caption')
    click(small)
    expect(document.activeElement).toBe(caption())
    expect([caption().selectionStart, caption().selectionEnd]).toEqual([0, caption().value.length])
    expect(caption().value.length).toBeGreaterThan(0)
    press('Escape')
  })

  it('Escape drops what was typed and says so once; with nothing typed it says nothing', () => {
    focus(caption())
    press('Escape')
    expect(toasts()).toEqual([])
    focus(caption())
    type(caption(), 'Half a thought')
    press('Escape')
    expect(toasts()).toEqual(['Not kept: the caption is as it was.'])
    expect(says()[1]).not.toBe('Half a thought')
    expect(story().draft).toBeNull()
  })

  it('at the start the first box is "Opening words": the same field as the fold\'s "What it shows"', () => {
    go(() => run().seekBeat(-1))
    expect(stepHeading()).toBe('The start')
    const opening = stepField('Opening words') as HTMLElement
    expect(opening).toBe(host.querySelector('.story-step .k-field'))
    expect(opening.querySelector('.k-field__hint')?.textContent).toBe('Shown under the drawing before the first step.')
    const box = opening.querySelector('textarea') as HTMLTextAreaElement
    focus(box)
    type(box, 'One ticket, from the moment it is written to the moment it ships.')
    press('Enter')
    expect(openScenario().about).toBe('One ticket, from the moment it is written to the moment it ships.')
    expect(host.querySelector<HTMLTextAreaElement>('.story-head__details textarea')?.value).toBe('One ticket, from the moment it is written to the moment it ships.')
    // The line under it is as it was (no command is registered here, so it names no key).
    expect(words()).toContain('Nothing has moved yet. Go to the next step for the first one.')
  })

  it('the opening words are handed to the stage as they are typed, and no longer once they are kept, dropped or their box is gone', () => {
    go(() => run().seekBeat(-1))
    const box = (stepField('Opening words') as HTMLElement).querySelector('textarea') as HTMLTextAreaElement
    const stored = openScenario().about
    focus(box)
    type(box, 'One ticket')
    expect(story().opening).toBe('One ticket')
    expect(openScenario().about).toBe(stored)
    press('Enter')
    expect(story().opening).toBeNull()
    expect(openScenario().about).toBe('One ticket')

    focus(box)
    type(box, 'Dropped')
    expect(story().opening).toBe('Dropped')
    press('Escape')
    expect(story().opening).toBeNull()
    expect(openScenario().about).toBe('One ticket')

    // Leaving the box keeps them, as Enter does.
    focus(box)
    type(box, 'Kept on leaving')
    expect(story().opening).toBe('Kept on leaving')
    go(() => box.blur())
    expect(story().opening).toBeNull()
    expect(openScenario().about).toBe('Kept on leaving')

    // The tab goes with words still in the box: nothing is typed any more, and nothing was written.
    focus(box)
    type(box, 'Left behind')
    expect(story().opening).toBe('Left behind')
    go(() => root.render(<p>Another tab</p>))
    expect(story().opening).toBeNull()
    expect(openScenario().about).toBe('Kept on leaving')
  })
})

describe('a row is moved and deleted where it stands', () => {
  beforeEach(() => {
    open(told())
    go(() => run().seekBeat(1))
  })

  const deeds = () => [...host.querySelectorAll<HTMLButtonElement>('.story-steps__deed')]

  it('the row in hand, and no other, wears three small buttons: each says what it does and the list\'s key for it', () => {
    expect(deeds().map((one) => one.closest('[role="option"]'))).toEqual([rows()[1], rows()[1], rows()[1]])
    expect(deeds().map((one) => one.dataset.command)).toEqual(['story.stepEarlier', 'story.stepLater', 'story.deleteStep'])
    expect(deeds().map((one) => one.getAttribute('aria-label')?.replace(/^.*\(/, '('))).toEqual(['(Alt+Up in the list)', '(Alt+Down in the list)', '(Delete in the list)'])
    // At the first step nothing is earlier: the button is greyed and says why.
    go(() => run().seekBeat(0))
    expect(deeds()[0].disabled).toBe(true)
    expect(deeds()[0].getAttribute('aria-label')).toBe('This is the first step')
    // A scenario with no steps has no step to move: its rows wear none.
    go(() => pickScenario('builtin:day'))
    settle()
    workOut()
    go(() => run().seekBeat(0))
    expect(deeds()).toEqual([])
  })

  it('the arrows change the step\'s place and the cross deletes it, each one undo step; a delete says once how to bring it back', () => {
    const before = titles()
    const history = undoSteps()
    click(deeds()[1])
    settle()
    expect(titles().slice(0, 3)).toEqual([before[0], before[2], before[1]])
    expect(onStage()).toEqual([`3 ${before[1]}`])
    expect(undoSteps()).toBe(history + 1)
    click(deeds()[0])
    settle()
    expect(titles()).toEqual(before)
    click(deeds()[2])
    settle()
    expect(titles()).toEqual(before.filter((_title, at) => at !== 1))
    expect(undoSteps()).toBe(history + 3)
    expect(toasts()).toEqual(['Deleted step 2. Undo brings it back.'])
    go(() => useDoc.getState().undo())
    expect(titles()).toEqual(before)
  })
})

describe('an agent writes a whole story', () => {
  it('the operation setScenario with three steps gives three rows with their captions', () => {
    open(small())
    const written = applyOps(doc(), [
      {
        op: 'setScenario',
        scenario: 'A request, start to finish',
        steps: [
          { hop: 'Chat message -> Agent', say: 'A request comes in.' },
          { hop: 'Agent -> CI pipeline', say: 'The agent hands its change to CI.' },
          { hop: 'CI pipeline -> Main branch', say: 'It ships.' },
        ],
      },
    ]).doc
    go(() => {
      useDoc.getState().setDocument(written)
      pickScenario(factoryOf(written).scenarios[0].id)
    })
    settle()
    workOut()
    expect(tab()?.dataset.state).toBe('story')
    expect(rows().map(rowWords)).toEqual(['1 A request comes in.', '2 The agent hands its change to…', '3 It ships.'])
    expect(says()).toEqual(['A request comes in.', 'The agent hands its change to CI.', 'It ships.'])
    expect(sectionCalled('Steps')?.querySelector('.story-count')?.textContent).toBe('3')
  })
})

describe('a caption is typed as a draft and written once', () => {
  beforeEach(() => {
    open(told())
    go(() => run().seekBeat(1))
  })

  it('sets the draft at every key and writes the document once on Enter', () => {
    const before = says()
    const history = undoSteps()
    const step = openScenario().steps[1].id
    focus(caption())
    type(caption(), 'It reports')
    expect(story().draft).toEqual({ step, say: 'It reports' })
    type(caption(), 'It reports to the chief of staff.')
    expect(story().draft).toEqual({ step, say: 'It reports to the chief of staff.' })
    expect(says()).toEqual(before)
    expect(undoSteps()).toBe(history)

    const enter = press('Enter')
    expect(enter.defaultPrevented).toBe(true)
    expect(says()[1]).toBe('It reports to the chief of staff.')
    expect(story().draft).toBeNull()
    expect(undoSteps()).toBe(history + 1)
    // The keyboard is back with the stage, where the next key steps on.
    expect(document.activeElement).toBe(document.body)

    go(() => useDoc.getState().undo())
    expect(says()).toEqual(before)
  })

  it('writes it on leaving the field, too', () => {
    const history = undoSteps()
    focus(caption())
    type(caption(), 'Typed, then left.')
    act(() => caption().blur())
    expect(says()[1]).toBe('Typed, then left.')
    expect(undoSteps()).toBe(history + 1)
    expect(story().draft).toBeNull()
  })

  it('writes nothing on Escape', () => {
    const before = says()
    const history = undoSteps()
    focus(caption())
    type(caption(), 'Never kept')
    expect(story().draft?.say).toBe('Never kept')
    const escape = press('Escape')
    expect(escape.defaultPrevented).toBe(true)
    expect(story().draft).toBeNull()
    expect(says()).toEqual(before)
    expect(undoSteps()).toBe(history)
    expect(caption().value).toBe(before[1])
    expect(document.activeElement).toBe(document.body)
  })

  it('keeps Shift+Enter for a new line and writes nothing for words typed back to what they were', () => {
    const before = says()
    const history = undoSteps()
    focus(caption())
    expect(press('Enter', { shiftKey: true }).defaultPrevented).toBe(false)
    type(caption(), 'Other words')
    type(caption(), before[1])
    expect(story().draft).toBeNull()
    press('Enter')
    expect(undoSteps()).toBe(history)
  })

  it('keeps the words in the step they were typed for when another scenario is taken in hand by code', () => {
    go(() => void useDoc.getState().addScenario({ name: 'Another story' }))
    const told = own()[0]
    const other = own()[1]
    expect(openScenario().id).toBe(told.id)
    const at = run().beat
    const before = undoSteps()
    focus(caption())
    type(caption(), 'Typed while an agent took another scenario in hand')
    // As an agent or a script does it: the field still has the cursor, and is never left.
    go(() => pickScenario(other.id))
    expect(openScenario().id).toBe(other.id)
    expect(story().draft).toBeNull()
    expect(own()[0].steps[at].say).toBe('Typed while an agent took another scenario in hand')
    expect(own()[0].steps.map((step) => step.id)).toEqual(told.steps.map((step) => step.id))
    expect(undoSteps()).toBe(before + 1)
    expect(toasts()).toContain(`What you were typing is kept in step ${at + 1} of ${told.name}.`)
    go(() => useDoc.getState().undo())
    expect(own()[0].steps[at].say).toBe(told.steps[at].say)
  })

  it('types a title the same way', () => {
    const history = undoSteps()
    focus(titleField())
    type(titleField(), 'A fresh copy')
    expect(story().draft).toEqual({ step: openScenario().steps[1].id, title: 'A fresh copy' })
    press('Enter')
    expect(titles()[1]).toBe('A fresh copy')
    expect(undoSteps()).toBe(history + 1)
    expect(rowWords(rows()[1])).toBe('2 A fresh copy')
  })

  it('counts the caption, and warns past what the stage shows', () => {
    focus(caption())
    type(caption(), 'x'.repeat(250))
    const count = host.querySelector('.story-step__count')
    expect(count?.textContent).toBe('250 characters, about 9 s to read. The stage shows three lines.')
    expect(count?.hasAttribute('data-long')).toBe(true)
    type(caption(), 'Short.')
    expect(host.querySelector('.story-step__count')?.textContent).toBe('6 characters, about 2 s to read')
    expect(host.querySelector('.story-step__count')?.hasAttribute('data-long')).toBe(false)
    press('Escape')
  })

  it('pauses the story while a field has the cursor', () => {
    go(() => run().play())
    expect(run().playing).toBe(true)
    focus(caption())
    expect(run().playing).toBe(false)
    press('Escape')
  })

  it('gives the cursor to the field a command asks for, with its text selected, and clears the wish', () => {
    go(() => useStory.setState({ focus: 'caption' }))
    expect(document.activeElement).toBe(caption())
    expect([caption().selectionStart, caption().selectionEnd]).toEqual([0, caption().value.length])
    expect(story().focus).toBeNull()
    press('Escape')

    go(() => useStory.setState({ focus: 'title' }))
    expect(document.activeElement).toBe(titleField())
    expect(story().focus).toBeNull()
    press('Escape')

    go(() => useStory.setState({ focus: 'name' }))
    expect(document.activeElement).toBe(host.querySelector('.story-head__top input'))
    expect(story().focus).toBeNull()
    press('Escape')
    expect(host.querySelector('.story-head__top input')).toBeNull()

    go(() => useStory.setState({ focus: 'work' }))
    expect(host.querySelector('.story-head__details')?.hasAttribute('hidden')).toBe(false)
    expect((document.activeElement as HTMLElement | null)?.closest('.k-field')?.querySelector('.k-field__label')?.textContent).toBe(ONE_PIECE)
    expect(story().focus).toBeNull()
    press('Escape')

    go(() => useStory.setState({ focus: 'notes' }))
    expect(document.activeElement).toBe(notesField())
    expect(story().focus).toBeNull()
    press('Escape')
  })

  it('drops a wish for a field that is not there, so that no field takes the cursor later', () => {
    go(() => run().seekBeat(-1))
    go(() => useStory.setState({ focus: 'caption' }))
    expect(story().focus).toBeNull()
    go(() => run().seekBeat(2))
    expect(document.activeElement).toBe(document.body)
  })
})

describe('the keys of the list of steps', () => {
  beforeEach(() => {
    open(told())
    go(() => run().seekBeat(2))
  })

  it('is one Tab stop, on the step on the stage', () => {
    expect(host.querySelector('[role="listbox"]')?.getAttribute('aria-label')).toBe('Steps')
    expect(tabStops().map(rowWords)).toEqual(['3 Asks a model'])
  })

  it('takes the keyboard when the command asks for the list, unfolding it first, and clears the wish', () => {
    const toggle = sectionCalled('Steps')?.querySelector<HTMLButtonElement>('.k-section__toggle') as HTMLButtonElement
    click(toggle)
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
    go(() => useStory.setState({ focus: 'steps' }))
    expect(toggle.getAttribute('aria-expanded')).toBe('true')
    expect(document.activeElement).toBe(rows()[2])
    expect(story().focus).toBeNull()
    // The keyboard is in the list: the next key is the list's.
    press('ArrowDown')
    expect(run().beat).toBe(3)
  })

  it('moves with Up, Down, Home and End and takes the stage along', () => {
    focus(rows()[2])
    expect(press('ArrowDown').defaultPrevented).toBe(true)
    expect(run().beat).toBe(3)
    expect(document.activeElement).toBe(rows()[3])
    expect(press('ArrowUp').defaultPrevented).toBe(true)
    press('ArrowUp')
    expect(run().beat).toBe(1)
    expect(document.activeElement).toBe(rows()[1])
    expect(press('End').defaultPrevented).toBe(true)
    expect(run().beat).toBe(13)
    press('ArrowDown')
    expect(run().beat).toBe(13)
    expect(press('Home').defaultPrevented).toBe(true)
    expect(run().beat).toBe(0)
    expect(document.activeElement).toBe(rows()[0])
  })

  it('goes to the first step with Down before the story has begun', () => {
    go(() => run().seekBeat(-1))
    expect(tabStops().map(rowWords)).toEqual(['1 A ticket comes in'])
    focus(rows()[0])
    press('ArrowUp')
    expect(run().beat).toBe(-1)
    press('ArrowDown')
    expect(run().beat).toBe(0)
  })

  it('jumps to the step whose number is typed, and keeps the digits from the diagram', () => {
    focus(rows()[2])
    expect(press('1').defaultPrevented).toBe(true)
    expect(run().beat).toBe(0)
    expect(press('2').defaultPrevented).toBe(true)
    expect(run().beat).toBe(11)
    expect(document.activeElement).toBe(rows()[11])
    // A pause ends the number: the next digit starts another.
    go(() => vi.advanceTimersByTime(1500))
    press('5', { timeStamp: 1e7 } as KeyboardEventInit)
    expect(run().beat).toBe(4)
  })

  it('puts the cursor in the Caption field with Enter', () => {
    focus(rows()[2])
    expect(press('Enter').defaultPrevented).toBe(true)
    expect(document.activeElement).toBe(caption())
    expect(caption().value).toBe(says()[2])
    press('Escape')
  })

  it('removes the step with Delete, as one undo step, and the diagram never sees the key', () => {
    const history = undoSteps()
    const before = titles()
    focus(rows()[2])
    expect(press('Delete').defaultPrevented).toBe(true)
    expect(titles()).toEqual(before.filter((title) => title !== 'Asks a model'))
    expect(undoSteps()).toBe(history + 1)
    expect(rows()).toHaveLength(13)
    go(() => useDoc.getState().undo())
    expect(titles()).toEqual(before)
  })

  it('moves the step with Alt+Up and Alt+Down', () => {
    const before = titles()
    focus(rows()[2])
    expect(press('ArrowDown', { altKey: true }).defaultPrevented).toBe(true)
    expect(titles().indexOf('Asks a model')).toBe(3)
    expect(onStage()).toEqual(['4 Asks a model'])
    expect(press('ArrowUp', { altKey: true }).defaultPrevented).toBe(true)
    expect(titles()).toEqual(before)
  })

  it('takes the stage to a row that is clicked', () => {
    click(rows()[9])
    expect(run().beat).toBe(9)
    expect(onStage()).toEqual(['10 CI runs again'])
  })
})

describe('the keys of the list of steps after a pointer clicked a row', () => {
  const list = () => host.querySelector<HTMLElement>('[role="listbox"]')

  /** Every key the app binds with nothing held but Shift, as the event a keyboard sends for it. */
  const APP_KEYS = [...new Set(commandDefs().flatMap((def) => def.keys ?? []))]
    .filter((chord) => !/(Mod|Alt|Ctrl)\+/.test(chord))
    .map((chord) => {
      const name = chord.split('+').pop() ?? ''
      const shiftKey = chord.startsWith('Shift+')
      return { chord, key: name === 'Space' ? ' ' : name.length === 1 && !shiftKey ? name.toLowerCase() : name, shiftKey }
    })
  /** The list's own acts among them: it walks the steps and deletes the row in hand. */
  const OWN = ['ArrowUp', 'ArrowDown', 'Delete', 'Backspace']

  beforeEach(() => {
    open(told())
    go(() => run().seekBeat(2))
    click(rows()[5])
  })

  it('gives the keyboard to the list itself, which is no control: the row on the stage is the one in hand', () => {
    expect(document.activeElement).toBe(list())
    expect(isWidget(list())).toBe(false)
    expect(list()?.hasAttribute('data-k-control')).toBe(false)
    expect(list()?.getAttribute('aria-activedescendant')).toBe(rows()[5].id)
    expect(onStage()).toEqual(['6 Open a pull request'])
  })

  it('leaves every key the app binds to the app, but the keys that walk the steps and delete the row', () => {
    expect(APP_KEYS.length).toBeGreaterThan(100)
    expect(APP_KEYS.map((one) => one.chord)).toEqual(expect.arrayContaining(['1', '2', '3', '9', 'ArrowLeft', 'ArrowRight', 'Enter', 'Space', 'Tab', 'Home', 'V', ...OWN]))
    const reached: KeyboardEvent[] = []
    const hear = (event: KeyboardEvent): void => void reached.push(event)
    window.addEventListener('keydown', hear)
    const before = titles()
    for (const { chord, key, shiftKey } of APP_KEYS.filter((one) => !OWN.includes(one.chord))) {
      // Escape hands the keyboard back to the stage: the row is clicked again.
      if (document.activeElement !== list()) click(rows()[5])
      const event = press(key, { shiftKey })
      expect(event.defaultPrevented, chord).toBe(false)
      expect(reached.at(-1), chord).toBe(event)
      expect(run().beat, chord).toBe(5)
      expect(titles(), chord).toEqual(before)
    }
    window.removeEventListener('keydown', hear)
  })

  it('walks the steps with Up and Down and keeps the keyboard', () => {
    expect(press('ArrowDown').defaultPrevented).toBe(true)
    expect(run().beat).toBe(6)
    expect(press('ArrowUp').defaultPrevented).toBe(true)
    press('ArrowUp')
    expect(run().beat).toBe(4)
    expect(document.activeElement).toBe(list())
  })

  it.each(['Delete', 'Backspace'])('deletes the row in hand with %s and keeps the keyboard for the next row', (key) => {
    const before = titles()
    expect(press(key).defaultPrevented).toBe(true)
    expect(titles()).toEqual(before.filter((_title, at) => at !== 5))
    expect(document.activeElement).toBe(list())
    expect(press(key).defaultPrevented).toBe(true)
    expect(titles()).toEqual(before.filter((_title, at) => at !== 5 && at !== 6))
  })

  it('moves the row in hand with Alt+Up and Alt+Down', () => {
    const before = titles()
    expect(press('ArrowDown', { altKey: true }).defaultPrevented).toBe(true)
    expect(titles().indexOf(before[5])).toBe(6)
    expect(press('ArrowUp', { altKey: true }).defaultPrevented).toBe(true)
    expect(titles()).toEqual(before)
    expect(document.activeElement).toBe(list())
  })

  it('hands the keyboard back to the stage with Escape, which is the app\'s too', () => {
    expect(press('Escape').defaultPrevented).toBe(false)
    expect(document.activeElement).toBe(document.body)
  })

  it('leaves the keyboard on the stage after a click on a stop of a path with no story', () => {
    open(small())
    unfold(OWN_PATH)
    click(rows()[0])
    expect(document.activeElement).toBe(document.body)
  })
})

describe('other ways, telling and problems', () => {
  beforeEach(() => open(told()))

  it('lists a scenario that starts with the same steps, with the step where it parts, and goes there', () => {
    const told = own()[0]
    const after = (title: string) => told.steps.filter((step) => step.title === title).map((step) => ({ ...step, id: `green_${step.id}` }))
    const steps = [...told.steps.slice(0, 7).map((step) => ({ ...step, id: `green_${step.id}` })), ...after('Green'), ...after('A person reads it'), ...after('Approved'), ...after('Ships')]
    let green: ID = ''
    go(() => {
      green = useDoc.getState().addScenario({ name: 'Green the first time', about: 'CI passes at once.', steps })
    })
    settle()
    const way = host.querySelector('.story-ways__way')
    expect(way?.querySelector('.story-ways__at')?.textContent).toBe('At step 8')
    expect(way?.querySelector('.story-ways__name')?.textContent).toBe('Green the first time')
    go(() => run().seekBeat(6))
    click(way?.querySelector('button') as HTMLButtonElement)
    expect(openScenario().id).toBe(green)
    expect(run().beat).toBe(6)
    // Each of the two lists the other.
    expect(host.querySelector('.story-ways__name')?.textContent).toBe('Ticket to merged pull request')
  })

  it('tells another way from the step on the stage', () => {
    go(() => run().seekBeat(4))
    const section = [...host.querySelectorAll<HTMLElement>('.k-section')].find((one) => one.querySelector('.k-section__title')?.textContent === 'Other ways this goes')
    click([...(section?.querySelectorAll('button') ?? [])].find((one) => one.textContent === BRANCH_TITLE) as HTMLButtonElement)
    expect(openScenario().name).toBe('Ticket to merged pull request: another way')
    expect(openScenario().steps).toHaveLength(5)
    expect(story().recording).toBe(true)
  })

  it('has three switches, each as the view holds it; the directed camera is off until it is asked for', () => {
    expect(switches().map((one) => one.closest('label')?.textContent?.trim())).toEqual([CAMERA_TITLE, 'Dim what the step does not touch', NAME_TAG_TITLE])
    // On means the directed camera holds the camera now: it does not until a person turns it on.
    expect(switches().map((one) => one.checked)).toEqual([false, true, true])
    click(switchCalled(CAMERA_TITLE))
    expect(story().angle).not.toBeNull()
    expect(switchCalled(CAMERA_TITLE).checked).toBe(true)
    click(switchCalled('Dim what the step does not touch'))
    expect(story().settings.dim).toBe(false)
    click(switchCalled(NAME_TAG_TITLE))
    expect(story().settings.nameTag).toBe(false)
    expect(switches().map((one) => one.checked)).toEqual([true, false, false])
    // Parts that come onto the stage are a step's own now ("Shapes that appear at this step"): no switch brings them in.
    expect(words()).not.toContain('Bring parts in as the story reaches them')
  })

  it('has no "Problems" while every step can happen, and opens it when a change breaks the story', () => {
    expect(headings()).not.toContain('Problems')
    breakTheStory()
    expect(headings()).toContain('Problems')
    const sentences = [...host.querySelectorAll('.story-problems__say')].map((one) => one.textContent ?? '')
    expect(sentences.length).toBeGreaterThan(0)
    expect(sentences.every((sentence) => /^Step \d+ /.test(sentence))).toBe(true)
    // The steps that cannot happen are marked in the list.
    expect(rows().filter((row) => row.hasAttribute('data-problem'))).toHaveLength(sentences.length)
    const remove = buttons().find((one) => /^Remove the (\d+ steps|step) that cannot happen$/.test(one.textContent?.trim() ?? ''))
    expect(remove?.textContent?.trim()).toBe(sentences.length === 1 ? 'Remove the step that cannot happen' : `Remove the ${sentences.length} steps that cannot happen`)
    // The story holds up to the step before the first one that cannot happen: recording goes on from there.
    const first = rows().findIndex((row) => row.hasAttribute('data-problem'))
    expect(hasButton(`Record from step ${first}`)).toBe(true)

    // Folded away, it opens again when more breaks.
    const toggle = [...host.querySelectorAll<HTMLButtonElement>('.k-section__toggle')].find((one) => one.textContent?.includes('Problems')) as HTMLButtonElement
    click(toggle)
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
    // Without its second run of CI either, the work never gets to the reviewers: more steps cannot happen.
    const told = openScenario()
    go(() => useDoc.getState().updateScenario(told.id, { steps: told.steps.filter((step) => step.title !== 'CI runs again') }))
    settle()
    expect(host.querySelectorAll('.story-problems__say').length).toBeGreaterThan(sentences.length)
    const again = [...host.querySelectorAll<HTMLButtonElement>('.k-section__toggle')].find((one) => one.textContent?.includes('Problems'))
    expect(again?.getAttribute('aria-expanded')).toBe('true')
  })

  it('a row moved in the list stays under the hand: "Problems" opens where it stands, and the tab does not roll', () => {
    const rolledTo = () => scrolled.filter((one) => one.classList.contains('story-problems'))
    const order = openScenario().steps.map((step) => step.id)
    // The list's own key, the keyboard in the list: CI cannot run before the pull request is opened.
    const at = rows().findIndex((row) => row.textContent?.includes('Open a pull request'))
    focus(rows()[at])
    scrolled = []
    press('ArrowDown', { altKey: true })
    settle()
    expect(openScenario().steps.map((step) => step.id)).not.toEqual(order)
    expect(sectionCalled('Problems')?.querySelector('.k-section__toggle')?.getAttribute('aria-expanded')).toBe('true')
    expect(rolledTo()).toEqual([])
    // The same move asked for with the hand elsewhere (the menu, the list of commands) brings the section into view.
    go(() => useDoc.getState().undo())
    settle()
    go(() => (document.activeElement as HTMLElement).blur())
    go(() => run().seekBeat(at))
    scrolled = []
    go(() => moveStep(1))
    settle()
    expect(openScenario().steps.map((step) => step.id)).not.toEqual(order)
    expect(rolledTo()).toHaveLength(1)
  })

  it('opens "Problems" and brings it into view when the command goes to the next step that cannot happen', () => {
    breakTheStory()
    const toggle = () => [...host.querySelectorAll<HTMLButtonElement>('.k-section__toggle')].find((one) => one.textContent?.includes('Problems')) as HTMLButtonElement
    click(toggle())
    expect(toggle().getAttribute('aria-expanded')).toBe('false')
    go(() => useUI.getState().setSidePanel('design'))
    scrolled = []
    go(() => nextProblem())
    const first = rows().findIndex((row) => row.hasAttribute('data-problem'))
    expect(run().beat).toBe(first)
    expect(useUI.getState().sidePanel).toBe('view')
    expect(toggle().getAttribute('aria-expanded')).toBe('true')
    expect(scrolled.map((one) => one.className)).toEqual([expect.stringContaining('story-problems')])
    // The wish is cleared, as a field clears it: nothing takes it some time later.
    expect(story().focus).toBeNull()
    expect(host.querySelector('.story-problems__row[aria-current="step"]')).not.toBeNull()
    // An ordinary step onto a step that cannot happen leaves the tab where it is.
    click(toggle())
    go(() => run().seekBeat(first + 1))
    expect(toggle().getAttribute('aria-expanded')).toBe('false')
    expect(scrolled).toHaveLength(1)
  })

  it('removes the steps that cannot happen, and "Problems" goes', () => {
    breakTheStory()
    const before = openScenario().steps.length
    const broken = rows().filter((row) => row.hasAttribute('data-problem')).length
    click(buttons().find((one) => /that cannot happen$/.test(one.textContent?.trim() ?? '')) as HTMLButtonElement)
    settle()
    expect(openScenario().steps).toHaveLength(before - broken)
    expect(headings()).not.toContain('Problems')
  })

  it('records from the last step that can happen', () => {
    breakTheStory()
    const first = rows().findIndex((row) => row.hasAttribute('data-problem'))
    click(button(`Record from step ${first}`))
    expect(openScenario().steps).toHaveLength(first)
    expect(story().recording).toBe(true)
    expect(run().beat).toBe(first - 1)
  })

  it('says of the step on the stage why it cannot happen', () => {
    breakTheStory()
    const first = rows().findIndex((row) => row.hasAttribute('data-problem'))
    go(() => run().seekBeat(first))
    expect(host.querySelector('.story-step__problem')?.textContent).toBe(host.querySelector('.story-problems__say')?.textContent)
  })
})

describe('the states of the tab', () => {
  it('nothing drawn: "Nothing to tell yet", and the three ways on', () => {
    act(() => useDoc.getState().newDocument())
    mount()
    expect(tab()?.dataset.state).toBe('empty')
    expect(host.querySelector('.k-empty__title')?.textContent).toBe('Nothing to tell yet')
    expect(host.querySelector('.k-empty__hint')?.textContent).toBe(`${STORY_IS} Draw a factory first, or open one.`)
    expect(buttons().map((one) => one.textContent?.trim())).toEqual(['Go to Build', 'Open an example', 'Ask the agent to draw one'])
    click(button('Open an example'))
    expect(useUI.getState().dialog).toBe('examples')
    click(button('Ask the agent to draw one'))
    expect(useUI.getState().sidePanel).toBe('agent')
    click(button('Go to Build'))
    expect(useUI.getState().factoryView).toBe('build')
  })

  it('a scenario with no steps, at a stop of the work\'s own path: the part of the tab about it is headed "Stop 2 of …", never "Step": the list over it says there are no steps yet', () => {
    open(small())
    expect(openScenario().steps).toHaveLength(0)
    const stops = run().beats
    expect(stops).toBeGreaterThan(1)
    go(() => run().seekBeat(1))
    expect(stepHeading()).toBe(`Stop 2 of ${stops}`)
    expect(sectionCalled('Steps')?.querySelector('.k-section__body > .story-note')?.textContent).toBe(NO_STEPS_YET)
    expect(headings().some((title) => title?.startsWith('Step '))).toBe(false)
  })

  it('a row of the work’s own path names its two ends as the phase that is shown draws them, and turns with it', () => {
    const drawn = small()
    drawn.phases = [{ id: 'p_first', name: 'First' }, { id: 'p_later', name: 'Later' }]
    drawn.nodes.agent.later = [{ from: 'p_later', label: 'Night\nagent' }]
    open(drawn)
    const show = (phase: string | null) => go(() => useUI.getState().showPhase(phase))
    const ofTheFile = ['1 Chat message to Agent', '2 Agent to CI pipeline', '3 CI pipeline to Main branch']
    expect(rows().map(rowWords)).toEqual(ofTheFile)
    show('p_later')
    expect(rows().map(rowWords)).toEqual(['1 Chat message to Night agent', '2 Night agent to CI pipeline', '3 CI pipeline to Main branch'])
    show('p_first')
    expect(rows().map(rowWords)).toEqual(ofTheFile)
  })

  it('a scenario with no steps: no steps yet, the button that adds the first, the other ways to a story, and the path folded under them', () => {
    open(small())
    // The one built-in scenario sends a stream for a working day: Story plays its lead alone, and says no word of a stream.
    expect(openScenario().id).toBe('builtin:day')
    expect(openScenario().load).toBe('stream')
    expect(tab()?.dataset.state).toBe('path')
    const found = run().run
    const steps = run().beats
    expect(found?.part).toBe('lead')
    expect(found?.totals.started).toBe(1)
    expect(steps).toBeGreaterThan(1)
    expect(headings()).toEqual(['Steps', OWN_PATH, 'The start', 'How it is told'])
    const list = sectionCalled('Steps') as HTMLElement
    expect(list.querySelector('.story-count')?.textContent).toBe('0')
    expect(list.querySelector('.k-section__body > .story-note')?.textContent).toBe(NO_STEPS_YET)
    // One primary button, with the line that says what a press will do and the way to another start.
    expect(said(addButton())).toBe('Add the first step')
    expect(addButton().classList.contains('k-btn--primary')).toBe(true)
    expect(addLine()).toBe('The work starts at Chat message. This step moves it to Agent. Start elsewhere')
    expect(buttons().filter((one) => one.classList.contains('k-btn--primary'))).toHaveLength(1)
    // Under it the three quieter doors, each with one line.
    expect([...host.querySelectorAll<HTMLButtonElement>('.story-doors button')].map(said)).toEqual([KEEP_PATH_TITLE, 'Record steps', 'Ask the agent to write it'])
    const makes = stepsFromRun(doc(), factoryGraph(), found as NonNullable<typeof found>, runReader() as NonNullable<ReturnType<typeof runReader>>).length
    expect(words()).toContain(`Makes ${makes} steps, one for every move the work makes by itself. Each caption is yours to change.`)
    expect(words()).toContain('Click the shapes in the order the work visits them.')
    expect(words()).not.toContain('the lead')
    expect(words()).not.toContain('stream')
    // The path the work takes by itself is folded, with what it comes to and one row for each hop, named by its two ends.
    const path = sectionCalled(OWN_PATH) as HTMLElement
    expect(path.querySelector('.k-section__body')?.hasAttribute('hidden')).toBe(true)
    expect(path.querySelector('.story-count')).toBeNull()
    expect(path.querySelector('.story-note')?.textContent).toBe(`${formatSpan(found?.totals.leadTime?.typical ?? 0)}, ${formatMoney(found?.totals.cost ?? 0)}`)
    expect(rows()).toHaveLength(steps)
    expect(rows().map(rowWords)).toEqual(['1 Chat message to Agent', '2 Agent to CI pipeline', '3 CI pipeline to Main branch'])
    click(button('Ask the agent to write it'))
    expect(useUI.getState().sidePanel).toBe('agent')
  })

  it('a scenario with no steps: one quiet line under the doors starts the tutorial that builds a story, and is not drawn while a tutorial runs', () => {
    const lesson = 'help.tutorial.storyBuild'
    let ran = 0
    // The stand-in's title is not the tutorial's: the line's words are the table's row, whatever the command is called.
    registerCommands([{ id: lesson, title: 'A stand-in', group: 'Help', run: () => void (ran += 1) }])
    let noTutorial = (): void => {}
    try {
      open(small())
      const line = () => host.querySelector<HTMLButtonElement>(`.story-doors [data-command="${lesson}"]`)
      // The last thing under the doors, named by the title of the tutorial's row.
      expect([...host.querySelectorAll<HTMLButtonElement>('.story-doors button')].map(said).at(-1)).toBe('Show me how: the tutorial “Build a story”')
      click(line() as HTMLButtonElement)
      expect(ran).toBe(1)
      // A tutorial's card is on the stage: it says what to do, and the line would start another.
      go(() => void (noTutorial = fillRunning({ running: () => true })))
      expect(line()).toBeNull()
      go(noTutorial)
      expect(line()).not.toBeNull()
    } finally {
      noTutorial()
      unregisterCommands([lesson])
    }
  })

  it('a scenario with no story, while Record is on: the tab says so, and its button is the way out', () => {
    open(small())
    const way = button('Record steps')
    focus(way)
    click(way)
    expect(story().recording).toBe(true)
    expect(hasButton('Record steps')).toBe(false)
    expect(hasButton('Stop recording')).toBe(true)
    expect(words()).toContain('Recording. Click the shape the work starts at.')
    // The line under "Add the first step" says the same while Record is on, never where the work "goes next".
    expect(addLine()).toBe('Recording. Click the shape the work starts at.')
    expect(words()).not.toContain('Click the shapes in the order the work visits them.')
    // The same button, so the keyboard that pressed it is still on it.
    expect(document.activeElement).toBe(button('Stop recording'))
    // Turned on from anywhere else (Shift+6, the playback bar), the tab says the same.
    click(button('Stop recording'))
    expect(story().recording).toBe(false)
    expect(hasButton('Record steps')).toBe(true)
    expect(words()).toContain('Click the shapes in the order the work visits them.')
    go(() => useStory.setState({ recording: true }))
    expect(hasButton('Stop recording')).toBe(true)
    // Once the work has a place to start, the next click says where it goes.
    go(() => useDoc.getState().addScenario({ name: 'Begun', starts: [{ at: { node: 'chat' }, when: 0 }] }))
    go(() => pickScenario(own()[0].id))
    go(() => useStory.setState({ recording: true }))
    expect(words()).toContain('Recording. Click the shape the work goes to next.')
  })

  describe('keeping the path (9.4), with the shared command that makes a scenario from what is here', () => {
    /** How often the command ran. */
    let ran: number

    /*
     * `scenario.fromHere` is every view's (2.4), not this folder's, and is not registered in this test. Here it
     * is stood in for by what it does to a scenario with no steps: the lead's path as steps (9.6, the one
     * function `stepsFromRun`), written into the document's own copy of the scenario in hand.
     */
    beforeEach(() => {
      ran = 0
      registerCommands([
        {
          id: 'scenario.fromHere',
          title: FROM_PATH_TITLE,
          group: 'Factory',
          keys: ['Shift+7'],
          run: () => {
            ran += 1
            const found = useRun.getState().run
            const reader = runReader()
            if (!found || !reader) return
            const steps = stepsFromRun(useDoc.getState().doc, factoryGraph(), found, reader)
            useDoc.getState().updateScenario(editableScenario(openScenario().id), { steps })
          },
        },
      ])
    })

    afterEach(() => unregisterCommands(['scenario.fromHere']))

    it('shows the sentences Story wrote, and the button keeps the path with the shared command, showing its chord', () => {
      open(small())
      go(() => run().seekBeat(0))
      expect(caption().value).toBe('A request comes in at Chat message and goes to Agent.')
      expect(host.querySelector('.story-moves__ends')?.textContent).toBe('Chat message to Agent')
      expect(words()).not.toContain('Story wrote these words')
      // No notes and nothing to bring onto the stage for a step the document does not have.
      expect(stepField('Notes for the presenter')).toBeUndefined()
      expect(words()).not.toContain('Shapes that appear at this step')
      // The keys that change a story do nothing here, and are still kept from the diagram.
      unfold(OWN_PATH)
      focus(rows()[0])
      expect(press('Delete').defaultPrevented).toBe(true)
      expect(own()).toHaveLength(0)

      const keep = button(KEEP_PATH_TITLE)
      expect(keep.dataset.command).toBe('scenario.fromHere')
      expect(keep.getAttribute('aria-keyshortcuts')).toBe('Shift+7')
      // Whatever is selected, it is the path that is kept: the selection is cleared first. The key is not shown
      // meanwhile: with a selection it makes a new scenario from what is selected.
      go(() => useUI.getState().select({ nodeIds: ['agent', 'ci'], edgeIds: [] }))
      expect(keep.getAttribute('aria-keyshortcuts')).toBeNull()
      click(keep)
      settle()
      expect(ran).toBe(1)
      expect(useUI.getState().selection.nodeIds).toEqual([])
      expect(own()).toHaveLength(1)
      expect(openScenario().steps.length).toBeGreaterThan(1)
      expect(tab()?.dataset.state).toBe('story')
      expect(headings()).toContain('Steps')
      expect(caption().value).toBe('A request comes in at Chat message and goes to Agent.')
      // It folds to the name once the story has steps.
      expect(host.querySelector('.story-head__details')?.hasAttribute('hidden')).toBe(true)
    })

    it('the first key typed in a caption keeps the path first, and what was typed is that step’s draft', () => {
      open(small())
      go(() => run().seekBeat(0))
      expect(caption().readOnly).toBe(false)
      expect(titleField().readOnly).toBe(false)
      focus(caption())
      type(caption(), 'A request comes in at Chat message and goes to Agent. It is a question.')
      expect(ran).toBe(1)
      expect(own()).toHaveLength(1)
      const first = openScenario().steps[0]
      // The step holds the sentence Story wrote; the words typed are its draft, in the field and for the stage.
      expect(first.say).toBe('A request comes in at Chat message and goes to Agent.')
      expect(story().draft).toEqual({ step: first.id, say: 'A request comes in at Chat message and goes to Agent. It is a question.' })
      expect(caption().value).toBe('A request comes in at Chat message and goes to Agent. It is a question.')
      // The cursor stays where the person is typing, and nothing is selected behind their back.
      expect(document.activeElement).toBe(caption())
      expect(story().focus).toBeNull()
      // The next key is an ordinary one: the path is not kept twice.
      type(caption(), 'A request comes in at Chat message and goes to Agent. It is a question!')
      expect(ran).toBe(1)
      const history = undoSteps()
      press('Enter')
      expect(openScenario().steps[0].say).toBe('A request comes in at Chat message and goes to Agent. It is a question!')
      expect(undoSteps()).toBe(history + 1)
      // One undo takes the caption back to the written sentence.
      go(() => useDoc.getState().undo())
      expect(openScenario().steps[0].say).toBe('A request comes in at Chat message and goes to Agent.')
    })

    it('Enter on a row of such a path puts the cursor in its caption and keeps nothing yet', () => {
      open(small())
      unfold(OWN_PATH)
      focus(rows()[1])
      expect(press('Enter').defaultPrevented).toBe(true)
      expect(run().beat).toBe(1)
      expect(document.activeElement).toBe(caption())
      expect(ran).toBe(0)
      expect(own()).toHaveLength(0)
      press('Escape')
    })

    it('cannot be typed in while the shared command cannot run, and the button is off with its reason', () => {
      unregisterCommands(['scenario.fromHere'])
      registerCommands([{ id: 'scenario.fromHere', title: FROM_PATH_TITLE, group: 'Factory', keys: ['Shift+7'], run: () => void (ran += 1), enabled: () => false }])
      open(small())
      go(() => run().seekBeat(0))
      expect(caption().readOnly).toBe(true)
      expect(titleField().readOnly).toBe(true)
      expect(button(KEEP_PATH_TITLE).disabled).toBe(true)
      expect(ran).toBe(0)
    })
  })

  it('a built-in scenario: the first edit makes the document’s own copy', () => {
    open(small())
    expect(own()).toHaveLength(0)
    click(host.querySelector<HTMLButtonElement>('.story-head__rename') as HTMLButtonElement)
    type(host.querySelector<HTMLInputElement>('.story-head__top input') as HTMLInputElement, 'A request, start to finish')
    press('Enter')
    expect(own().map((scenario) => scenario.name)).toEqual(['A request, start to finish'])
    expect(openScenario().id).toBe(own()[0].id)
  })

  it('the lead can be named before the first step: the name is kept on its start', () => {
    open(small())
    unfoldHead()
    const lead = () => [...host.querySelectorAll('.story-head__details .k-field')].find((one) => one.querySelector('.k-field__label')?.textContent === ONE_PIECE)
    const field = lead()?.querySelector('input') as HTMLInputElement
    expect(field.disabled).toBe(false)
    expect(lead()?.querySelector('.k-field__hint')).toBeNull()
    const history = undoSteps()
    focus(field)
    type(field, 'Acme, March close')
    press('Enter')
    settle()
    expect(openScenario().steps).toHaveLength(0)
    expect(openScenario().starts[0]?.label).toBe('Acme, March close')
    expect(lead()?.querySelector('input')?.value).toBe('Acme, March close')
    // The copy of the built-in scenario and the name are one undo step.
    expect(undoSteps()).toBe(history + 1)
  })

  it('a tour has no lead: the field is off and says why, and no shape is where it starts', () => {
    open(small())
    go(() => {
      const id = useDoc.getState().addScenario({
        name: 'The factory, part by part',
        steps: [
          { id: 't1', hops: [], say: 'This is the agent.', at: { node: 'agent' } },
          { id: 't2', hops: [], say: 'It asks a model.', at: { node: 'model' } },
        ],
      })
      pickScenario(id)
    })
    settle()
    click(host.querySelector<HTMLButtonElement>('.story-head__fold') as HTMLButtonElement)
    const lead = [...host.querySelectorAll('.story-head__details .k-field')].find((one) => one.querySelector('.k-field__label')?.textContent === ONE_PIECE)
    expect(lead?.querySelector('input')?.disabled).toBe(true)
    expect(lead?.querySelector('input')?.value).toBe('')
    expect(lead?.querySelector('.k-field__hint')?.textContent).toBe('A tour has no lead: nothing travels in it.')
    expect(selectOf('Starts at').textContent).toBe('Choose a shape')
  })

  it('a tour has no line of facts under its captions: nothing travels, so there is no time and no money to say', () => {
    open(small())
    go(() => {
      const id = useDoc.getState().addScenario({
        name: 'The factory, part by part',
        steps: [
          { id: 't1', hops: [], say: 'This is the agent.', at: { node: 'agent' } },
          { id: 't2', hops: [], say: 'It asks a model.', at: { node: 'model' } },
        ],
      })
      pickScenario(id)
    })
    settle()
    workOut()
    for (const at of [0, 1]) {
      go(() => run().seekBeat(at))
      expect(stepHeading()).toBe(`Step ${at + 1} of 2`)
      expect(caption().value).toBe(openScenario().steps[at].say)
      expect(host.querySelector('.story-step__facts')).toBeNull()
    }
    // A caption with nothing moving in a story that has a lead still says when it is and what the lead has cost so far.
    go(() => {
      const story = useDoc.getState().addScenario({
        name: 'A request',
        steps: [
          { id: 'st1', hops: [{ edge: 'e1' }], say: 'A request reaches the agent.' },
          { id: 'st2', hops: [], say: 'The agent thinks.', at: { node: 'agent' } },
        ],
      })
      pickScenario(story)
    })
    settle()
    workOut()
    go(() => run().seekBeat(1))
    expect(caption().value).toBe('The agent thinks.')
    expect(host.querySelector('.story-step__facts')?.textContent).toContain('so far')
  })

  it('a built-in scenario: the first edit leaves the head, and the keyboard in it, where they were', () => {
    // The small factory with a scenario of its own beside the built-in one, which is the one in hand.
    const drawn = small()
    drawn.factory = { ...factoryOf(drawn), scenarios: [scenarioOf({ id: 's_other', name: 'Another one' })] }
    open(drawn, 'builtin:day')
    expect(openScenario().id).toBe('builtin:day')
    unfoldHead()
    const about = host.querySelector<HTMLTextAreaElement>('.story-head__details textarea') as HTMLTextAreaElement
    const next = selectOf('Starts at')
    focus(about)
    type(about, 'Why it matters')
    // Tab: the field is left for the next control, and leaving it makes the copy.
    focus(next)
    expect(own()).toHaveLength(2)
    expect(openScenario().id).not.toBe('builtin:day')
    expect(openScenario().about).toBe('Why it matters')
    expect(next.isConnected).toBe(true)
    expect(document.activeElement).toBe(next)
    expect(selectOf('Starts at')).toBe(next)
    // An undo takes the copy back: the built-in scenario is in hand again, in the same head.
    go(() => useDoc.getState().undo())
    expect(own()).toHaveLength(1)
    expect(openScenario().id).toBe('builtin:day')
    expect(selectOf('Starts at')).toBe(next)
    // Another scenario has a head of its own.
    go(() => pickScenario('s_other'))
    expect(next.isConnected).toBe(false)
  })

  it('"Starts at" lists the sources, then the other shapes, then the shapes inside shapes', () => {
    open(nested())
    click(selectOf('Starts at'))
    expect(options().map((one) => one.textContent)).toEqual(['Chat messageWork starts here', 'Agent', 'CI pipeline', 'Agent loopInside Agent', 'GuardrailInside Agent'])
    click(options()[4])
    settle()
    expect(openScenario().starts[0]?.at).toEqual({ node: 'guard', diagram: 'g' })
    expect(selectOf('Starts at').textContent).toBe('Guardrail')
  })

  it('the run is being worked out: says so, with a progress bar, and the rows stay', () => {
    open(told())
    go(() => useRun.setState({ status: 'working' }))
    expect(words()).toContain('Working the run out…')
    expect(host.querySelector('[role="progressbar"]')).not.toBeNull()
    expect(rows()).toHaveLength(14)
  })

  it('nothing starts work: the core’s sentence, and "Fix it in Build"', () => {
    open(
      factoryDoc(
        [
          { id: 'a', label: 'Agent', by: 'agent', takes: 100, varies: 0 },
          { id: 'b', label: 'CI pipeline', by: 'code', takes: 200, varies: 0 },
        ],
        [{ id: 'ab', from: 'a', to: 'b' }],
      ),
    )
    const said = run().problems.find((problem) => problem.code === 'noSource')?.say
    expect(said).toBeTruthy()
    expect(host.querySelector('.story-notice__say')?.textContent).toBe(said)
    click(button('Fix it in Build'))
    expect(useUI.getState().factoryView).toBe('build')
  })

  it('a shape that stands in as the start and is meant to be it: nothing is said, and nobody is sent to Build', () => {
    const drawn = factoryDoc(
      [
        { id: 'a', label: 'Agent', by: 'agent', takes: 100, varies: 0 },
        { id: 'b', label: 'CI pipeline', by: 'code', takes: 200, varies: 0 },
      ],
      [{ id: 'ab', from: 'a', to: 'b' }],
    )
    // As "That is intended" and "Make Agent the start" write it in Build.
    const agent = drawn.nodes.a
    drawn.nodes = { ...drawn.nodes, a: { ...agent, factory: { ...agent.factory, facts: { ...agent.factory?.facts, 'intended.noSource': 'yes' } } } }
    open(drawn)
    // The engine still says that Agent only stands in; the tab leaves it be.
    expect(factoryGraph().problems.some((problem) => problem.code === 'noSource')).toBe(true)
    expect(host.querySelector('.story-notice__say')).toBeNull()
    expect(hasButton('Fix it in Build')).toBe(false)
    expect(rows().length).toBeGreaterThan(0)
  })

  it('a run that sends more than the lead: the time and the money are still the lead’s own', () => {
    // The engine's fixture with no story of its own: the built-in working day is in hand, and its work costs money.
    const spec = ticketToPr()
    open(factoryDoc(spec.shapes, spec.connectors))
    expect(openScenario().id).toBe('builtin:day')
    // As when the load is on the stage: everything the working day sends.
    go(() => useRun.getState().wantPart('load'))
    workOut()
    const found = run().run
    expect(found?.totals.started).toBeGreaterThan(1)
    const lead = runReader()?.cases().find((one) => one.lead)
    expect(lead).toBeDefined()
    const money = sectionCalled(OWN_PATH)?.querySelector('.story-note')?.textContent?.split(', ').pop()
    // Its money is the lead's, not the day's.
    expect(money).toBe(formatMoney(lead?.cost ?? 0))
    expect(money).not.toBe(formatMoney(found?.totals.cost ?? 0))
    expect(words()).not.toContain('stream')
  })

  it('a story whose connectors are all gone: its captions are kept, and it can be recorded again', () => {
    open(small())
    go(() => {
      const id = useDoc.getState().addScenario({ name: 'Gone', steps: [{ id: 'st1', hops: [], say: 'It came in.' }, { id: 'st2', hops: [], say: 'It went on.' }] })
      pickScenario(id)
    })
    settle()
    expect(words()).toContain("This story's connectors are no longer in the diagram. Its captions are kept.")
    go(() => run().seekBeat(1))
    const history = undoSteps()
    click(button('Record from step 1'))
    // Record is on at step 1, and the captions are kept, as the sentence says: nothing is removed.
    expect(says()).toEqual(['It came in.', 'It went on.'])
    expect(undoSteps()).toBe(history)
    expect(story().recording).toBe(true)
    expect(run().beat).toBe(0)
    // While Record is on the button is the way out of it.
    expect(hasButton('Record from step 1')).toBe(false)
    click(button('Stop recording'))
    expect(story().recording).toBe(false)
    expect(hasButton('Record from step 1')).toBe(true)
  })

  it('a diagram that no work reaches: the core’s line', () => {
    open(told())
    expect(words()).not.toContain('This diagram alone')
    go(() => useRun.setState({ alone: true }))
    expect(words()).toContain('This diagram alone: no work reaches it from outside in this scenario.')
  })

  it('no run yet: says so and offers to work it out', () => {
    act(() => useDoc.getState().setDocument(told()))
    mount()
    expect(run().run).toBeNull()
    expect(words()).toContain('This scenario has not been worked out yet.')
    expect(host.querySelector('.story-head__name')?.textContent).toBe('Ticket to merged pull request')
    click(button('Work it out'))
    expect(run().run).not.toBeNull()
    expect(rows()).toHaveLength(14)
  })

  it('a story of 120 steps is one row a step, with one Tab stop', () => {
    open(small())
    const hop = { edge: 'e1' }
    go(() => {
      const id = useDoc.getState().addScenario({
        name: 'Long',
        steps: [{ id: 'st0', hops: [hop], say: 'In.' }, ...Array.from({ length: 119 }, (_, i) => ({ id: `n${i}`, hops: [], say: `Caption ${i + 2}`, at: { node: 'agent' } }))],
      })
      pickScenario(id)
    })
    settle()
    workOut()
    expect(rows()).toHaveLength(120)
    expect(tabStops()).toHaveLength(1)
    focus(rows()[0])
    press('1')
    press('2')
    press('0')
    expect(run().beat).toBe(119)
    expect(headings()).toContain('Step 120 of 120')
  })
})

describe('the parts of the tab, in their order', () => {
  it('the notices, the head, the steps with the block that adds one, the step in hand, problems; then other ways and telling', () => {
    open(told())
    go(() => run().seekBeat(13))
    expect(host.querySelector('.story-tab > :first-child')?.classList.contains('story-notices')).toBe(true)
    expect(host.querySelector('.story-notices + *')?.getAttribute('aria-label')).toBe('The scenario')
    expect(headings()).toEqual(['Steps', 'Step 14 of 14', 'Other ways this goes', 'How it is told'])
    // The block ends the list, inside "Steps" and outside what rolls.
    expect(host.querySelector('.story-steps__list + .story-next')).not.toBeNull()
    expect(host.querySelector('.story-steps__list .story-next')).toBeNull()
    breakTheStory()
    go(() => run().seekBeat(run().beats - 1))
    expect(headings()).toEqual(['Steps', `Step ${run().beats} of ${run().beats}`, 'Problems', 'Other ways this goes', 'How it is told'])
  })

  it('the head: the name of the scenario, the one sentence that says what a story is, and one fold that is closed until asked for', () => {
    open(small())
    const head = host.querySelector('.story-head') as HTMLElement
    expect(head.querySelector('.story-head__name')?.textContent).toBe('A working day')
    expect(head.querySelector('[data-testid="story-is"]')?.textContent).toBe(STORY_IS)
    expect(head.querySelector('.story-head__details')?.hasAttribute('hidden')).toBe(true)
    expect(head.querySelector('.story-head__fold')?.getAttribute('aria-label')).toBe('The scenario: what it shows, the work, where it starts')
    click(head.querySelector<HTMLButtonElement>('.story-head__rename') as HTMLButtonElement)
    expect(head.querySelector('.story-head__top input')?.getAttribute('aria-label')).toBe('Name of the scenario')
    press('Escape')
    // The sentence stands for a story with steps and for a tour as well.
    go(() => pickScenario(useDoc.getState().addScenario({ name: 'A tour', steps: [{ id: 't1', hops: [], say: 'This is the agent.', at: { node: 'agent' } }] })))
    settle()
    expect(host.querySelector('[data-testid="story-is"]')?.textContent).toBe(STORY_IS)
  })
})

describe('the block that ends the list of steps: "Add a step", its line, and the rows a press does not take', () => {
  /** The small factory with a story of its own that has one step: the request reaches the agent. */
  function oneStep(): void {
    open(small())
    go(() => pickScenario(useDoc.getState().addScenario({ name: 'A request', steps: [{ id: 'st1', hops: [{ edge: 'e1' }], say: 'A request reaches the agent.' }] })))
    settle()
    workOut()
    go(() => run().seekBeat(0))
  }

  it('where several ways lead on a press adds nothing: every way is a row, a hand-off says that it is one, a call says so in its words', () => {
    oneStep()
    expect(headings().some((title) => title?.startsWith('Ways on'))).toBe(false)
    expect(addLine()).toBe('From Agent the work can go to:')
    expect(ways().map(wayWords)).toEqual(nextStepNow().rows.map((row) => [row.name, row.way.role === 'flow' ? 'a hand-off' : '']))
    expect(ways().map(wayWords)).toContainEqual(['CI pipeline', 'a hand-off'])
    expect(ways().map(wayWords)).toContainEqual(['a call to Model', ''])
    const history = undoSteps()
    click(addButton())
    expect(openScenario().steps).toHaveLength(1)
    expect(undoSteps()).toBe(history)
    // The rows have the keyboard, the first framed: Enter walks the main path.
    expect(document.activeElement).toBe(waysList())
    expect(ways()[0].getAttribute('aria-selected')).toBe('true')
    go(() => (document.activeElement as HTMLElement).blur())
    // What a source can send next does not lead on from Agent: it stands under a line of its own, inside the one
    // list, before the first such row.
    const found = waysOnNow().ways
    const firstNew = found.findIndex((way) => way.kind === 'newWork')
    expect(firstNew).toBeGreaterThan(0)
    expect(waysSaid()).toEqual([NEW_WORK])
    expect(ways().map((row) => row.previousElementSibling?.classList.contains('story-note') ?? false)).toEqual(found.map((_, at) => at === firstNew))
    // One list still: the line is no row of it, and the arrows pass it.
    expect(waysList()?.querySelectorAll('[role="option"]')).toHaveLength(found.length)
    focus(waysList() as HTMLElement)
    for (let at = 0; at < firstNew; at++) press('ArrowDown')
    expect(ways()[firstNew].getAttribute('aria-selected')).toBe('true')
    const before = openScenario().steps.length
    press('Enter')
    settle()
    expect(openScenario().steps).toHaveLength(before + 1)
    expect(openScenario().steps[before].hops[0].edge).toBe(found[firstNew].hop.edge)
  })

  it('with one thing selected that no way leads to, where the person must choose, that is said once above the rows', () => {
    oneStep()
    go(() => useUI.getState().select({ nodeIds: ['chat'], edgeIds: [] }))
    expect(host.querySelector('.story-next__aside')?.textContent).toBe('No connector leads from Agent to Chat message.')
    click(addButton())
    expect(openScenario().steps).toHaveLength(1)
    expect(toasts()).toEqual([])
    // With the shape a way leads to selected, the press goes there.
    go(() => useUI.getState().select({ nodeIds: ['ci'], edgeIds: [] }))
    expect(host.querySelector('.story-next__aside')).toBeNull()
    expect(addLine()).toBe('The work is at Agent. This step moves it to CI pipeline.')
    click(addButton())
    settle()
    expect(openScenario().steps.map((step) => step.hops[0].edge)).toEqual(['e1', 'e3'])
  })

  it('at the end of a line: the press is words alone, and the new work that can start is listed under a line of its own', () => {
    open(told())
    go(() => run().seekBeat(13))
    const found = waysOnNow().ways
    // All the engine offers there is another piece of work out of the source.
    expect(found.length).toBeGreaterThan(0)
    expect(found.every((way) => way.kind === 'newWork')).toBe(true)
    expect(addLine()).toBe('No connector leads on from Main branch. This step is words alone.')
    expect(waysSaid()).toEqual([NEW_WORK])
    expect(nextStepNow().rows.map((row) => row.way)).toEqual(found)
    expect(ways().map(wayWords)).toEqual(nextStepNow().rows.map((row) => [row.name, row.way.role === 'flow' ? 'a hand-off' : '']))
    // A row still adds the step it names.
    const before = openScenario().steps.length
    click(ways()[0])
    settle()
    expect(openScenario().steps).toHaveLength(before + 1)
    expect(openScenario().steps[before].hops[0].edge).toBe(found[0].hop.edge)
  })

  it('a row adds that step, with its written sentence as its caption, as one undo step, and the stage shows it', () => {
    oneStep()
    const history = undoSteps()
    click(ways().find((row) => wayWords(row)[0] === 'CI pipeline') as HTMLElement)
    settle()
    const steps = openScenario().steps
    expect(steps).toHaveLength(2)
    expect(steps[1].hops.map((hop) => hop.edge)).toEqual(['e3'])
    expect(steps[1].say.trim()).not.toBe('')
    expect(undoSteps()).toBe(history + 1)
    expect(run().beat).toBe(1)
    // The story goes on from there: one way counts, and the line says where the next press goes.
    expect(addLine()).toBe('The work is at CI pipeline. This step moves it to Main branch.')
    go(() => useDoc.getState().undo())
    expect(openScenario().steps).toHaveLength(1)
  })

  it('a call is made once by a press: the call made stands as a row under "You can also choose:" and the press takes what is left', () => {
    oneStep()
    click(ways().find((row) => wayWords(row)[0] === 'a call to Model') as HTMLElement)
    settle()
    expect(openScenario().steps.map((step) => step.hops[0].edge)).toEqual(['e1', 'e2'])
    // The hand-off is the one way that still counts: the press takes it, and never the call a second time.
    expect(addLine()).toBe('The work is at Agent. This step moves it to CI pipeline.')
    expect(waysSaid()).toEqual([ALSO_CHOOSE, NEW_WORK])
    expect(wayWords(ways()[0])).toEqual(['a call to Model', ''])
    click(addButton())
    settle()
    expect(openScenario().steps.map((step) => step.hops[0].edge)).toEqual(['e1', 'e2', 'e3'])
  })

  it('the question a press leaves in the status bar stands while the rows hold the keyboard: it goes when the keyboard leaves them', () => {
    oneStep()
    click(addButton())
    expect(document.activeElement).toBe(waysList())
    expect(storyHint()).toBe('Choose where the work goes: CI pipeline or a call to Model. Enter takes CI pipeline.')
    go(() => (document.activeElement as HTMLElement).blur())
    expect(storyHint()).toBe("' next step, ; back, Space plays by itself")
  })

  it('the question names the way that Enter takes, by the words of its row, and follows the ring: never "the first" while the ring stands elsewhere', () => {
    oneStep()
    click(addButton())
    expect(storyHint()).toBe('Choose where the work goes: CI pipeline or a call to Model. Enter takes CI pipeline.')
    press('ArrowDown')
    expect(ways().find((row) => row.getAttribute('aria-selected') === 'true')?.textContent).toContain('a call to Model')
    expect(storyHint()).toBe('Choose where the work goes: CI pipeline or a call to Model. Enter takes a call to Model.')
    press('ArrowUp')
    expect(storyHint()).toBe('Choose where the work goes: CI pipeline or a call to Model. Enter takes CI pipeline.')
    // Asked anew, the ring is on the first row again, and so is the sentence.
    press('ArrowDown')
    click(addButton())
    expect(storyHint()).toBe('Choose where the work goes: CI pipeline or a call to Model. Enter takes CI pipeline.')
  })

  it('the question goes with the tab: no line says what a key does in rows that are no longer there', () => {
    oneStep()
    click(addButton())
    expect(storyHint()).toBe('Choose where the work goes: CI pipeline or a call to Model. Enter takes CI pipeline.')
    act(() => root.render(null))
    expect(storyHint()).toBe("' next step, ; back, Space plays by itself")
  })

  it('the question stands where the press itself brings the tab to the front, also in a tab that is drawn twice as while developing', () => {
    act(() => {
      useDoc.getState().setDocument(small())
      pickScenario(useDoc.getState().addScenario({ name: 'A request', steps: [{ id: 'st1', hops: [{ edge: 'e1' }], say: 'A request reaches the agent.' }] }))
    })
    settle()
    workOut()
    go(() => addStep())
    act(() =>
      root.render(
        <StrictMode>
          <StoryPanel />
        </StrictMode>,
      ),
    )
    expect(document.activeElement).toBe(waysList())
    expect(storyHint()).toBe('Choose where the work goes: CI pipeline or a call to Model. Enter takes CI pipeline.')
  })

  describe('the question on the stage card, where the press was made (the look of 5 December 2026: the press changed no pixel of the card)', () => {
    const STEPPING = "' next step, ; back, Space plays by itself"
    const ask = () => host.querySelector<HTMLElement>('[data-testid="work-ask"]')
    const offered = () => [...(ask()?.querySelectorAll<HTMLButtonElement>('button') ?? [])]
    const says = (button: HTMLElement) => button.querySelector('.k-btn__label')?.textContent
    const keyed = () => offered().filter((button) => button.querySelector('.k-kbd') !== null).map(says)

    /** The tab and the card on one page. */
    function withCard(): void {
      act(() =>
        root.render(
          <>
            <StoryPanel />
            <WorkCard />
          </>,
        ),
      )
    }

    /** At the story's one step, from where a hand-off and a call lead on: the tab's button pressed. */
    function asked(): void {
      oneStep()
      withCard()
      expect(ask()).toBeNull()
      click(addButton())
    }

    /** Agent hands on to so many shapes, "Way 1" to "Way n": the story stands at Agent. */
    function fan(count: number): void {
      const to = Array.from({ length: count }, (_, at) => at + 1)
      open(
        factoryDoc(
          [
            { id: 'chat', label: 'Chat message', role: 'source', by: 'system', makes: 'request', every: 600, varies: 0 },
            { id: 'agent', label: 'Agent', by: 'agent', takes: 100, varies: 0 },
            ...to.map((n) => ({ id: `w${n}`, label: `Way ${n}`, by: 'system' as const, takes: 1, varies: 0 })),
          ],
          [{ id: 'e1', from: 'chat', to: 'agent' }, ...to.map((n) => ({ id: `f${n}`, from: 'agent', to: `w${n}` }))],
        ),
      )
      go(() => pickScenario(useDoc.getState().addScenario({ name: 'A request', steps: [{ id: 'st1', hops: [{ edge: 'e1' }], say: 'A request reaches the agent.' }] })))
      settle()
      workOut()
      go(() => run().seekBeat(0))
      withCard()
      click(addButton())
    }

    it('nothing of it stands before the press; after it the card asks, and offers each way that counts as a button by the name of its row', () => {
      asked()
      expect(ask()?.getAttribute('role')).toBe('group')
      expect(ask()?.getAttribute('aria-label')).toBe('Choose where the work goes')
      expect(ask()?.querySelector('p')?.textContent).toBe('Choose where the work goes:')
      expect(offered().map(says)).toEqual(['CI pipeline', 'a call to Model'])
      expect(offered().map(says)).toEqual(ways().slice(0, 2).map((row) => wayWords(row)[0]))
      // It stands under the card's own button, the one that was pressed there.
      expect(ask()?.previousElementSibling?.getAttribute('data-command')).toBe('story.addStep')
    })

    it('the button of the way that Enter takes wears the key, and follows the ring', () => {
      asked()
      expect(keyed()).toEqual(['CI pipeline'])
      press('ArrowDown')
      expect(keyed()).toEqual(['a call to Model'])
    })

    it('a press on a way adds that one step, as Enter on its row does: the question goes from the card and the line, and the keyboard is the stage\'s', () => {
      asked()
      click(offered()[1])
      settle()
      expect(openScenario().steps.map((step) => step.hops[0].edge)).toEqual(['e1', 'e2'])
      expect(ask()).toBeNull()
      expect(storyHint()).toBe(STEPPING)
      expect(document.activeElement).toBe(document.body)
    })

    it('a press on the question leaves the keyboard in the rows until the click has landed: no button goes from under the pointer', () => {
      asked()
      const down = new MouseEvent('mousedown', { bubbles: true, cancelable: true })
      act(() => void offered()[0].dispatchEvent(down))
      expect(down.defaultPrevented).toBe(true)
      expect(document.activeElement).toBe(waysList())
      expect(offered()).toHaveLength(2)
    })

    it('Escape ends the question, on the card and in the line, and adds nothing; so does the keyboard leaving the rows', () => {
      asked()
      press('Escape')
      expect(ask()).toBeNull()
      expect(storyHint()).toBe(STEPPING)
      expect(openScenario().steps).toHaveLength(1)
      click(addButton())
      expect(ask()).not.toBeNull()
      go(() => (document.activeElement as HTMLElement).blur())
      expect(ask()).toBeNull()
    })

    describe('a key that steps or plays the run while the card asks (the look of 5 December 2026: the path stepped on under a question that stayed, on a card that had lost its button)', () => {
      const MOVE_THE_STAGE = ['run.stepForward', 'run.stepForward.page', 'run.stepBack', 'run.stepBack.page', 'run.toggle', 'run.restart']
      const ELSE = 'view.fit'
      let ran: string[] = []

      beforeEach(() => {
        ran = []
        registerCommands([...MOVE_THE_STAGE, ELSE].map((id) => ({ id, title: id, group: 'Factory' as const, run: () => void ran.push(id) })))
      })
      afterEach(() => unregisterCommands([...MOVE_THE_STAGE, ELSE]))

      it.each(MOVE_THE_STAGE)("%s ends the question on the card and in the line, as going elsewhere does: no step is added and the keyboard is the stage's again", (id) => {
        asked()
        go(() => void runCommand(id))
        expect(ran).toEqual([id])
        expect(ask()).toBeNull()
        expect(storyHint()).toBe(STEPPING)
        expect(openScenario().steps).toHaveLength(1)
        expect(document.activeElement).toBe(document.body)
      })

      it('a command that moves nothing on the stage leaves the question standing, and the keyboard in its rows', () => {
        asked()
        go(() => void runCommand(ELSE))
        expect(ran).toEqual([ELSE])
        expect(ask()).not.toBeNull()
        expect(document.activeElement).toBe(waysList())
      })

      it('where no question stands, a key that steps the run leaves the keyboard where it is', () => {
        oneStep()
        focus(waysList() as HTMLElement)
        go(() => void runCommand('run.stepBack'))
        expect(document.activeElement).toBe(waysList())
      })
    })

    it('while the card asks, the arrows, Home and End move the ring among the ways it names and no further: Enter never takes a row the question does not name', () => {
      asked()
      const named = offered().length
      const ringed = () => ways().findIndex((row) => row.getAttribute('aria-selected') === 'true')
      expect(ways().length).toBeGreaterThan(named)
      for (let down = 0; down < 5; down++) press('ArrowDown')
      expect(ringed()).toBe(named - 1)
      expect(keyed()).toEqual(['a call to Model'])
      expect(storyHint()).toBe('Choose where the work goes: CI pipeline or a call to Model. Enter takes a call to Model.')
      for (let up = 0; up < 5; up++) press('ArrowUp')
      expect(ringed()).toBe(0)
      press('End')
      expect(ringed()).toBe(named - 1)
      press('Home')
      expect(ringed()).toBe(0)
      // Once the question has ended the keys walk the whole list, as they did.
      go(() => (document.activeElement as HTMLElement).blur())
      focus(waysList() as HTMLElement)
      press('End')
      expect(ringed()).toBe(ways().length - 1)
    })

    describe("the simple UI's foot line, where it has no room for the question whole (the look of 5 December 2026: the sentence was cut before the way the key takes)", () => {
      const WHOLE = 'Choose where the work goes: CI pipeline or a call to Model. Enter takes CI pipeline.'
      /** The width of a letter in the font these cases measure with. */
      const LETTER = 5
      let line: HTMLElement | null = null

      /** The status bar's line, with so many pixels for its sentence. */
      function lineOf(room: number): void {
        line = document.createElement('p')
        line.className = 'chrome-status__hint'
        Object.defineProperty(line, 'clientWidth', { value: room })
        document.body.append(line)
      }

      beforeEach(() => {
        startShell('lean')
        const pen = { font: '', measureText: (text: string) => ({ width: text.length * LETTER }) }
        vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(pen as unknown as CanvasRenderingContext2D)
      })
      afterEach(() => {
        line?.remove()
        line = null
        vi.mocked(HTMLCanvasElement.prototype.getContext).mockRestore()
        startShell('full')
      })

      it('gives up the list of ways first and keeps the way that Enter takes whole, following the ring: the card lists the ways', () => {
        lineOf(WHOLE.length * LETTER)
        asked()
        expect(storyHint()).toBe('Choose where the work goes. Enter takes CI pipeline.')
        expect(offered().map(says)).toEqual(['CI pipeline', 'a call to Model'])
        press('ArrowDown')
        expect(storyHint()).toBe('Choose where the work goes. Enter takes a call to Model.')
      })

      it('says the question whole where the line has room for it', () => {
        lineOf(WHOLE.length * LETTER + 1)
        asked()
        expect(storyHint()).toBe(WHOLE)
      })

      it('in the classic UI the sentence stays whole whatever the line has: that bar makes room for its sentence by its own rule', () => {
        startShell('full')
        lineOf(WHOLE.length * LETTER)
        asked()
        expect(storyHint()).toBe(WHOLE)
      })
    })

    it('is not drawn while the card is folded: the line and the rows ask, as they did', () => {
      asked()
      go(() => useStory.getState().set({ cardFolded: true }))
      expect(ask()).toBeNull()
      expect(storyHint()).toBe('Choose where the work goes: CI pipeline or a call to Model. Enter takes CI pipeline.')
    })

    it('holds five ways; of six it offers four and says where the others are listed', () => {
      fan(5)
      expect(offered().map(says)).toEqual(['Way 1', 'Way 2', 'Way 3', 'Way 4', 'Way 5'])
      expect(ask()?.textContent).not.toContain('more')
      fan(6)
      expect(offered().map(says)).toEqual(['Way 1', 'Way 2', 'Way 3', 'Way 4'])
      expect(ask()?.lastElementChild?.textContent).toBe('2 more are listed in the Story tab.')
    })
  })

  it('takes the keyboard when it is asked for, comes into view, and Enter adds the step in hand', () => {
    oneStep()
    go(() => useStory.setState({ focus: 'waysOn' }))
    expect(document.activeElement).toBe(waysList())
    expect(story().focus).toBeNull()
    expect(scrolled.map((one) => one.className)).toEqual([expect.stringContaining('story-next')])
    const first = waysOnNow().ways[0]
    expect(press('Enter').defaultPrevented).toBe(true)
    settle()
    expect(openScenario().steps).toHaveLength(2)
    expect(openScenario().steps[1].hops[0].edge).toBe(first.hop.edge)
  })

  it('stands under the list whatever step is on the stage: a row chosen in the middle of a story adds after the last step', () => {
    open(told())
    go(() => run().seekBeat(3))
    expect(said(addButton())).toBe('Add a step')
    expect(ways().length).toBeGreaterThan(0)
    const found = waysOnNow().ways
    click(ways()[0])
    settle()
    expect(openScenario().steps).toHaveLength(15)
    expect(openScenario().steps[14].hops[0].edge).toBe(found[0].hop.edge)
    expect(run().beat).toBe(14)
  })

  it('says so where no connector leads on, and no list waits for the keyboard', () => {
    // One shape and no connector, with the work listed there and one caption: the work stays, and nothing leads on.
    const drawn = factoryDoc([{ id: 'a', label: 'Agent', by: 'agent', takes: 100, varies: 0 }], [])
    drawn.factory = {
      ...factoryOf(drawn),
      scenarios: [scenarioOf({ id: 's_end', name: 'Nowhere to go', starts: [{ at: { node: 'a' }, when: 0 }], steps: [{ id: 'st1', hops: [], say: 'It is with the agent.', at: { node: 'a' } }] })],
    }
    open(drawn)
    go(() => run().seekBeat(0))
    expect(waysOnNow()).toEqual({ from: 'Agent', ways: [] })
    expect(addLine()).toBe('No connector leads on from Agent. This step is words alone.')
    expect(ways()).toHaveLength(0)
    go(() => useStory.setState({ focus: 'waysOn' }))
    expect(story().focus).toBeNull()
    expect(document.activeElement).toBe(document.body)
  })

  it('with no connector and no step the button is greyed and its line says what to draw first', () => {
    open(factoryDoc([{ id: 'a', label: 'Agent', role: 'source', by: 'agent', makes: 'request', every: 600, varies: 0 }], []))
    expect(said(addButton())).toBe('Add the first step')
    expect(addButton().disabled).toBe(true)
    expect(addButton().classList.contains('k-btn--primary')).toBe(false)
    expect(addButton().title).toBe('Join Agent to another shape first: a step moves the work along a connector')
    expect(addLine()).toBe('Join Agent to another shape first: a step moves the work along a connector. Start elsewhere')
  })

  it('with no step yet and one way on: the first step is one press away, and a built-in scenario is copied first', () => {
    open(small())
    expect(ways()).toHaveLength(0)
    // Whatever step of the path is on the stage, the button stands there and says the same.
    go(() => run().seekBeat(1))
    expect(addLine()).toBe('The work starts at Chat message. This step moves it to Agent. Start elsewhere')
    click(addButton())
    settle()
    expect(own()).toHaveLength(1)
    expect(openScenario().steps.map((step) => step.hops[0].edge)).toEqual(['e1'])
    expect(tab()?.dataset.state).toBe('story')
    expect(said(addButton())).toBe('Add a step')
    expect(addButton().classList.contains('k-btn--primary')).toBe(false)
    expect(rows().map(rowWords)).toHaveLength(1)
  })

  it('"Start elsewhere" opens the head\'s fold and puts the keyboard on "Starts at"', () => {
    open(small())
    expect(host.querySelector('.story-head__details')?.hasAttribute('hidden')).toBe(true)
    click(button('Start elsewhere'))
    expect(host.querySelector('.story-head__details')?.hasAttribute('hidden')).toBe(false)
    expect(document.activeElement).toBe(selectOf('Starts at'))
    expect(story().focus).toBeNull()
    // Another start: the line under the button follows it.
    click(selectOf('Starts at'))
    click(options().find((one) => one.textContent === 'Agent') as HTMLElement)
    settle()
    expect(addLine()).toBe('From Agent the work can go to: Start elsewhere')
    // The keyboard is the stage's again, where the key that adds the first step is heard.
    expect(document.activeElement).toBe(document.body)
  })

  it('each time the press asks, the first row is framed, whatever row the list was left on', () => {
    oneStep()
    click(addButton())
    press('ArrowDown')
    expect(ways()[1].getAttribute('aria-selected')).toBe('true')
    go(() => (document.activeElement as HTMLElement).blur())
    click(addButton())
    expect(document.activeElement).toBe(waysList())
    expect(ways()[0].getAttribute('aria-selected')).toBe('true')
    // The key, then Enter: the main way.
    const main = waysOnNow().ways[0]
    press('Enter')
    settle()
    expect(openScenario().steps.map((step) => step.hops)).toEqual([[{ edge: 'e1' }], [main.hop]])
  })

  it('in a tour the caption goes after the last step, whatever step is on the stage', () => {
    open(small())
    const stop = (id: string) => ({ id, hops: [], say: `This is ${id}.`, at: { node: 'agent' } })
    go(() => pickScenario(useDoc.getState().addScenario({ name: 'A tour', steps: [stop('t1'), stop('t2'), stop('t3')] })))
    settle()
    workOut()
    // From the start, then with the first step on the stage: the steps that were there stay in their order, the new one after them.
    for (const at of [-1, 0]) {
      go(() => run().seekBeat(at))
      const before = openScenario().steps.map((step) => step.id)
      click(addButton())
      const after = openScenario().steps
      expect(after.slice(0, before.length).map((step) => step.id)).toEqual(before)
      expect(after).toHaveLength(before.length + 1)
      expect(after[before.length]).toMatchObject({ hops: [], say: '' })
    }
  })

  it('in a tour the button adds a caption and says that nothing travels', () => {
    open(small())
    go(() => pickScenario(useDoc.getState().addScenario({ name: 'A tour', steps: [{ id: 't1', hops: [], say: 'This is the agent.', at: { node: 'agent' } }] })))
    settle()
    workOut()
    go(() => run().seekBeat(0))
    expect(said(addButton())).toBe('Add a caption')
    expect(addButton().dataset.command).toBe('story.note')
    expect(addLine()).toBe('Nothing travels in a tour. This step is words alone.')
    click(addButton())
    expect(openScenario().steps).toHaveLength(2)
    expect(openScenario().steps[1].hops).toEqual([])
  })

  it('leaves the keyboard to the stage card while Record is on', () => {
    oneStep()
    go(() => useStory.setState({ recording: true }))
    go(() => useStory.setState({ focus: 'waysOn' }))
    expect(document.activeElement).not.toBe(waysList())
    expect(story().focus).toBe('waysOn')
  })
})

describe('notes for the presenter, and what a step brings onto the stage (9.4)', () => {
  beforeEach(() => {
    open(told())
    go(() => run().seekBeat(1))
  })

  it('has the parts of the step in hand in the order of 9.4', () => {
    const labels = [...host.querySelectorAll('.story-step .k-field__label, .story-step .story-moves__label')].map((one) => one.textContent)
    expect(labels).toEqual(['Caption', 'Title', 'Notes for the presenter', 'Moves', 'Shapes that appear at this step', LOOKS_AT_STEP, LIT_AT_STEP])
    const section = sectionCalled('Step 2 of 14') as HTMLElement
    const after = [...section.querySelectorAll('.story-shows ~ *')]
    expect(after[0]?.classList.contains('story-looks')).toBe(true)
    expect(after[1]?.classList.contains('story-lights')).toBe(true)
    expect(after[2]?.classList.contains('story-step__facts')).toBe(true)
    expect([...section.querySelectorAll('.k-row button')].map((one) => one.textContent?.trim())).toEqual([
      NOTE_TITLE,
      FOLD_TITLE,
      'Delete this step',
      BRANCH_TITLE,
    ])
  })

  it('types notes as a draft and writes them once on Enter, as one undo step', () => {
    const step = openScenario().steps[1].id
    const history = undoSteps()
    expect(notesField().maxLength).toBe(2000)
    expect(notesField().rows).toBe(3)
    focus(notesField())
    type(notesField(), 'Say why the note matters.')
    expect(story().draft).toEqual({ step, notes: 'Say why the note matters.' })
    expect(openScenario().steps[1].notes).toBeUndefined()
    expect(undoSteps()).toBe(history)
    press('Enter')
    expect(openScenario().steps[1].notes).toBe('Say why the note matters.')
    expect(story().draft).toBeNull()
    expect(undoSteps()).toBe(history + 1)
    expect(notesField().value).toBe('Say why the note matters.')
    // They stay with the step when the stage moves on and comes back.
    go(() => run().seekBeat(2))
    expect(notesField().value).toBe('')
    go(() => run().seekBeat(1))
    expect(notesField().value).toBe('Say why the note matters.')
    go(() => useDoc.getState().undo())
    expect(openScenario().steps[1].notes).toBeUndefined()
  })

  it('drops notes on Escape, and takes the field away when they are emptied', () => {
    focus(notesField())
    type(notesField(), 'Never kept')
    press('Escape')
    expect(story().draft).toBeNull()
    expect(openScenario().steps[1].notes).toBeUndefined()
    focus(notesField())
    type(notesField(), 'Kept, then emptied')
    press('Enter')
    focus(notesField())
    type(notesField(), '')
    press('Enter')
    expect('notes' in openScenario().steps[1]).toBe(false)
  })

  it('"Use the selection" brings the selected shapes onto the stage with the step, and "Nothing" takes them away', () => {
    const shows = () => host.querySelector('.story-shows__names')?.textContent
    expect(shows()).toBe('nothing')
    expect(hasButton('Nothing')).toBe(false)
    const history = undoSteps()
    go(() => useUI.getState().select({ nodeIds: ['agent', 'pr'], edgeIds: [] }))
    click(button('Use the selection'))
    expect(openScenario().steps[1].shows).toEqual([{ node: 'agent' }, { node: 'pr' }])
    expect(shows()).toBe('Coding agent, Pull request')
    expect(undoSteps()).toBe(history + 1)
    // Another step shows what is its own.
    go(() => run().seekBeat(2))
    expect(shows()).toBe('nothing')
    go(() => run().seekBeat(1))
    click(button('Nothing'))
    expect('shows' in openScenario().steps[1]).toBe(false)
    expect(shows()).toBe('nothing')
    expect(hasButton('Nothing')).toBe(false)
    expect(undoSteps()).toBe(history + 2)
  })

  it('names six shapes and counts the rest', () => {
    go(() => useUI.getState().select({ nodeIds: ['ticket', 'agent', 'computers', 'gateway', 'model', 'tools', 'conversation', 'pr'], edgeIds: [] }))
    click(button('Use the selection'))
    expect(host.querySelector('.story-shows__names')?.textContent).toBe('New ticket, Coding agent, Cloud computers, LLM gateway, Bedrock, Tools and 2 more')
  })
})

describe('what else lights at the step in hand: the line and its two buttons', () => {
  beforeEach(() => {
    open(told())
    go(() => run().seekBeat(1))
  })

  const group = () => host.querySelector<HTMLElement>('.story-lights')
  const line = () => host.querySelector('.story-lights__names')?.textContent
  const itsButtons = () => [...(group()?.querySelectorAll<HTMLButtonElement>('button') ?? [])].map(said)
  const select = (nodeIds: ID[], edgeIds: ID[] = []) => go(() => useUI.getState().select({ nodeIds, edgeIds }))
  const lit = () => openScenario().steps[1].lights
  /** Lights laid on the step in hand as a file or an agent brings them: one edit of the document. */
  const lay = (lights: unknown[]) =>
    go(() =>
      useDoc.getState().apply((draft) => {
        const story = factoryOf(draft).scenarios.find((one) => one.id === openScenario().id)
        if (story) story.steps[1].lights = lights as ScenarioStep['lights']
      }),
    )

  it('is a group named by its heading: the line reads "nothing" and the one button is off and says why while nothing is selected', () => {
    expect(group()?.getAttribute('role')).toBe('group')
    expect(group()?.getAttribute('aria-label')).toBe(LIT_AT_STEP)
    expect(group()?.querySelector('.story-moves__label')?.textContent).toBe(LIT_AT_STEP)
    expect(line()).toBe('nothing')
    expect(itsButtons()).toEqual([LIGHTS_TITLE])
    expect(button(LIGHTS_TITLE).disabled).toBe(true)
    expect(button(LIGHTS_TITLE).title).toBe('Select a shape or a connector first')
    select(['pr'])
    expect(button(LIGHTS_TITLE).disabled).toBe(false)
  })

  it('lights the selected shape and connector at this step and at no other, and the second button takes the lights off: each is one undo step', () => {
    const history = undoSteps()
    const drawn = useDoc.getState().doc
    select(['pr'], ['e6'])
    click(button(LIGHTS_TITLE))
    expect(lit()).toEqual([{ node: 'pr' }, { edge: 'e6' }])
    expect(line()).toBe('Pull request, Coding agent to Tools')
    expect(itsButtons()).toEqual([LIGHTS_TITLE, LIGHTS_OFF])
    expect(undoSteps()).toBe(history + 1)
    expect(useDoc.getState().doc.nodes).toBe(drawn.nodes)
    expect(useDoc.getState().doc.edges).toBe(drawn.edges)
    // Another step lights what is its own.
    go(() => run().seekBeat(2))
    expect(line()).toBe('nothing')
    expect(itsButtons()).toEqual([LIGHTS_TITLE])
    go(() => run().seekBeat(1))
    click(button(LIGHTS_OFF))
    expect('lights' in openScenario().steps[1]).toBe(false)
    expect(line()).toBe('nothing')
    expect(itsButtons()).toEqual([LIGHTS_TITLE])
    expect(undoSteps()).toBe(history + 2)
    go(() => useDoc.getState().undo())
    expect(line()).toBe('Pull request, Coding agent to Tools')
    expect(itsButtons()).toEqual([LIGHTS_TITLE, LIGHTS_OFF])
  })

  it('names six shapes and connectors and counts the rest', () => {
    select(['ticket', 'agent', 'computers', 'gateway', 'model', 'tools'], ['e6'])
    click(button(LIGHTS_TITLE))
    expect(line()).toBe('New ticket, Coding agent, Cloud computers, LLM gateway, Bedrock, Tools and 1 more')
  })

  it('a connector or a shape that is deleted leaves the line in the same undo step, and Undo brings it back', () => {
    select(['tools'], ['e6'])
    click(button(LIGHTS_TITLE))
    expect(line()).toBe('Tools, Coding agent to Tools')
    const history = undoSteps()
    go(() => useDoc.getState().removeEdges(['e6']))
    expect(line()).toBe('Tools')
    go(() => useDoc.getState().removeNodes(['tools']))
    expect(line()).toBe('nothing')
    expect(itsButtons()).toEqual([LIGHTS_TITLE])
    expect(undoSteps()).toBe(history + 2)
    go(() => useDoc.getState().undo())
    expect(line()).toBe('Tools')
    go(() => useDoc.getState().undo())
    expect(line()).toBe('Tools, Coding agent to Tools')
    expect(itsButtons()).toEqual([LIGHTS_TITLE, LIGHTS_OFF])
  })

  it('names a light that a file or an agent wrote, and says "a shape" or "a connector" for one that the drawing does not hold; both buttons take it off', () => {
    lay([{ node: 'gone' }, { edge: 'gone' }, { node: 'pr' }])
    expect(line()).toBe('a shape, a connector, Pull request')
    click(button(LIGHTS_OFF))
    expect('lights' in openScenario().steps[1]).toBe(false)
    go(() => useDoc.getState().undo())
    expect(line()).toBe('a shape, a connector, Pull request')
    select(['agent'])
    click(button(LIGHTS_TITLE))
    expect(lit()).toEqual([{ node: 'agent' }])
    expect(line()).toBe('Coding agent')
  })

  it('is not in the tab while no step is in hand', () => {
    go(() => run().seekBeat(-1))
    expect(group()).toBeNull()
    expect(hasButton(LIGHTS_TITLE)).toBe(false)
  })
})
describe('how shapes look at the step in hand: the line, and the hand for the one selected shape', () => {
  beforeEach(() => {
    open(told())
    go(() => run().seekBeat(1))
  })

  const line = () => host.querySelector('.story-looks__names')?.textContent
  const select = (...nodeIds: ID[]) => go(() => useUI.getState().select({ nodeIds, edgeIds: [] }))
  const nameField = () => {
    const field = stepField(LOOK_NAME)?.querySelector('input')
    if (!field) throw new Error('No name field of a look')
    return field
  }
  const looksOf = (at: number) => openScenario().steps[at].looks

  it('is a group named by its heading that says "none", and with no shape or several selected holds the one button of the command, off, with why', () => {
    const group = host.querySelector('.story-looks')
    expect(group?.getAttribute('role')).toBe('group')
    expect(group?.getAttribute('aria-label')).toBe(LOOKS_AT_STEP)
    expect(line()).toBe('none')
    for (const selected of [[], ['ci', 'pr']]) {
      select(...selected)
      expect(button(LOOK_TITLE).disabled).toBe(true)
      expect(button(LOOK_TITLE).title).toBe('Select one shape first')
      expect(stepField(LOOK_NAME)).toBeUndefined()
      expect(hasButton('As drawn')).toBe(false)
    }
    // Before the first step there is no step to give a look, and no group.
    go(() => run().seekBeat(-1))
    expect(host.querySelector('.story-looks')).toBeNull()
  })

  it('with a selected id that is no shape of the drawing the tab draws, and the group says what it says with no shape selected', () => {
    for (const id of ['constructor', 'toString', '__proto__', 'hasOwnProperty', 'valueOf']) {
      select(id)
      expect(useUI.getState().selection.nodeIds, id).toEqual([id])
      expect(tab(), id).not.toBeNull()
      expect(line(), id).toBe('none')
      expect(button(LOOK_TITLE).disabled, id).toBe(true)
      expect(button(LOOK_TITLE).title, id).toBe('Select one shape first')
      expect(stepField(LOOK_NAME), id).toBeUndefined()
      expect(hasButton('As drawn'), id).toBe(false)
    }
    expect(openScenario().steps.some((step) => step.looks)).toBe(false)
    // A shape of the drawing selected after it has its hand.
    select('ci')
    expect(nameField().value).toBe('CI pipeline')
  })

  it('with one shape selected a name is kept on Enter as one undo step, the line names the shape, and "As drawn" takes the look off', () => {
    select('ci')
    expect(hasButton(LOOK_TITLE)).toBe(false)
    expect(nameField().value).toBe('CI pipeline')
    expect(nameField().maxLength).toBe(10_000)
    expect(host.querySelector(`.story-looks__hand [aria-label^="${LOOK_FILL}: "]`)).not.toBeNull()
    expect(hasButton('As drawn')).toBe(false)
    const history = undoSteps()
    focus(nameField())
    type(nameField(), 'CI: red')
    // While a name is typed nothing is written.
    expect(looksOf(1)).toBeUndefined()
    expect(undoSteps()).toBe(history)
    press('Enter')
    expect(looksOf(1)).toEqual([{ node: 'ci', label: 'CI: red' }])
    expect(undoSteps()).toBe(history + 1)
    expect(nameField().value).toBe('CI: red')
    expect(line()).toBe('from this step: CI pipeline')
    expect(doc().nodes.ci.label).toBe('CI pipeline')
    click(button('As drawn'))
    expect('looks' in openScenario().steps[1]).toBe(false)
    expect(undoSteps()).toBe(history + 2)
    expect(line()).toBe('none')
    expect(nameField().value).toBe('CI pipeline')
  })

  it('Escape drops a typed name and the field shows what stood', () => {
    select('ci')
    focus(nameField())
    type(nameField(), 'Never kept')
    press('Escape')
    expect(nameField().value).toBe('CI pipeline')
    expect(looksOf(1)).toBeUndefined()
    expect(toasts()).toEqual([])
  })

  it('a step or a shape that changes while a name is typed drops the name and says so: it reaches no other step and no other shape', () => {
    select('ci')
    focus(nameField())
    type(nameField(), 'Half a name')
    go(() => run().seekBeat(2))
    expect(toasts()).toEqual([LOOK_NOT_KEPT])
    expect(nameField().value).toBe('CI pipeline')
    go(() => useUI.setState({ toasts: [] }))
    focus(nameField())
    type(nameField(), 'Half a name')
    select('pr')
    expect(toasts()).toEqual([LOOK_NOT_KEPT])
    expect(nameField().value).toBe('Pull request')
    expect(openScenario().steps.some((step) => step.looks)).toBe(false)
  })

  describe('the state of the one selected shape', () => {
    const stateField = () => {
      const field = stepField(LOOK_STATE)?.querySelector('input')
      if (!field) throw new Error('No state field of a look')
      return field
    }
    /** The button of the list: an icon, named by its label. */
    const list = () => host.querySelector<HTMLButtonElement>(`.story-looks__hand button[aria-label="${READY_STATES_BUTTON}"]`)
    const rows = () => [...document.querySelectorAll<HTMLElement>('[role="menuitemcheckbox"]')]
    const wordOf = (row: Element) => row.querySelector('.k-menu__label')?.textContent
    /** The rows of the list of the ready states, each with whether it is ticked; the list is left closed. */
    const offered = () => {
      click(list()!)
      const said = rows().map((row) => [wordOf(row), row.getAttribute('aria-checked') === 'true'])
      click(list()!)
      return said
    }
    const choose = (word: string) => {
      click(list()!)
      click(rows().find((row) => wordOf(row) === word)!)
    }
    const hintOf = () => stepField(LOOK_STATE)?.querySelector('.k-field__hint')?.textContent

    it('stands in the hand alone: with no shape or several selected the group holds no field of a state and no list', () => {
      for (const selected of [[], ['ci', 'pr']]) {
        select(...selected)
        expect(stepField(LOOK_STATE)).toBeUndefined()
        expect(list()).toBeNull()
      }
    })

    it('shows "None" in an empty field for a shape that wears no state, and a list of "None", ticked, and the five ready states', () => {
      select('ci')
      expect([stateField().value, stateField().placeholder, stateField().maxLength]).toEqual(['', NO_STATE, STATE_MAX_LENGTH])
      expect(offered()).toEqual([[NO_STATE, true], ...READY_STATES.map((word) => [word, false])])
      expect(hasButton('As drawn')).toBe(false)
    })

    it('one press on a ready state is one undo step: the step holds it, the field shows it, its row is ticked, and the drawing is not written', () => {
      select('ci')
      const drawn = doc().nodes.ci
      const history = undoSteps()
      choose('open')
      expect(looksOf(1)).toEqual([{ node: 'ci', state: 'open' }])
      expect(undoSteps()).toBe(history + 1)
      expect(stateField().value).toBe('open')
      expect(offered()).toEqual([[NO_STATE, false], ...READY_STATES.map((word) => [word, word === 'open'])])
      expect(line()).toBe('from this step: CI pipeline')
      expect(doc().nodes.ci).toBe(drawn)
      // The row "None" takes the state of this step off again.
      choose(NO_STATE)
      expect('looks' in openScenario().steps[1]).toBe(false)
      expect(stateField().value).toBe('')
    })

    it('a word of ones own is kept on Enter as one undo step and ticks no row; Escape drops what was typed; the emptied field and the typed word None take the state off; "As drawn" does too', () => {
      select('ci')
      const history = undoSteps()
      focus(stateField())
      type(stateField(), ' In review ')
      expect(looksOf(1)).toBeUndefined()
      press('Enter')
      expect(looksOf(1)).toEqual([{ node: 'ci', state: 'In review' }])
      expect(undoSteps()).toBe(history + 1)
      expect(stateField().value).toBe('In review')
      expect(offered().filter(([, on]) => on)).toEqual([])
      focus(stateField())
      type(stateField(), 'Half a wo')
      press('Escape')
      expect(stateField().value).toBe('In review')
      expect(undoSteps()).toBe(history + 1)
      focus(stateField())
      type(stateField(), '')
      press('Enter')
      expect('looks' in openScenario().steps[1]).toBe(false)
      choose('built')
      focus(stateField())
      type(stateField(), NO_STATE.toUpperCase())
      press('Enter')
      expect('looks' in openScenario().steps[1]).toBe(false)
      expect(stateField().value).toBe('')
      choose('built')
      click(button('As drawn'))
      expect('looks' in openScenario().steps[1]).toBe(false)
      expect(hasButton('As drawn')).toBe(false)
    })

    it('says the bound under the field once the field holds as much as a state can be', () => {
      select('ci')
      expect(hintOf()).toBeUndefined()
      focus(stateField())
      type(stateField(), 'W'.repeat(STATE_MAX_LENGTH))
      expect(hintOf()).toBe(stateFull(STATE_MAX_LENGTH))
      press('Enter')
      expect(looksOf(1)).toEqual([{ node: 'ci', state: 'W'.repeat(STATE_MAX_LENGTH) }])
    })

    it('offers no row "None" for a shape that would wear a state without this step: one of the drawing, or one of an earlier step', () => {
      go(() => useDoc.getState().updateNodes(['pr'], { state: 'tested' }))
      select('pr')
      expect([stateField().value, stateField().placeholder]).toEqual(['tested', NO_STATE])
      expect(offered()).toEqual(READY_STATES.map((word) => [word, word === 'tested']))
      select('ci')
      choose('closed')
      go(() => run().seekBeat(2))
      expect(stateField().value).toBe('closed')
      expect(offered()).toEqual(READY_STATES.map((word) => [word, word === 'closed']))
      // The emptied field of the later step shows what the earlier step gives again.
      choose('open')
      expect(looksOf(2)).toEqual([{ node: 'ci', state: 'open' }])
      focus(stateField())
      type(stateField(), '')
      press('Enter')
      expect('looks' in openScenario().steps[2]).toBe(false)
      expect(stateField().value).toBe('closed')
    })

    it('a step or a shape that changes while a state is typed drops the state and says so: it reaches no other step and no other shape', () => {
      select('ci')
      focus(stateField())
      type(stateField(), 'Half a state')
      go(() => run().seekBeat(2))
      expect(toasts()).toEqual([LOOK_NOT_KEPT])
      expect(stateField().value).toBe('')
      go(() => useUI.setState({ toasts: [] }))
      focus(stateField())
      type(stateField(), 'Half a state')
      select('pr')
      expect(toasts()).toEqual([LOOK_NOT_KEPT])
      expect(stateField().value).toBe('')
      expect(openScenario().steps.some((step) => step.looks)).toBe(false)
    })

    it('follows at once a state that arrives from outside the tab, and an undo', () => {
      select('ci')
      go(() => setLook('ci', { state: 'tested' }))
      expect(stateField().value).toBe('tested')
      go(() => useDoc.getState().undo())
      expect(stateField().value).toBe('')
    })
  })

  it('names the shapes of this step first and then those that an earlier step dressed, six names in all and then how many more', () => {
    select('ci')
    go(() => setLook('ci', { name: 'CI: red' }))
    go(() => run().seekBeat(2))
    expect(line()).toBe('from earlier steps: CI pipeline')
    expect(nameField().value).toBe('CI: red')
    expect(hasButton('As drawn')).toBe(true)
    for (const node of ['ticket', 'agent', 'computers', 'gateway', 'model', 'tools']) {
      select(node)
      go(() => setLook(node, { name: 'Busy' }))
    }
    expect(line()).toBe('from this step: New ticket, Coding agent, Cloud computers, LLM gateway, Bedrock, Tools and 1 more')
    select('tools')
    click(button('As drawn'))
    expect(line()).toBe('from this step: New ticket, Coding agent, Cloud computers, LLM gateway, Bedrock; from earlier steps: CI pipeline')
  })

  it('the command puts the keyboard in the name field of the selected shape', () => {
    select('ci')
    go(() => editLook())
    expect(document.activeElement).toBe(nameField())
    expect(story().focus).toBeNull()
  })

  describe('one sentence under the names says how long a look stays', () => {
    const group = () => host.querySelector('.story-looks') as HTMLElement
    const stays = () => [...host.querySelectorAll<HTMLElement>('.story-looks__stays')]
    /** The last button of the hand: the one that takes the look off the selected shape. */
    const takesOff = () => {
      const last = [...host.querySelectorAll<HTMLButtonElement>('.story-looks__hand > button')].at(-1)
      if (!last) throw new Error('No button at the end of the hand of a look')
      return last
    }
    const keepName = (node: ID, name: string) => {
      select(node)
      focus(nameField())
      type(nameField(), name)
      press('Enter')
    }
    /** The story of the fixture with its second step holding these looks, as a file or an agent leaves them, and that step in hand. */
    const heldBySecondStep = (looks: unknown) => {
      const steps = toldSteps()
      steps[1] = { ...steps[1], looks: looks as ScenarioStep['looks'] }
      open(told(steps))
      go(() => run().seekBeat(1))
    }

    it('is not there at a step where no shape looks different, with no shape, one shape or two selected: the group holds its three parts', () => {
      for (const selected of [[], ['ci'], ['ci', 'pr']]) {
        select(...selected)
        expect(line()).toBe('none')
        expect(stays()).toEqual([])
        expect(group().children.length).toBe(3)
      }
    })

    it('stands once, directly behind the names, at the step that gives a shape a look, and says the words of the button that takes the look off', () => {
      keepName('ci', 'CI: red')
      expect(stays().length).toBe(1)
      const [sentence] = stays()
      expect(sentence.parentElement).toBe(group())
      expect(sentence.previousElementSibling?.className).toBe('story-looks__names')
      expect(group().children.length).toBe(4)
      expect(sentence.textContent).toBe(LOOK_STAYS)
      expect(said(takesOff()).length).toBeGreaterThan(0)
      expect(LOOK_STAYS).toContain(said(takesOff()))
      click(takesOff())
      expect('looks' in openScenario().steps[1]).toBe(false)
      expect(stays()).toEqual([])
    })

    it('stands at a later step while the shape wears the look, is gone at the step that puts the shape back and after it, and one undo brings it back', () => {
      keepName('ci', 'CI: red')
      go(() => run().seekBeat(2))
      select()
      expect(line()).toBe('from earlier steps: CI pipeline')
      expect(stays().length).toBe(1)
      select('ci')
      click(takesOff())
      expect(looksOf(2)).toEqual([{ node: 'ci', asDrawn: true }])
      expect(line()).toBe('from this step: CI pipeline')
      expect(stays()).toEqual([])
      go(() => run().seekBeat(3))
      expect(line()).toBe('none')
      expect(stays()).toEqual([])
      go(() => useDoc.getState().undo())
      expect(line()).toBe('from earlier steps: CI pipeline')
      expect(stays().length).toBe(1)
    })

    it('stands at a step that puts one shape back and gives another a look', () => {
      keepName('ci', 'CI: red')
      go(() => run().seekBeat(2))
      select('ci')
      click(takesOff())
      expect(stays()).toEqual([])
      keepName('pr', 'PR: open')
      expect(line()).toBe('from this step: CI pipeline, Pull request')
      expect(stays().length).toBe(1)
    })

    it('is nowhere in the tab before the first step, where there is no group', () => {
      keepName('ci', 'CI: red')
      go(() => run().seekBeat(-1))
      expect(host.querySelector('.story-looks')).toBeNull()
      expect(stays()).toEqual([])
    })

    it('adds no control: with a look worn and no shape selected the group holds one button and no field, as with none, and the sentence is words alone', () => {
      const controls = () => [group().querySelectorAll('button').length, group().querySelectorAll('input, select, textarea, a, [tabindex], [role], [title], [aria-live]').length]
      select()
      const withNone = controls()
      expect(withNone[0]).toBe(1)
      expect(group().querySelectorAll('input, select, textarea').length).toBe(0)
      keepName('ci', 'CI: red')
      select()
      expect(controls()).toEqual(withNone)
      const [sentence] = stays()
      expect(sentence.tagName).toBe('P')
      expect(sentence.getAttributeNames()).toEqual(['class'])
      expect(sentence.children.length).toBe(0)
    })

    it('follows the one rule for looks that a file holds: of a shape that left the drawing, of a shape of another diagram, and of a step whose looks are no list of looks', () => {
      const left = { node: 'left_the_drawing', label: 'Old gate' }
      const back = { node: 'left_the_drawing', asDrawn: true }
      const inner = { node: 'ci', diagram: 'no_such_diagram', label: 'Inner CI' }
      const cases: [looks: unknown, line: string, sentences: number][] = [
        [[left], 'from this step: a shape', 1],
        [[inner], 'from this step: a shape', 1],
        [[back], 'from this step: a shape', 0],
        [[left, back], 'from this step: a shape', 0],
        [[back, left], 'from this step: a shape', 1],
        [[inner, back], 'from this step: a shape, a shape', 1],
        ['looks', 'none', 0],
        [[null, 7, {}, { node: 7, label: 'No shape' }], 'none', 0],
        [{ length: 1, 0: left }, 'none', 0],
      ]
      for (const [looks, names, sentences] of cases) {
        heldBySecondStep(looks)
        const which = JSON.stringify(looks)
        expect(tab(), which).not.toBeNull()
        expect(line(), which).toBe(names)
        expect(stays().length, which).toBe(sentences)
      }
    })

    it('is one sentence of 50 letters at the most: one full stop, at its end', () => {
      expect(LOOK_STAYS.length).toBeLessThanOrEqual(50)
      expect(LOOK_STAYS.indexOf('.')).toBe(LOOK_STAYS.length - 1)
    })
  })
})

describe('a step told together with the one before it (4.6, 9.4)', () => {
  /** The told story with the caption of "Through the gateway" emptied: the engine tells it in the stop of "Asks a model". */
  beforeEach(() => {
    open(told(toldSteps().map((step) => (step.id === 's4' ? { ...step, say: '' } : step))))
  })

  it('is a row of its own under that stop, indented and with no number', () => {
    expect(run().beats).toBe(13)
    expect(rows()).toHaveLength(14)
    expect(rows().slice(2, 5).map(rowWords)).toEqual(['3 Asks a model', '· Through the gateway', '4 Runs the tests'])
    expect(rows()[3].hasAttribute('data-folded')).toBe(true)
    expect(rows()[3].classList.contains('story-steps__row--folded')).toBe(true)
    // The count of the section is the stops', as the playback bar counts them.
    expect(sectionCalled('Steps')?.querySelector('.story-count')?.textContent).toBe('13')
  })

  it('a click on it goes to its stop and takes that step in hand; the stop lists the hops of both', () => {
    click(rows()[3])
    expect(run().beat).toBe(2)
    expect(story().picked).toBe('s4')
    expect(onStage()).toEqual(['· Through the gateway'])
    expect(stepHeading()).toBe('Step 3 of 13')
    expect(titleField().value).toBe('Through the gateway')
    expect(caption().value).toBe('')
    expect(sectionCalled('Step 3 of 13')?.textContent).toContain('Told together with the step before. Type a caption to tell it by itself.')
    expect([...host.querySelectorAll('.story-moves__ends')].map((one) => one.textContent)).toEqual(['Coding agent to LLM gateway', 'LLM gateway to Bedrock'])
    expect(button(FOLD_TITLE).getAttribute('aria-pressed')).toBe('true')
    // The stop's own row takes its first step in hand again.
    click(rows()[2])
    expect(story().picked).toBeNull()
    expect(titleField().value).toBe('Asks a model')
    expect(onStage()).toEqual(['3 Asks a model'])
    expect(button(FOLD_TITLE).getAttribute('aria-pressed')).toBe('false')
  })

  it('is reached with the arrows, and Enter puts the cursor in its caption', () => {
    go(() => run().seekBeat(2))
    focus(rows()[2])
    press('ArrowDown')
    expect(run().beat).toBe(2)
    expect(story().picked).toBe('s4')
    expect(document.activeElement).toBe(rows()[3])
    press('ArrowDown')
    expect(run().beat).toBe(3)
    expect(story().picked).toBeNull()
    press('ArrowUp')
    expect(story().picked).toBe('s4')
    expect(press('Enter').defaultPrevented).toBe(true)
    expect(document.activeElement).toBe(caption())
    expect(caption().value).toBe('')
    press('Escape')
  })

  /*
   * Whether a caption is empty decides how many stops a story has (4.6), and the stops are read from the run.
   * A step's words make no run old (5.3): the run store gives its record the words as they are now and reads
   * the stops again. So these two tests ask for no run: a moment after the edit the tab shows the stops as
   * they then are.
   */
  it('pressed again, the button that tells a step with the one before writes its sentence back: a stop of its own', () => {
    click(rows()[3])
    const history = undoSteps()
    click(button(FOLD_TITLE))
    expect(openScenario().steps[3].say.trim()).not.toBe('')
    expect(undoSteps()).toBe(history + 1)
    settle()
    expect(run().beats).toBe(14)
    expect(rows().some((row) => row.hasAttribute('data-folded'))).toBe(false)
    expect(rows().slice(2, 5).map(rowWords)).toEqual(['3 Asks a model', '4 Through the gateway', '5 Runs the tests'])
    // And again: told together with the step before, under its stop.
    go(() => run().seekBeat(3))
    expect(button(FOLD_TITLE).getAttribute('aria-pressed')).toBe('false')
    click(button(FOLD_TITLE))
    expect(openScenario().steps[3].say).toBe('')
    settle()
    expect(rows()[3].hasAttribute('data-folded')).toBe(true)
  })

  it('a caption typed for it makes it a stop of its own', () => {
    click(rows()[3])
    focus(caption())
    type(caption(), 'The gateway passes the call on.')
    press('Enter')
    expect(openScenario().steps[3].say).toBe('The gateway passes the call on.')
    settle()
    expect(run().beats).toBe(14)
    expect(rows().some((row) => row.hasAttribute('data-folded'))).toBe(false)
  })

  it('Delete on it removes that step alone', () => {
    const before = titles()
    click(rows()[3])
    focus(rows()[3])
    expect(press('Delete').defaultPrevented).toBe(true)
    settle()
    expect(titles()).toEqual(before.filter((title) => title !== 'Through the gateway'))
  })
})

describe('long words at the narrowest panel', () => {
  beforeEach(() => open(told()))

  it('keeps the pencil on the line of the name’s last word; a last word too long to hold is left free to break', () => {
    const last = () => host.querySelector('.story-head__last')
    expect(host.querySelector('.story-head__name')?.textContent).toBe('Ticket to merged pull request')
    expect(last()?.textContent).toBe('request')
    expect(last()?.querySelector('.story-head__pencil')).not.toBeNull()
    go(() => useDoc.getState().updateScenario('s_told', { name: 'Told in Donaudampfschifffahrtsgesellschaft' }))
    expect(host.querySelector('.story-head__name')?.textContent).toBe('Told in Donaudampfschifffahrtsgesellschaft')
    expect(last()?.textContent).toBe('')
    expect(last()?.querySelector('.story-head__pencil')).not.toBeNull()
  })

  it('shows a title that is cut short in its row whole with the pointer on it, and says nothing twice for one that fits', () => {
    const title = rows()[0].querySelector<HTMLElement>('.story-steps__title') as HTMLElement
    const pointerOn = () => act(() => void title.dispatchEvent(new MouseEvent('pointerover', { bubbles: true })))
    pointerOn()
    expect(title.hasAttribute('title')).toBe(false)
    // As a browser reports a row whose words do not fit: a DOM without layout measures nothing.
    Object.defineProperty(title, 'scrollWidth', { configurable: true, value: 320 })
    Object.defineProperty(title, 'clientWidth', { configurable: true, value: 220 })
    pointerOn()
    expect(title.title).toBe('A ticket comes in')
    Object.defineProperty(title, 'scrollWidth', { configurable: true, value: 220 })
    pointerOn()
    expect(title.hasAttribute('title')).toBe(false)
  })
})

describe('the first words of a caption in a row of the list (9.4)', () => {
  /** The told story with its first three steps untitled: each is then called by the first words of its caption. */
  function untitled(says: readonly string[]): void {
    const steps = toldSteps().map((step, at) => (at < says.length ? { id: step.id, hops: step.hops, say: says[at] } : step))
    open(told(steps))
  }

  it('are as many whole words as the row on the stage holds at the narrowest panel, so that no row cuts what Story itself shortened', () => {
    untitled(['Reviewer agent hands the pull request to Reviewer.', 'CI is red.', 'Approved at Reviewer. The pull request goes on to Main branch.'])
    expect(rows().slice(0, 3).map(rowWords)).toEqual(['1 Reviewer agent hands the pull…', '2 CI is red.', '3 Approved at Reviewer. The…'])
    // Every row of the story: a title a person wrote stands as written; first words end at a whole word of their caption.
    const captions = openScenario().steps.map((step) => step.say)
    rows().forEach((row, at) => {
      const shown = row.querySelector('.story-steps__title')?.textContent ?? ''
      if (at >= 3) expect(shown).toBe(TITLES[at])
      else {
        expect([...shown].length).toBeLessThanOrEqual(30)
        const whole = shown.endsWith('…') ? shown.slice(0, -1) : shown
        expect(captions[at] === whole || captions[at].startsWith(`${whole} `)).toBe(true)
      }
    })
  })

  it('keep a first word that is longer than a row whole, and a title a person typed as it was typed, however long', () => {
    untitled(['Donaudampfschifffahrtsgesellschaftskapitän hands it on.', 'And then…', 'One two three four five six seven'])
    // A short caption is its own name, with the ellipsis its writer gave it; six words are the most, as `rowsOf` has it.
    expect(rows().slice(0, 3).map(rowWords)).toEqual(['1 Donaudampfschifffahrtsgesellschaftskapitän…', '2 And then…', '3 One two three four five six…'])
    const long = 'A title of eighty characters, which is a good deal more than a list row can hold'
    go(() => useDoc.getState().updateScenario('s_told', { steps: openScenario().steps.map((step, at) => (at === 0 ? { ...step, title: long } : step)) }))
    settle()
    expect(rowWords(rows()[0])).toBe(`1 ${long}`)
  })
})

describe('a scenario that is removed while the head is typed in (5.6)', () => {
  beforeEach(() => open(told()))

  const nameField = () => host.querySelector<HTMLInputElement>('.story-head__top input')
  const aboutField = () => host.querySelector<HTMLTextAreaElement>('.story-head__details textarea') as HTMLTextAreaElement

  it('its name: the field closes, a toast says so, and what was typed is written nowhere', () => {
    click(host.querySelector<HTMLButtonElement>('.story-head__rename') as HTMLButtonElement)
    type(nameField() as HTMLInputElement, 'Half typed name')
    // As an agent's `removeScenario` or an undo does it.
    go(() => useDoc.getState().removeScenario('s_told'))
    settle()
    expect(openScenario().id).not.toBe('s_told')
    expect(nameField()).toBeNull()
    expect(toasts()).toEqual(['The scenario you were writing was removed by another change.'])
    expect(openScenario().name).not.toBe('Half typed name')
    expect(own().map((one) => one.name)).not.toContain('Half typed name')
  })

  it('"What it shows" and the piece of work: the same sentence, once', () => {
    click(host.querySelector<HTMLButtonElement>('.story-head__fold') as HTMLButtonElement)
    focus(aboutField())
    type(aboutField(), 'Half typed about')
    go(() => useDoc.getState().removeScenario('s_told'))
    settle()
    expect(toasts()).toEqual(['The scenario you were writing was removed by another change.'])
    expect(openScenario().about).not.toBe('Half typed about')
    expect(own().map((one) => one.about)).not.toContain('Half typed about')
  })

  it('says nothing when nothing was being typed, and nothing when what was typed had been written', () => {
    click(host.querySelector<HTMLButtonElement>('.story-head__rename') as HTMLButtonElement)
    type(nameField() as HTMLInputElement, 'A ticket, told slowly')
    press('Enter')
    expect(openScenario().name).toBe('A ticket, told slowly')
    go(() => useDoc.getState().removeScenario('s_told'))
    settle()
    expect(toasts()).toEqual([])
  })

  it('says nothing when another scenario is taken in hand and the one typed in is still there', () => {
    click(host.querySelector<HTMLButtonElement>('.story-head__rename') as HTMLButtonElement)
    type(nameField() as HTMLInputElement, 'Half typed name')
    go(() => pickScenario('builtin:day'))
    settle()
    expect(openScenario().id).toBe('builtin:day')
    expect(own().map((one) => one.id)).toContain('s_told')
    expect(toasts()).toEqual([])
  })
})

describe('a draft whose step is gone (5.6)', () => {
  it('ends with a toast when another change removes the step, and the field shows the document and lets go of the cursor', () => {
    open(told())
    go(() => run().seekBeat(1))
    focus(caption())
    type(caption(), 'Typed while the agent rewrote the story')
    expect(story().draft?.say).toBe('Typed while the agent rewrote the story')
    // As the agent's `set_scenario` does it: the step being written is not in the story any more.
    const scenario = openScenario()
    go(() => useDoc.getState().updateScenario(scenario.id, { steps: scenario.steps.filter((step) => step.id !== 's2') }))
    settle()
    expect(story().draft).toBeNull()
    expect(toasts()).toContain('The step you were writing was removed by another change.')
    expect(document.activeElement).toBe(document.body)
    expect(says()).not.toContain('Typed while the agent rewrote the story')
    // The field holds no copy of its own: it shows the step that is on the stage now, as the document has it.
    expect(caption().value).toBe(openScenario().steps.find((step) => step.id === onStageStep())?.say ?? caption().value)
  })
})
