// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { shortcutLabel } from '../../../commands/registry'
import { openScenario, pickScenario, useRun } from '../../../factory'
import { factoryOf } from '../../../model/factory'
import type { ArchDocument, Scenario } from '../../../model/types'
import { loadSample, SAMPLES } from '../../../samples'
import { bridge } from '../../../scene/bridge'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { deleteStep } from './actions'
import { runBeats, STORY_DEFAULTS, useStory } from './store'
import { StoryPanel } from './StoryPanel'
import { enter, leave } from './telling'

/**
 * Nothing that works is taken out: every story an example ships with opens in the Story tab and tells as it
 * is stored. For each scenario with steps of every listed example: drawing the tab and stepping from the start
 * to the end writes nothing to the document, the list shows one numbered row for each stop and one row under
 * it for each step told together with the step before, and each stored caption is the one put on the stage.
 *
 * The examples are read as they ship, so a new example with a story is held by this test the day it is listed.
 */

vi.setConfig({ testTimeout: 120_000 })

interface Stored {
  sample: string
  doc: ArchDocument
  scenario: Scenario
}

/** Every scenario with steps of every listed example. */
const STORED: Stored[] = SAMPLES.flatMap((sample) => {
  const doc = loadSample(sample.id)
  if (!doc) return []
  return factoryOf(doc)
    .scenarios.filter((scenario) => scenario.steps.length > 0)
    .map((scenario) => ({ sample: sample.name, doc, scenario }))
})

let host: HTMLDivElement
let root: Root

const rows = () => [...host.querySelectorAll<HTMLElement>('.story-steps__list [role="option"]')]
const numbered = () => rows().filter((row) => !row.hasAttribute('data-folded'))

/** The story on the stage at its start, in the Story tab, its run worked out. */
function tell({ doc, scenario }: Stored): void {
  act(() => {
    useDoc.getState().setDocument(doc)
    pickScenario(scenario.id)
    useRun.getState().rerun()
    enter()
  })
  act(() => root.render(<StoryPanel />))
}

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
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
})

describe('every stored story of every example opens and tells as it is stored', () => {
  it('finds the stories the examples ship with', () => {
    expect(STORED.length).toBeGreaterThanOrEqual(6)
    expect(STORED.some((one) => one.scenario.steps.every((step) => step.hops.length === 0))).toBe(true)
  })

  it.each(STORED.map((one) => [`${one.sample}: ${one.scenario.name}`, one] as const))('%s', (_name, shipped) => {
    const { scenario } = shipped
    tell(shipped)
    const before = useDoc.getState().doc
    const stored = openScenario()
    expect(stored.steps).toEqual(scenario.steps)

    // One numbered row for each stop, and under it one for each step told together with the step before.
    const beats = runBeats()
    expect(beats.length).toBeGreaterThan(0)
    expect(numbered()).toHaveLength(beats.length)
    expect(rows()).toHaveLength(scenario.steps.length)
    expect(beats.flatMap((beat) => beat.steps)).toEqual(scenario.steps.map((step) => step.id))
    expect(host.querySelector('.story-steps .story-count')?.textContent).toBe(String(beats.length))

    // From the start to the end: each stop puts its stored caption on the stage and in the box "Caption".
    expect(useRun.getState().beat).toBe(-1)
    beats.forEach((beat, at) => {
      act(() => useRun.getState().seekBeat(at))
      const step = scenario.steps.find((one) => one.id === beat.steps[0])
      expect(step?.say.trim()).not.toBe('')
      expect(useRun.getState().caption?.text, `step ${at + 1}`).toBe(step?.say)
      expect(host.querySelector<HTMLTextAreaElement>('.story-step textarea')?.value, `step ${at + 1}`).toBe(step?.say)
      expect(numbered()[at].getAttribute('aria-selected')).toBe('true')
    })

    // Nothing was written: the document is the very one that was opened, with nothing to undo.
    expect(useDoc.getState().doc).toBe(before)
    expect(useDoc.getState().past).toHaveLength(0)
    expect(openScenario().steps).toEqual(scenario.steps)
    expect(useUI.getState().toasts).toEqual([])
  })
})

describe('a delete names the number its row wears, on every row of every stored story', () => {
  it.each(STORED.map((one) => [`${one.sample}: ${one.scenario.name}`, one] as const))('%s', (_name, stored) => {
    tell(stored)
    let stop = ''
    for (let at = 0; at < stored.scenario.steps.length; at++) {
      const row = rows()[at]
      // A step told with the one before it has a row with no number: it is told at its stop, whose number it goes by.
      stop = row.querySelector('.story-steps__number')?.textContent ?? stop
      act(() => row.click())
      expect(host.querySelector('.story-step .k-section__title')?.textContent, `row ${at + 1}`).toBe(`Step ${stop} of ${numbered().length}`)
      act(() => deleteStep())
      expect(useUI.getState().toasts.map((toast) => toast.message), `row ${at + 1}`).toEqual([`Deleted step ${stop}. ${shortcutLabel('edit.undo') ?? 'Undo'} brings it back.`])
      act(() => {
        useDoc.getState().undo()
        useRun.getState().rerun()
        useUI.setState({ toasts: [] })
      })
      expect(openScenario().steps, `row ${at + 1}`).toEqual(stored.scenario.steps)
    }
    // The examples hold rows of both kinds: some stop's number is lower than its step's place.
    expect(rows()).toHaveLength(stored.scenario.steps.length)
  })

  it('has rows told with the step before them among the examples', () => {
    expect(STORED.some((one) => one.scenario.steps.length > 1 && one.scenario.steps.some((step, at) => at > 0 && step.say.trim() === ''))).toBe(true)
  })
})
