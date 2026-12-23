// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// The export dialog is another module's command: here it is enough to see that it is asked for.
const { runCommand } = vi.hoisted(() => ({ runCommand: vi.fn((_id: string): boolean => true) }))
vi.mock('../../../commands/registry', async (original) => ({
  ...(await original<typeof import('../../../commands/registry')>()),
  runCommand,
}))

import { factoryGraph, openScenario, pickScenario, useRun } from '../../../factory'
import { createDocument, createEdge, createNode } from '../../../model/defaults'
import { BUILT_IN_SCENARIOS, DEFAULT_FACTORY_DOC, DEFAULT_NODE_FACTORY, isTour } from '../../../model/factory'
import type { ArchDocument, ID, Scenario, ScenarioStep } from '../../../model/types'
import { bridge } from '../../../scene/bridge'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { can, copyStory, exportStory, goToStep, goToSteps, pickStep, whyNot } from './actions'
import { storyCommands } from './commands'
import { runBeats, STORY_DEFAULTS, useStory } from './store'
import { StoryPanel } from './StoryPanel'
import { enter, leave } from './telling'

/**
 * A tour over shapes that stay out of a run: a story of captions that each stand at a shape, on a drawing in
 * which no shape takes work. It has captions to tell, so its list of steps steps it and the commands of the
 * list, of the last step, of the copy and of the export work on it. A drawing with nothing to tell keeps its
 * reason.
 */

const NOTHING_TO_TELL = 'Draw a factory first: there is nothing to tell yet'
const LIST = 'steps'
const LAST = 'end'
const COPY = 'copy'
const EXPORT = 'export'
const FOUR = [LIST, LAST, COPY, EXPORT]

const CAPTIONS = ['The tide table hangs by the door.', 'The lamp is lit at dusk.', 'The log is signed before the watch ends.']

const caption = (id: ID, at: ID | null, say: string): ScenarioStep => ({ id, hops: [], say, ...(at === null ? {} : { at: { node: at } }) })

function story(input: Partial<Scenario>): Scenario {
  return { ...BUILT_IN_SCENARIOS[0], id: 'harbour_walk', name: 'A walk round the harbour office', about: '', starts: [], steps: [], changes: [], ...input }
}

const TOUR = story({ steps: [caption('tide', 'tide_table', CAPTIONS[0]), caption('lamp', 'lamp', CAPTIONS[1]), caption('log', 'log_book', CAPTIONS[2])] })

function tells(drawing: ArchDocument, scenarios: Scenario[]): ArchDocument {
  drawing.factory = { scenarios, kinds: [], office: DEFAULT_FACTORY_DOC.office, kept: [] }
  return drawing
}

/** Three notes and two connectors: no shape of it takes part in a run. */
function harbourOffice(scenarios: Scenario[] = [TOUR]): ArchDocument {
  const drawing = createDocument('Harbour office')
  const layerId = drawing.groundLayerId
  const notes: Array<[ID, string]> = [['tide_table', 'Tide table'], ['lamp', 'Lamp'], ['log_book', 'Log book']]
  notes.forEach(([id, label], at) => {
    drawing.nodes[id] = createNode({ id, kind: 'note', label, layerId, x: at * 400, z: 0 })
  })
  drawing.edges.to_lamp = createEdge({ id: 'to_lamp', source: 'tide_table', target: 'lamp' })
  drawing.edges.to_log = createEdge({ id: 'to_log', source: 'lamp', target: 'log_book' })
  return tells(drawing, scenarios)
}

/** The same office with a desk where work comes in: a drawing that has a way in for work. */
function officeWithDesk(): ArchDocument {
  const drawing = harbourOffice()
  const desk = createNode({ id: 'desk', kind: 'roundedBox', label: 'Desk', layerId: drawing.groundLayerId, x: 0, z: 400 })
  desk.factory = { ...DEFAULT_NODE_FACTORY, role: 'source', by: 'system', makes: 'task', every: 600 }
  drawing.nodes.desk = desk
  return drawing
}

let host: HTMLDivElement
let root: Root

const rows = () => [...host.querySelectorAll<HTMLElement>('.story-steps__list [role="option"]')]
const heading = () => host.querySelector('.story-step .k-section__title')?.textContent
const toasts = () => useUI.getState().toasts.map((toast) => toast.message)
const run = () => useRun.getState()

/** The drawing on the stage in the Story tab, its run worked out, with this scenario of it in hand (the built-in one where none is named). */
function open(drawing: ArchDocument, scenarioId?: ID, worked = true): void {
  act(() => {
    useDoc.getState().setDocument(drawing)
    if (scenarioId !== undefined) pickScenario(scenarioId)
    if (worked) useRun.getState().rerun()
    enter()
  })
  act(() => root.render(<StoryPanel />))
}

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  runCommand.mockClear()
  useUI.setState({ appMode: 'factory', factoryView: 'story', scenarioId: null, toasts: [], selection: { nodeIds: [], edgeIds: [] }, exporting: false, showUI: true, sidePanel: 'view' })
  useRun.getState().wantPart('lead')
  useStory.setState({ settings: { ...STORY_DEFAULTS }, recording: false, asking: null, route: false, angle: null, picked: null, focus: null, draft: null })
  bridge.camera = null
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => {
    leave()
    root.unmount()
  })
  host.remove()
  vi.unstubAllGlobals()
})

describe('a tour over shapes that stay out of a run', () => {
  it('is made of three captions at three notes, on a drawing where no shape takes work', () => {
    open(harbourOffice(), TOUR.id)
    expect(isTour(openScenario())).toBe(true)
    expect(factoryGraph().entries).toHaveLength(0)
    expect([...factoryGraph().stations.values()].filter((station) => station.role !== 'none')).toEqual([])
    expect(Object.keys(useDoc.getState().doc.edges)).toHaveLength(2)
  })

  it('goes to the step of each row of the list that is pressed: the heading counts it and its caption is on the stage', () => {
    open(harbourOffice(), TOUR.id)
    expect(rows()).toHaveLength(3)
    const said: string[] = []
    for (const at of [0, 1, 2, 0]) {
      act(() => rows()[at].click())
      said.push(`${heading()}: ${run().caption?.text}`)
      expect(rows()[at].getAttribute('aria-selected'), `row ${at + 1}`).toBe('true')
    }
    expect(said).toEqual([`Step 1 of 3: ${CAPTIONS[0]}`, `Step 2 of 3: ${CAPTIONS[1]}`, `Step 3 of 3: ${CAPTIONS[2]}`, `Step 1 of 3: ${CAPTIONS[0]}`])
    expect(toasts()).toEqual([])
  })

  it('goes to a step by its number and by its name', () => {
    open(harbourOffice(), TOUR.id)
    act(() => goToStep(1))
    expect(run().caption?.text).toBe(CAPTIONS[1])
    act(() => pickStep('log'))
    expect(run().caption?.text).toBe(CAPTIONS[2])
  })

  it('has its four commands: none of them says that there is nothing to tell', () => {
    open(harbourOffice(), TOUR.id)
    expect(FOUR.map((command) => whyNot(command))).toEqual([undefined, undefined, undefined, undefined])
    expect(whyNot('nameWork')).toBe('A tour has no lead: nothing travels in it')
  })

  it('before its run is worked out, the list and the last step ask for the run: one line of the list of commands, a capital first, no full stop', () => {
    open(harbourOffice(), TOUR.id, false)
    expect(run().run).toBeNull()
    const asked = [whyNot(LIST), whyNot(LAST)]
    expect(asked[0]).toBe(asked[1])
    expect(asked[0]).not.toBe(NOTHING_TO_TELL)
    expect(asked[0]).toMatch(/^[A-Z].*[^.]$/)
    expect(asked[0]?.length).toBeLessThanOrEqual(80)
    expect([whyNot(COPY), whyNot(EXPORT)]).toEqual([undefined, undefined])
    act(() => pickStep('lamp'))
    expect(run().caption?.text).toBe(CAPTIONS[1])
    expect(FOUR.filter((command) => !can(command))).toEqual([])
  })

  it('goes to its list of steps: the keyboard is asked into the list', () => {
    open(harbourOffice(), TOUR.id)
    act(() => goToSteps())
    expect(toasts()).toEqual([])
    expect(host.querySelector('.story-steps__list')?.contains(document.activeElement)).toBe(true)
  })

  it('goes to its last step by the command of the view', () => {
    open(harbourOffice(), TOUR.id)
    const last = storyCommands().find((command) => command.id === 'story.end')
    act(() => void last?.run())
    expect(heading()).toBe('Step 3 of 3')
    expect(run().caption?.text).toBe(CAPTIONS[2])
  })

  it('is copied as text: three numbered steps on the clipboard', async () => {
    const writeText = vi.fn(async (_text: string) => {})
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    open(harbourOffice(), TOUR.id)
    await act(() => copyStory())
    expect(writeText).toHaveBeenCalledTimes(1)
    const [text] = writeText.mock.calls[0]
    for (const said of CAPTIONS) expect(text).toContain(said)
    expect(toasts()).toEqual(['The story is on the clipboard as text: 3 steps.'])
  })

  it('opens the export dialog', () => {
    open(harbourOffice(), TOUR.id)
    exportStory()
    expect(runCommand.mock.calls).toEqual([['file.export']])
    expect(toasts()).toEqual([])
  })
})

describe('what a tour does not turn', () => {
  it('the same drawing with the built-in scenario in hand has nothing to tell', () => {
    open(harbourOffice([]))
    expect(isTour(openScenario())).toBe(false)
    expect(FOUR.map((command) => whyNot(command))).toEqual([NOTHING_TO_TELL, NOTHING_TO_TELL, NOTHING_TO_TELL, NOTHING_TO_TELL])
    expect(whyNot('nameWork')).toBe(NOTHING_TO_TELL)
  })

  it('the same drawing with a scenario of its own that lists a start has nothing to tell, with captions and without', () => {
    const starts: Scenario['starts'] = [{ at: { node: 'tide_table' }, when: 0 }]
    const listed = story({ id: 'first_boat', name: 'The first boat', starts })
    const captioned = story({ id: 'first_boat_told', name: 'The first boat, told', starts, steps: TOUR.steps })
    open(harbourOffice([listed, captioned]), listed.id)
    expect(openScenario().id).toBe(listed.id)
    expect(FOUR.map((command) => whyNot(command))).toEqual([NOTHING_TO_TELL, NOTHING_TO_TELL, NOTHING_TO_TELL, NOTHING_TO_TELL])
    expect(whyNot('nameWork')).toBe(NOTHING_TO_TELL)
    act(() => {
      pickScenario(captioned.id)
      useRun.getState().rerun()
    })
    expect(isTour(openScenario())).toBe(false)
    expect([COPY, EXPORT, 'nameWork'].map((command) => whyNot(command))).toEqual([NOTHING_TO_TELL, NOTHING_TO_TELL, NOTHING_TO_TELL])
  })

  it('a drawing with no shape and a tour whose steps name no shape: nothing throws and the playhead stays within its steps', () => {
    const bare = story({ id: 'bare_walk', name: 'Two sentences', steps: [caption('one', null, 'A first sentence.'), caption('two', null, 'A second sentence.')] })
    open(tells(createDocument('Nothing drawn'), [bare]), bare.id)
    expect(isTour(openScenario())).toBe(true)
    expect(runBeats()).toHaveLength(2)
    for (const at of [0, 1, 2, 7, -1]) {
      expect(() => act(() => goToStep(at)), `step ${at}`).not.toThrow()
      expect(run().beat).toBeLessThan(runBeats().length)
      expect(run().beat).toBeGreaterThanOrEqual(-1)
    }
    expect(() => act(() => pickStep('nowhere'))).not.toThrow()
    expect(toasts()).toEqual([])
  })

  it('a tour one of whose steps stands at a shape that the drawing no longer holds steps past it', () => {
    const drawing = harbourOffice()
    delete drawing.nodes.lamp
    delete drawing.edges.to_lamp
    delete drawing.edges.to_log
    open(drawing, TOUR.id)
    const said: Array<string | undefined> = []
    for (const at of [0, 1, 2]) {
      expect(() => act(() => rows()[at].click()), `row ${at + 1}`).not.toThrow()
      said.push(run().caption?.text)
    }
    expect(said).toEqual(CAPTIONS)
    expect(heading()).toBe('Step 3 of 3')
  })

  it('a tour on a drawing that has a way in for work steps as it did', () => {
    open(officeWithDesk(), TOUR.id)
    expect(factoryGraph().entries.length).toBeGreaterThan(0)
    const said: string[] = []
    for (const at of [0, 1, 2]) {
      act(() => rows()[at].click())
      said.push(`${heading()}: ${run().caption?.text}`)
    }
    expect(said).toEqual([`Step 1 of 3: ${CAPTIONS[0]}`, `Step 2 of 3: ${CAPTIONS[1]}`, `Step 3 of 3: ${CAPTIONS[2]}`])
    expect(FOUR.filter((command) => !can(command))).toEqual([])
  })
})
