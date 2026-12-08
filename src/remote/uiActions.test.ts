// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { applyOps } from '../api/ops'
import { FACTORY_LENS_IDS, FACTORY_VIEW_IDS, readViewState } from '../api/view'
import type { Finding } from '../factory/advice/types'
import { runReader, useRun } from '../factory/runStore'
import { createDocument } from '../model/defaults'
import { createWhatIf } from '../model/factory'
import type { ArchDocument } from '../model/types'
import { useDoc } from '../store/docStore'
import { FACTORY_LENSES, FACTORY_VIEWS, useUI } from '../store/uiStore'
import { applyUiAction, currentViewState } from './uiActions'

/**
 * The view of a tab as it is reported and steered (docs/design/ai-factory-spec.md, 12.3): what the view state
 * gained (the part, the what-if, the lens, presenting, what there is to fix), and the lens and the lead of the
 * two actions, each also by the name it had before (`overlay`, `'first'`). The other fields of the two actions,
 * on runs the engine makes of its own fixtures, are in uiActions.run.test.ts.
 */

function line(): ArchDocument {
  return applyOps(createDocument('Line'), [
    { op: 'addShape', concept: 'agent', label: 'Coder' },
    { op: 'addShape', concept: 'reviewer', label: 'Reviewer' },
    { op: 'connect', from: 'Coder', to: 'Reviewer' },
    { op: 'setScenario', scenario: 'A ticket' },
  ]).doc
}

function show(doc: ArchDocument): void {
  useDoc.setState((s) => ({ doc, past: [], future: [], revision: s.revision + 1 }))
}

/** A finding as the count reads it: only its level. */
const finding = (level: Finding['level']): Finding => ({ level, code: 'noSource', say: 'Nothing starts work.', at: {} }) as unknown as Finding

const startUi = useUI.getState()
const startRun = useRun.getState()
const startDoc = useDoc.getState()

beforeEach(() => {
  useUI.setState({ appMode: 'factory', factoryView: 'build', scenarioId: null, selection: { nodeIds: [], edgeIds: [] }, shownNodeIds: null, shownBy: null, presenting: false })
  show(line())
  // After the document: the runtime reads a new drawing as it arrives, and these tests say what it holds themselves.
  useRun.setState({ run: null, status: 'none', problems: [], advice: [], whatIf: null, part: 'lead', playing: false, time: 0, beat: -1, followCase: null })
})

afterEach(() => {
  useUI.setState(startUi, true)
  useRun.setState(startRun, true)
  useDoc.setState(startDoc, true)
})

describe('the views and the lenses, as the server knows them (5.1)', () => {
  it('are the store’s own lists, in the same order', () => {
    // The server has no store, so src/api/view.ts keeps copies of the two unions: this holds them equal.
    expect(FACTORY_LENS_IDS).toEqual(FACTORY_LENSES)
    expect(FACTORY_VIEW_IDS).toEqual(FACTORY_VIEWS)
  })
})

describe('what a tab reports of its stage', () => {
  it('says the part, the lens of the open view and whether it is presenting', () => {
    expect(currentViewState()).toMatchObject({ part: 'lead', whatIf: null, lens: 'none', presenting: false, following: null, picked: null, toFix: 0 })
    useRun.setState({ part: 'load' })
    useUI.setState({ factoryView: 'simulate', presenting: true })
    expect(currentViewState()).toMatchObject({ part: 'load', lens: 'waiting', presenting: true })
    useUI.getState().setLens('memory')
    expect(currentViewState().lens).toBe('memory')
    // each view has its own: Observe's is still the one it starts on
    useUI.setState({ factoryView: 'observe' })
    expect(currentViewState().lens).toBe('time')
  })

  it('says the what-if on the stage by its name, and none when the scenario in hand does not have it', () => {
    const scenario = useDoc.getState().doc.factory!.scenarios[0]
    const whatIf = createWhatIf({ name: 'A second reviewer' })
    useDoc.getState().setWhatIf(scenario.id, whatIf)
    useUI.setState({ scenarioId: scenario.id })
    useRun.setState({ whatIf: whatIf.id })
    expect(currentViewState().whatIf).toBe('A second reviewer')
    useRun.setState({ whatIf: 'w_gone' })
    expect(currentViewState().whatIf).toBeNull()
  })

  it('counts what there is to fix: what will not run and what is worth fixing, not the ideas', () => {
    useRun.setState({ advice: [finding('error'), finding('warning'), finding('warning'), finding('hint')] })
    expect(currentViewState().toFix).toBe(3)
  })

  it('survives the way to the server and back as it is', () => {
    useRun.setState({ part: 'load', advice: [finding('warning')] })
    useUI.setState({ factoryView: 'simulate' })
    useUI.getState().setLens('cost')
    const sent = currentViewState()
    expect(readViewState(JSON.parse(JSON.stringify(sent)))).toEqual(sent)
  })
})

describe('the lens of the factory action', () => {
  it('sets the lens of the open view, for every one of them', async () => {
    useUI.setState({ factoryView: 'story' })
    for (const lens of FACTORY_LENS_IDS) {
      expect(await applyUiAction({ type: 'factory', lens })).toBe(true)
      expect(useUI.getState().lens.story).toBe(lens)
    }
    expect(useUI.getState().lens.build).toBe('none')
  })

  it('reads `overlay` as the same, and `lens` first when both are there', async () => {
    await applyUiAction({ type: 'factory', overlay: 'waiting' })
    expect(useUI.getState().lens.build).toBe('waiting')
    await applyUiAction({ type: 'factory', lens: 'people', overlay: 'cost' })
    expect(useUI.getState().lens.build).toBe('people')
  })

  it('goes to the view first, so the lens is that view’s; and leaves the lens alone for one it does not know', async () => {
    await applyUiAction({ type: 'factory', view: 'observe', lens: 'record' })
    expect(useUI.getState().factoryView).toBe('observe')
    expect(useUI.getState().lens).toMatchObject({ build: 'none', observe: 'record' })
    await applyUiAction({ type: 'factory', lens: 'heat' })
    expect(useUI.getState().lens.observe).toBe('record')
  })
})

describe('the lead of the playback action', () => {
  it('follows the piece of work the run marks as its lead, for `lead` and for `first` as the same', async () => {
    // The run is made first when there is none (12.3): one piece of work, the lead, from Coder to Reviewer.
    expect(await applyUiAction({ type: 'playback', do: 'pause', follow: 'lead' })).toBe(true)
    const lead = runReader()?.cases().find((one) => one.lead)
    expect(lead).toBeDefined()
    expect(useRun.getState().followCase).toBe(lead!.case)
    useRun.getState().follow(null)
    await applyUiAction({ type: 'playback', do: 'pause', follow: 'first' })
    expect(useRun.getState().followCase).toBe(lead!.case)
    // a number is a piece of work's number in the order of entering: this run has one piece of work, so there is no second
    await applyUiAction({ type: 'playback', do: 'pause', follow: 2 })
    expect(useRun.getState().followCase).toBe(lead!.case)
    useRun.getState().follow(null)
    await applyUiAction({ type: 'playback', do: 'pause', follow: 1 })
    expect(useRun.getState().followCase).toBe(lead!.case)
  })
})
