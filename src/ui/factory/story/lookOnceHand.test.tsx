// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { applyOps } from '../../../api/ops'
import { openScenario, pickScenario, useRun } from '../../../factory'
import { createDocument } from '../../../model/defaults'
import { factoryOf } from '../../../model/factory'
import type { ArchDocument, ID, ScenarioStep } from '../../../model/types'
import { bridge } from '../../../scene/bridge'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { lookAtStep, lookForThisStep, setLook, setRecorder } from './actions'
import { STORY_DEFAULTS, useStory } from './store'
import { StoryPanel } from './StoryPanel'
import { LOOK_FILL, LOOK_FILL_ONCE, LOOK_NAME, LOOK_NAME_ONCE, LOOK_ONCE, LOOK_STATE, LOOK_STATE_ONCE } from './storyWords'

/**
 * The tick "This step only" in the hand of a look of the Story tab, with the real stores and the real engine in
 * a DOM without layout: where it stands, what it writes into the step, what the hand then says, and what the
 * shape wears at the next step. A print shop of four shapes with a story of three steps.
 */

vi.setConfig({ testTimeout: 60_000 })

function printShop(): ArchDocument {
  return structuredClone(
    applyOps(createDocument('Print shop'), [
      { op: 'addShape', label: 'Paper', id: 'paper' },
      { op: 'addShape', label: 'Press', id: 'press' },
      { op: 'addShape', label: 'Cutter', id: 'cutter' },
      { op: 'addShape', label: 'Folder', id: 'folder' },
      { op: 'connect', from: 'paper', to: 'press', id: 'feed' },
      { op: 'connect', from: 'press', to: 'cutter', id: 'trim' },
      { op: 'connect', from: 'cutter', to: 'folder', id: 'crease' },
      {
        op: 'setScenario',
        scenario: 'A print run',
        steps: [
          { hop: 'Paper -> Press', say: 'A sheet is fed.' },
          { hop: 'Press -> Cutter', say: 'The sheet is cut.' },
          { hop: 'Cutter -> Folder', say: 'The sheet is folded.' },
        ],
      },
    ]).doc,
  )
}

let host: HTMLDivElement
let root: Root

const run = () => useRun.getState()
const undoSteps = () => useDoc.getState().past.length
const go = (change: () => void) => act(change)
const select = (...nodeIds: ID[]) => go(() => useUI.getState().select({ nodeIds, edgeIds: [] }))
const looksOf = (at: number): ScenarioStep['looks'] => openScenario().steps[at].looks
const group = () => host.querySelector('.story-looks') as HTMLElement
const hand = () => host.querySelector<HTMLElement>('.story-looks__hand')
const tick = () => hand()?.querySelector<HTMLInputElement>('input[type="checkbox"]') ?? null
/** The words over the name and the state of the hand, and what the colour of the hand is called. */
const labels = () => [...[...(hand()?.querySelectorAll('.k-field__label') ?? [])].map((one) => one.textContent), hand()?.querySelector('[aria-label^="Fill"]')?.getAttribute('aria-label')?.split(':')[0]]
const sentence = () => host.querySelectorAll('.story-looks__stays').length
const click = (el: HTMLElement) =>
  act(() => {
    el.click()
    vi.advanceTimersByTime(0)
  })
/** The step at that place in hand with that shape selected. */
const at = (place: number, ...nodeIds: ID[]) => {
  go(() => run().seekBeat(place))
  select(...nodeIds)
}

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  vi.useFakeTimers()
  useUI.setState({ appMode: 'factory', factoryView: 'story', scenarioId: null, toasts: [], selection: { nodeIds: [], edgeIds: [] }, exporting: false, showUI: true, sidePanel: 'view', panels: { layers: true, inspector: true } })
  useRun.setState({ speed: 1, motion: 'beats', lightBeats: true })
  useRun.getState().wantPart('lead')
  useStory.setState({ settings: { ...STORY_DEFAULTS }, recording: false, asking: null, route: false, angle: null, picked: null, focus: null, draft: null, opening: null })
  setRecorder(null)
  bridge.camera = null
  Element.prototype.scrollIntoView = () => undefined
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  const doc = printShop()
  act(() => {
    useDoc.getState().setDocument(doc)
    pickScenario(factoryOf(doc).scenarios[0].id)
  })
  act(() => useRun.getState().rerun())
  act(() => root.render(<StoryPanel />))
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  Reflect.deleteProperty(Element.prototype, 'scrollIntoView')
  vi.useRealTimers()
})

describe('the tick "This step only" in the hand of a look', () => {
  it('is not there with no shape, with two shapes, and at a step that gives the selected shape no look: the group holds what it held', () => {
    at(1)
    expect(tick()).toBeNull()
    expect(group().children.length).toBe(3)
    expect(group().querySelectorAll('button, input').length).toBe(1)
    at(1, 'press', 'cutter')
    expect(tick()).toBeNull()
    expect(group().querySelectorAll('button, input').length).toBe(1)
    at(1, 'press')
    expect(hand()).not.toBeNull()
    expect(tick()).toBeNull()
    expect(lookForThisStep('press')).toBeUndefined()
    expect(labels()).toEqual([LOOK_NAME, LOOK_STATE, LOOK_FILL])
  })

  it('is not there at a later step where the shape wears the look of an earlier step, nor where the step says as drawn', () => {
    at(0, 'press')
    go(() => setLook('press', { name: 'Press: warm' }))
    expect(tick()).not.toBeNull()
    at(1, 'press')
    expect(lookAtStep('press')?.name).toBe('Press: warm')
    expect(tick()).toBeNull()
    go(() => setLook('press', { asDrawn: true }))
    expect(looksOf(1)).toEqual([{ node: 'press', asDrawn: true }])
    expect(tick()).toBeNull()
  })

  it('stands, off, once a name is given at the step, before the button that takes the look off, under its three words', () => {
    at(1, 'press')
    go(() => setLook('press', { name: 'Press: jammed' }))
    const box = tick()
    expect(box?.checked).toBe(false)
    expect(box?.closest('label')?.textContent).toBe(LOOK_ONCE)
    const last = [...(hand()?.children ?? [])].at(-1)
    expect(last?.tagName).toBe('BUTTON')
    expect(last?.previousElementSibling).toBe(box?.closest('label'))
    expect(group().children.length).toBe(4)
  })

  it('ticked, the step holds the look with the word, the hand says "at this step", and at the next step the shape is as before', () => {
    at(1, 'press')
    go(() => setLook('press', { name: 'Press: jammed' }))
    const history = undoSteps()
    click(tick() as HTMLInputElement)
    expect(looksOf(1)).toEqual([{ node: 'press', label: 'Press: jammed', forThisStep: true }])
    expect(Object.keys(looksOf(1)?.[0] ?? {})).toEqual(['node', 'label', 'forThisStep'])
    expect(undoSteps()).toBe(history + 1)
    expect(tick()?.checked).toBe(true)
    expect(labels()).toEqual([LOOK_NAME_ONCE, LOOK_STATE_ONCE, LOOK_FILL_ONCE])
    expect(lookAtStep('press')).toMatchObject({ name: 'Press: jammed', worn: true })
    // The only look of the story holds at its step alone: nothing stays, and the sentence that says how long a look stays is not there.
    expect(sentence()).toBe(0)
    at(2, 'press')
    expect(lookAtStep('press')).toMatchObject({ name: 'Press', worn: false })
    expect(tick()).toBeNull()
    expect(labels()).toEqual([LOOK_NAME, LOOK_STATE, LOOK_FILL])
    at(0, 'press')
    expect(lookAtStep('press')).toMatchObject({ name: 'Press', worn: false })
  })

  it('keeps the word through a name, a state and a colour given after it; unticked, the look holds no key of it; one undo step each', () => {
    at(1, 'press')
    go(() => setLook('press', { name: 'Press: jammed' }))
    click(tick() as HTMLInputElement)
    const history = undoSteps()
    go(() => setLook('press', { name: 'Press: stuck' }))
    go(() => setLook('press', { state: 'stuck' }))
    go(() => setLook('press', { fill: '#2f8f83' }))
    expect(looksOf(1)).toEqual([{ node: 'press', label: 'Press: stuck', state: 'stuck', style: { fill: '#2f8f83' }, forThisStep: true }])
    expect(undoSteps()).toBe(history + 3)
    click(tick() as HTMLInputElement)
    expect(looksOf(1)).toEqual([{ node: 'press', label: 'Press: stuck', state: 'stuck', style: { fill: '#2f8f83' } }])
    expect(Object.hasOwn(looksOf(1)?.[0] ?? {}, 'forThisStep')).toBe(false)
    expect(undoSteps()).toBe(history + 4)
    expect(labels()).toEqual([LOOK_NAME, LOOK_STATE, LOOK_FILL])
    go(() => useDoc.getState().undo())
    expect(tick()?.checked).toBe(true)
    expect(looksOf(1)?.[0]).toMatchObject({ forThisStep: true })
    // The same again is no edit, and the drawing is never written.
    go(() => setLook('press', { once: true }))
    expect(undoSteps()).toBe(history + 3)
    expect(useDoc.getState().doc.nodes.press.label).toBe('Press')
  })

  it('a tick asked for a shape that the step gives no look writes nothing', () => {
    at(1, 'press')
    const history = undoSteps()
    go(() => setLook('press', { once: true }))
    expect(looksOf(1)).toBeUndefined()
    expect(undoSteps()).toBe(history)
  })

  it('the sentence that says how long a look stays stands where a look stays under the one for this step, and at the step that gives one that stays', () => {
    at(0, 'press')
    go(() => setLook('press', { name: 'Press: warm' }))
    expect(sentence()).toBe(1)
    at(1, 'press')
    go(() => setLook('press', { fill: '#2f8f83' }))
    click(tick() as HTMLInputElement)
    expect(looksOf(1)).toEqual([{ node: 'press', style: { fill: '#2f8f83' }, forThisStep: true }])
    expect(lookAtStep('press')).toMatchObject({ name: 'Press: warm', fill: '#2f8f83' })
    expect(sentence()).toBe(1)
    at(2, 'press')
    expect(lookAtStep('press')).toMatchObject({ name: 'Press: warm', fill: useDoc.getState().doc.nodes.press.style.fill })
    expect(sentence()).toBe(1)
  })
})
