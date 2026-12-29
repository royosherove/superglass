// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { openScenario, pickScenario, useRun } from '../../../factory'
import { factoryDoc } from '../../../factory/engine/testkit'
import { docAsOf } from '../../../model/phases'
import type { ArchDocument, ScenarioStep } from '../../../model/types'
import { useDoc } from '../../../store/docStore'
import { startStoreSync } from '../../../store/sync'
import { useUI } from '../../../store/uiStore'
import { goToStep } from './actions'
import { STORY_DEFAULTS, useStory } from './store'
import { StoryPanel } from './StoryPanel'

/*
 * The Story tab calls each shape by the name that the stage draws at that moment, where a person reads the name:
 * the shape that the story starts at, the two ends of a step, and what the step shows, changes and lights. What
 * is written into the story has the names of the file, and so has the field that writes the name of a shape.
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
Element.prototype.scrollIntoView ??= () => {}
startStoreSync()

const LATER = 'p_later'
const NAMES: Readonly<Record<string, string>> = { 'Chat window': 'Mail slot', Helper: 'Night writer', 'Test bench': 'Second look', Shelf: 'Back yard', Filter: 'Sieve', 'Main loop': 'Long lap' }
const asLater = (text: string): string => Object.entries(NAMES).reduce((said, [file, drawn]) => said.replaceAll(file, drawn), text)

/** Chat window → Helper → Test bench and a Shelf beside them; inside Helper, Filter → Main loop. Every shape has another name in the later phase. */
function drawing(): ArchDocument {
  const doc = factoryDoc(
    [
      { id: 'chat', label: 'Chat window', role: 'source', by: 'system', makes: 'request', every: 600 },
      { id: 'helper', label: 'Helper', by: 'agent', takes: 100, inside: 'g' },
      { id: 'bench', label: 'Test bench', by: 'code', takes: 200 },
      { id: 'shelf', label: 'Shelf', role: 'none' },
    ],
    [
      { id: 'e1', from: 'chat', to: 'helper' },
      { id: 'e2', from: 'helper', to: 'bench' },
    ],
    { g: { shapes: [{ id: 'filter', label: 'Filter', by: 'code', takes: 5 }, { id: 'loop', label: 'Main loop', by: 'agent', takes: 50 }], connectors: [{ id: 'i1', from: 'filter', to: 'loop' }] } },
  )
  doc.phases = [{ id: 'p_first', name: 'First' }, { id: LATER, name: 'Later' }]
  for (const nodes of [doc.nodes, ...Object.values(doc.diagrams ?? {}).map((diagram) => diagram.nodes)]) {
    for (const shape of Object.values(nodes)) shape.later = [{ from: LATER, label: NAMES[shape.label] }]
  }
  return doc
}

/** Two steps: the first shows two shapes, gives one a look and lights a shape and a connector; the second gives the Test bench another name for as long as it is told. */
const steps = (): ScenarioStep[] => [
  { id: 's1', hops: [{ edge: 'e1' }], say: 'It asks.', shows: [{ node: 'bench' }, { node: 'shelf' }], looks: [{ node: 'shelf', state: 'failed' }], lights: [{ node: 'shelf' }, { edge: 'e2' }] },
  { id: 's2', hops: [{ edge: 'e2' }], say: 'It checks.', looks: [{ node: 'bench', label: 'Red lamp' }] },
]

let host: HTMLDivElement
let root: Root

const showPhase = (phase: string | null) =>
  act(() => useUI.getState().holdPhase(phase === null ? null : { phase, shapes: Object.keys(docAsOf(useDoc.getState().doc, phase).nodes), gone: [] }))
const line = (part: string): string => host.querySelector(part)?.textContent ?? ''
const startsAt = (): string => host.querySelector('.story-head__start')?.textContent ?? ''
/** The lines of the tab that name a shape: where it starts, the ends of the step, what it shows, changes and lights. */
const lines = (): string[] => [startsAt(), ...[...host.querySelectorAll('.story-moves__ends')].map((ends) => ends.textContent ?? ''), line('.story-shows__names'), line('.story-looks'), line('.story-lights__names')]

function open(told: ScenarioStep[]): void {
  act(() => {
    useDoc.getState().setDocument(drawing())
    pickScenario(useDoc.getState().addScenario({ name: 'A question', load: 'one', starts: [{ at: { node: 'chat' }, when: 0 }], steps: told }))
    useRun.getState().rerun()
  })
  act(() => root.render(<StoryPanel />))
}

beforeEach(() => {
  useUI.setState({ appMode: 'factory', factoryView: 'story', scenarioId: null, toasts: [], selection: { nodeIds: [], edgeIds: [] }, tool: 'select', exporting: false, presenting: false, showUI: true, sidePanel: 'view' })
  useRun.setState({ speed: 1, motion: 'beats' })
  useStory.setState({ settings: { ...STORY_DEFAULTS }, recording: false, asking: null, focus: null, draft: null })
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  showPhase(null)
})

describe('the Story tab under a phase that gives the shapes other names', () => {
  it('names where the story starts, the ends of the step and what it shows, changes and lights by the names of the phase, and turns with it', () => {
    open(steps())
    act(() => goToStep(0))
    const file = lines()
    expect(file.slice(0, 3)).toEqual(['Chat window', 'Chat window to Helper', 'Test bench, Shelf'])
    expect(file[3]).toContain('from this step: Shelf')
    expect(file[4]).toBe('Shelf, Helper to Test bench')
    showPhase(LATER)
    expect(lines()).toEqual(file.map(asLater))
    showPhase(null)
    expect(lines()).toEqual(file)
  })

  it('lists the shapes that the story can start at by those names', () => {
    open(steps())
    const listed = (): string => {
      const select = host.querySelector<HTMLElement>('.story-head__start [role="combobox"], .story-head__start[role="combobox"]')!
      act(() => select.click())
      const words = [...document.querySelectorAll('[role="listbox"] [role="option"]')].map((one) => one.textContent).sort()
      act(() => select.click())
      return words.join('\n')
    }
    const file = listed()
    expect(file).toContain('Inside Helper')
    showPhase(LATER)
    expect(listed().split('\n').sort()).toEqual(file.split('\n').map(asLater).sort())
  })

  it('names the shape whose diagram a step is in, where that diagram is not open', () => {
    open([])
    const ends = (): string => line('.story-moves__ends')
    for (let beat = 0; beat < 6 && ends() !== 'Filter to Main loop'; beat++) act(() => useRun.getState().seekBeat(beat))
    expect(ends()).toBe('Filter to Main loop')
    act(() => void useDoc.getState().exitDiagram())
    showPhase(LATER)
    const inside = useRun.getState().beat
    expect(host.querySelectorAll('.story-steps__title')[inside]?.textContent).toBe('Sieve to Long lap')
    const change = [...host.querySelectorAll('button')].find((one) => one.textContent?.includes('Change what it becomes in Design'))!
    act(() => change.click())
    expect(useUI.getState().toasts.at(-1)?.message).toBe('This connector is inside Night writer. Open the diagram inside Night writer first.')
    expect(line('.story-moves__ends')).toBe('Sieve to Long lap')
  })

  it('names the shapes so in the list of steps: a step told with the one before it, and one whose sentence Story writes', () => {
    open([{ ...steps()[0], say: '' }, { id: 's2', hops: [{ edge: 'e2' }], say: '' }])
    act(() => goToStep(0))
    const caption = (): HTMLTextAreaElement => host.querySelector<HTMLTextAreaElement>('[data-story-place="caption"]')!
    const listed = (): string[] => [...[...host.querySelectorAll('.story-steps__title')].map((title) => title.textContent ?? ''), caption().placeholder]
    const file = listed()
    expect(file.slice(0, 2)).toEqual(['A request comes in at Chat…', 'Helper to Test bench'])
    expect(file[2]).toContain('Chat window')
    showPhase(LATER)
    expect(listed()).toEqual(['A request comes in at Mail…', 'Night writer to Second look', asLater(file[2])])
    expect(caption().value).toBe('')
    showPhase(null)
    expect(listed()).toEqual(file)
  })

  it('keeps the names of the file in the sentences of a path that is not a story yet: they are written into the story', () => {
    open([])
    act(() => useRun.getState().seekBeat(0))
    const sentence = (): string => host.querySelector<HTMLTextAreaElement>('[data-story-place="caption"]')!.value
    const file = sentence()
    expect(file).toContain('Helper')
    showPhase(LATER)
    expect(sentence()).toBe(file)
    expect(host.querySelector('.story-steps__title')?.textContent).toBe('Mail slot to Night writer')
  })

  it('writes nothing: the story and the drawing are to the letter what they were', () => {
    open(steps())
    act(() => goToStep(0))
    const before = JSON.stringify([openScenario(), useDoc.getState().doc.nodes])
    showPhase(LATER)
    act(() => goToStep(1))
    act(() => goToStep(0))
    expect(JSON.stringify([openScenario(), useDoc.getState().doc.nodes])).toBe(before)
  })
})

describe('the Story tab at a step that gives a shape another name', () => {
  it('names it so from that step on, and by the name of the file at the step before', () => {
    open(steps())
    act(() => goToStep(1))
    expect(line('.story-moves__ends')).toBe('Helper to Red lamp')
    // The line about what the shapes wear says which shape it is, and no name that a step gives.
    expect(line('.story-looks')).toContain('from this step: Test bench; from earlier steps: Shelf')
    act(() => goToStep(0))
    expect(line('.story-shows__names')).toBe('Test bench, Shelf')
  })
})
