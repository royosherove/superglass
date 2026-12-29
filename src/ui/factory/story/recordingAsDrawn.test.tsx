// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { openScenario, pickScenario, useRun } from '../../../factory'
import { factoryDoc } from '../../../factory/engine/testkit'
import type { ConnectorSpec, ShapeSpec } from '../../../factory/engine/testkit'
import { docAsOf } from '../../../model/phases'
import type { ArchDocument, ID, ScenarioStep, StepLook } from '../../../model/types'
import { useDoc } from '../../../store/docStore'
import { startStoreSync } from '../../../store/sync'
import { useUI } from '../../../store/uiStore'
import { goToStep, record } from './actions'
import { clicked, waysNow } from './recording'
import { RecordingCard } from './RecordingCard'
import { STORY_DEFAULTS, useStory } from './store'

/*
 * While a story is recorded, what is said beside the stage calls each shape by the name that the stage draws at
 * that moment: the name of the file, the one that a step of the story gives it, or the one that the phase shown
 * gives it. What is written into the story is written as it is with neither.
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
startStoreSync()

const LATER = 'p_later'

/**
 *   start > check > pack > ship > a1 > … > a6     the line; check > pack twice, on passed and on changed
 *   check > left > meet, check > right > meet     two chains just as short
 *   island                                        nothing leads there
 */
const SHAPES: ShapeSpec[] = [
  { id: 'start', role: 'source', by: 'system', makes: 'request', label: 'Start' },
  { id: 'check', by: 'code', takes: 5, outcomes: { passed: 0.9, changed: 0.1 }, label: 'Check' },
  { id: 'pack', by: 'code', takes: 5, label: 'Pack' },
  { id: 'ship', by: 'code', takes: 5, label: 'Ship' },
  { id: 'left', by: 'code', takes: 1, label: 'Left' },
  { id: 'right', by: 'code', takes: 1, label: 'Right' },
  { id: 'meet', by: 'code', takes: 1, label: 'Meet' },
  ...[1, 2, 3, 4, 5, 6].map((n): ShapeSpec => ({ id: `a${n}`, by: 'code', takes: 1, label: `After ${n}` })),
  { id: 'island', by: 'code', takes: 1, label: 'Island' },
  { id: 'sign', role: 'none', label: 'Sign' },
]
const CONNECTORS: ConnectorSpec[] = [
  { id: 'e1', from: 'start', to: 'check' },
  { id: 'e2', from: 'check', to: 'pack', on: 'passed' },
  { id: 'e3', from: 'check', to: 'pack', on: 'changed' },
  { id: 'e4', from: 'pack', to: 'ship' },
  { id: 'l1', from: 'check', to: 'left' },
  { id: 'l2', from: 'left', to: 'meet' },
  { id: 'r1', from: 'check', to: 'right' },
  { id: 'r2', from: 'right', to: 'meet' },
  { id: 'g0', from: 'ship', to: 'a1' },
  ...[1, 2, 3, 4, 5].map((n): ConnectorSpec => ({ id: `g${n}`, from: `a${n}`, to: `a${n + 1}` })),
]

/** The name that the later phase gives each shape: "Check" is "New check" there. */
const later = (label: string): string => `New ${label.toLowerCase()}`

let host: HTMLDivElement
let root: Root

const text = (id: string) => host.querySelector(`[data-testid="${id}"]`)?.textContent ?? ''
const question = () => host.querySelector('[data-testid="recording-ask"] .story-recording__say')?.textContent
const toasts = () => useUI.getState().toasts.map((toast) => toast.message)
const click = (target: ID) => act(() => clicked(target in useDoc.getState().doc.nodes ? { node: target } : { edge: target }))
const step = (edge: ID, looks?: StepLook[]): ScenarioStep => ({ id: `s_${edge}`, hops: [{ edge }], say: edge, ...(looks ? { looks } : {}) })

const showPhase = (phase: string | null) =>
  act(() => useUI.getState().holdPhase(phase === null ? null : { phase, shapes: Object.keys(docAsOf(useDoc.getState().doc, phase).nodes), gone: [] }))

/** The drawing on the stage with Record on at the last of these steps, and the card under it. `renames`: every shape has another name in the later phase. */
function recordAt(steps: ScenarioStep[], renames = true): void {
  const doc: ArchDocument = factoryDoc(SHAPES, CONNECTORS)
  doc.phases = [{ id: 'p_first', name: 'First' }, { id: LATER, name: 'Later' }]
  if (renames) for (const shape of Object.values(doc.nodes)) shape.later = [{ from: LATER, label: later(shape.label) }]
  act(() => {
    useDoc.getState().setDocument(doc)
    pickScenario(useDoc.getState().addScenario({ name: 'A story', load: 'one', starts: [{ at: { node: 'start' }, when: 0 }], steps }))
    useRun.getState().rerun()
    record(true)
    goToStep(steps.length - 1)
  })
  act(() => root.render(<RecordingCard />))
}

beforeEach(() => {
  useUI.setState({ appMode: 'factory', factoryView: 'story', scenarioId: null, toasts: [], selection: { nodeIds: [], edgeIds: [] }, tool: 'select', exporting: false, presenting: false, showUI: true, sidePanel: 'design' })
  useRun.setState({ speed: 1, motion: 'beats' })
  useStory.setState({ settings: { ...STORY_DEFAULTS }, recording: false, asking: null, focus: null, draft: null })
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => {
    record(false)
    root.unmount()
  })
  host.remove()
  showPhase(null)
})

describe('the recording part of the card, under a phase that gives the shapes other names', () => {
  it('says where the story starts and the ways on by the names of the phase, and turns with it', () => {
    recordAt([])
    expect(text('recording-instruction')).toBe('Starts at Start. Click the shape the work goes to next.')
    showPhase(LATER)
    expect(text('recording-instruction')).toBe('Starts at New start. Click the shape the work goes to next.')
    expect(waysNow().ways.map((way) => way.label)).toEqual(['New check'])
    expect(host.textContent).not.toContain('Check')
    showPhase(null)
    expect(text('recording-instruction')).toBe('Starts at Start. Click the shape the work goes to next.')
    expect(host.textContent).toContain('Check')
  })

  it('says why a click added nothing by the names of the phase, and says it anew where the phase is changed', () => {
    recordAt([step('e1')])
    showPhase(LATER)
    click('e4')
    expect(text('recording-note')).toBe('The work is at New check. This connector starts at New pack.')
    showPhase(null)
    expect(text('recording-note')).toBe('The work is at Check. This connector starts at Pack.')
    click('sign')
    showPhase(LATER)
    expect(text('recording-note')).toBe('New sign takes no part in a run, so the work cannot go there.')
  })

  it('asks by the names of the phase whether to connect two shapes, and turns with it', () => {
    recordAt([step('e1')])
    click('island')
    expect(question()).toBe('No connector leads from Check to Island.')
    showPhase(LATER)
    expect(question()).toBe('No connector leads from New check to New island.')
  })

  it('asks by the names of the phase about a long way and about several ways, the one that asks and its choices alike', () => {
    recordAt([])
    showPhase(LATER)
    click('a6')
    expect(question()).toBe('New after 6 is 9 steps away, through New check, New pack and 6 more.')
    showPhase(null)
    expect(question()).toBe('After 6 is 9 steps away, through Check, Pack and 6 more.')
    recordAt([step('e1')])
    click('pack')
    showPhase(LATER)
    const choices = [...host.querySelectorAll('[data-testid="recording-ask"] [role="option"], [data-testid="recording-ask"] li')].map((one) => one.textContent ?? '')
    expect(choices.filter((one) => /^New pack, on /.test(one)).length).toBeGreaterThan(0)
    expect(choices.some((one) => /^Pack\b/.test(one))).toBe(false)
  })

  it('says by the names of the phase what several steps went through, and the other way that is as short', () => {
    recordAt([step('e1')])
    showPhase(LATER)
    click('meet')
    expect(toasts()).toEqual(['Added 2 steps, through New left. Another way, just as short, goes through New right.'])
  })
})

describe('the recording part of the card, at a step that gives a shape another name', () => {
  it('says that name from that step on, and the name of the file before it', () => {
    recordAt([step('e1', [{ node: 'check', label: 'Second\nlook' }])], false)
    click('e4')
    expect(text('recording-note')).toBe('The work is at Second look. This connector starts at Pack.')
    act(() => goToStep(-1))
    expect(waysNow().ways.map((way) => way.label)).toEqual(['Check'])
    expect(host.textContent).not.toContain('Second look')
  })

  it('says it over the name of the phase that is shown', () => {
    recordAt([step('e1', [{ node: 'check', label: 'Second look' }])])
    showPhase(LATER)
    click('island')
    expect(question()).toBe('No connector leads from Second look to New island.')
  })
})

describe('what is recorded', () => {
  /** The steps that the same clicks record, with this phase shown, without the ids that are made anew each time. */
  const recorded = (phase: string | null, looks?: StepLook[]) => {
    recordAt([step('e1', looks)])
    showPhase(phase)
    for (const target of ['e2', 'ship', 'ship']) click(target)
    return openScenario().steps.map(({ id: _id, ...kept }) => kept)
  }

  it('is written word for word as it is with no phase shown: the captions, the connectors and what a caption points at', () => {
    const plain = recorded(null)
    expect(plain.map((one) => one.hops.map((hop) => hop.edge).join())).toEqual(['e1', 'e2', 'e4', ''])
    expect(plain[2].say).toMatch(/\bPack\b.*\bShip\b/)
    expect(recorded(LATER)).toEqual(plain)
  })

  it('names a shape in a caption by a step’s own name for it, whichever phase is shown', () => {
    const looks = [{ node: 'pack', label: 'Second look' }]
    const plain = recorded(null, looks)
    expect(plain[2].say).toMatch(/Second look/)
    expect(recorded(LATER, looks)).toEqual(plain)
  })
})
