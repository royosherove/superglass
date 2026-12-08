// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// What the stage says of what work waits for (src/factory/stage.ts) is its own to work out and is tested there:
// here it says what a test tells it to, so that what THIS file does with it is held on answers of a known shape.
const stage = vi.hoisted(() => ({ says: null as string | null, cards: [] as string[], chains: {} as Record<string, { nodes: string[]; edges: string[] }> }))
vi.mock('../factory/stage', async (original) => {
  const real = await original<typeof import('../factory/stage')>()
  const { useUI } = await import('../store/uiStore')
  return {
    ...real,
    stageWaits: () => ({ any: stage.says !== null, causes: [], shown: null, says: stage.says }),
    waitCard: (at: { node?: string }) => (at.node !== undefined && stage.cards.includes(at.node) ? { title: 'Reviewer holds up 12', lines: ['Every place taken.'] } : null),
    // As the stage answers it: the chain of the card that is wanted at the moment of the call, and of no other.
    chainOfCard: () => {
      const card = useUI.getState().waitCard
      return card !== null && 'node' in card ? (stage.chains[card.node] ?? null) : null
    },
  }
})

import { describeView, readViewState } from '../api/view'
import { sayAfter, shownBy, triedRows } from '../factory/bottleneck'
import { AT_REVIEWER } from '../factory/bottleneck/testkit'
import { summarize } from '../factory/engine'
import { factoryGraph, openScenario, useRun } from '../factory/runStore'
import { groundOf, sayConstraint } from '../factory/waits'
import type { TriedRun } from '../factory/waits'
import { lineAtReviewer } from '../factory/waits/testkit'
import { bridge } from '../scene/bridge'
import type { CameraApi } from '../scene/bridge'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { applyUiAction, currentViewState } from './uiActions'

/**
 * What a tab reports and does for "What work waits for, and the view Bottleneck" (ai-factory-toc.md, T8.2): the
 * sentence of the bottleneck of the load on its stage and the legend's sentence of what waits at the playhead,
 * in its view state; and a shape that is picked has what waits for it lit. On a record the product's engine
 * makes, in which a line grows in front of one reviewer.
 */

const startUi = useUI.getState()
const startRun = useRun.getState()
const startDoc = useDoc.getState()

function onStage(part: 'lead' | 'load'): ReturnType<typeof lineAtReviewer> {
  const fixture = lineAtReviewer()
  useDoc.setState((s) => ({ doc: fixture.doc, past: [], future: [], revision: s.revision + 1 }))
  // After the document: the runtime reads a new drawing as it arrives, and this test says what it holds itself.
  useRun.setState({ run: { ...fixture.run, part }, status: 'ready', part, problems: [], advice: [], whatIf: null, playing: false, time: 0, beat: -1, followCase: null, constraint: null, tried: [] })
  return fixture
}

/** What the camera was asked to frame, in the order it was asked. */
let fits: unknown[] = []

beforeEach(() => {
  stage.says = null
  stage.cards = []
  stage.chains = {}
  fits = []
  bridge.camera = { fit: (what: unknown) => void fits.push(what) } as unknown as CameraApi
  useUI.setState({ appMode: 'factory', factoryView: 'simulate', scenarioId: null, selection: { nodeIds: [], edgeIds: [] }, shownNodeIds: null, shownBy: null, presenting: false, waitCard: null })
})

afterEach(() => {
  bridge.camera = null
  useUI.setState(startUi, true)
  useRun.setState(startRun, true)
  useDoc.setState(startDoc, true)
})

describe('the bottleneck, as the tab reports it', () => {
  it('is the sentence its one writer says of the bottleneck the runtime holds, for the load on the stage; absent otherwise', () => {
    const { run } = onStage('load')
    // None is read yet: nothing is said, and the field is not there.
    expect('bottleneck' in currentViewState()).toBe(false)
    useRun.setState({ constraint: AT_REVIEWER })
    const said = sayConstraint(AT_REVIEWER, { ...run, part: 'load' }, factoryGraph(), shownBy(AT_REVIEWER, triedRows(openScenario(), []))).replace(/\s+/g, ' ').trim()
    expect(said).toMatch(/Reviewer/)
    expect(currentViewState().bottleneck).toBe(said)
    // What the server keeps of it, and how the view is said to a model: in the Bottleneck view it is what the person has in hand.
    const kept = readViewState(JSON.parse(JSON.stringify(currentViewState())))
    expect(kept.bottleneck).toBe(said)
    expect(describeView(kept)).toContain(`The bottleneck: ${said}`)
    useUI.setState({ factoryView: 'bottleneck' })
    expect(describeView(readViewState(currentViewState()))).toContain(`The bottleneck on their card: ${said}`)
    // The sentence is said in the numbers of the load's record: with the lead on the stage it is not said.
    onStage('lead')
    useRun.setState({ constraint: AT_REVIEWER })
    expect('bottleneck' in currentViewState()).toBe(false)
    // And never in Basic.
    onStage('load')
    useRun.setState({ constraint: AT_REVIEWER })
    useUI.setState({ appMode: 'basic' })
    expect('bottleneck' in currentViewState()).toBe(false)
  })
})

describe('a recorded run on the stage', () => {
  it('is said to be there and nothing of it: no headline, no moment, no step, no work followed, no plate, no bottleneck and no wait', () => {
    const { run } = onStage('load')
    stage.says = 'Reviewer sets the pace: 12 wait, every place taken.'
    useRun.setState({ constraint: AT_REVIEWER, time: 5400, beat: 3, beats: 12, followCase: 0 })
    const simulated = currentViewState()
    expect([simulated.time, simulated.beat, simulated.steps, 'bottleneck' in simulated, 'waiting' in simulated]).toEqual([5400, 3, 12, true, true])
    expect(simulated.following).not.toBeNull()
    useRun.setState({ run: { ...run, part: 'load', source: 'recorded' } })
    const told = currentViewState()
    expect(told.run).toEqual({ status: 'ready', headline: 'A recorded run' })
    expect([told.time, told.beat, told.steps, told.following, told.picked]).toEqual([0, -1, 0, null, null])
    expect(['bottleneck' in told, 'waiting' in told]).toEqual([false, false])
    // No word of the record is in what is told: not the name of a piece of work, not its headline.
    expect(JSON.stringify(told)).not.toContain(String(simulated.following))
    expect(JSON.stringify(told)).not.toContain(simulated.run.headline)
  })
})

describe('the bottleneck, as the tab reports it with a what-if on the stage', () => {
  it('is the card’s first sentence there: where the bottleneck is now against the run with no what-if, once the runtime holds that run on the same ground', () => {
    const { run } = onStage('load')
    const record = { ...run, part: 'load' as const }
    const graph = factoryGraph()
    const ground = groundOf(openScenario())
    const summary = summarize(record, 'No what-if', '2026-11-23T12:00:00.000Z')
    const none: TriedRun = { whatIf: null, name: 'No what-if', ground, summary, constraint: AT_REVIEWER }
    const tried: TriedRun = { whatIf: 'w1', name: 'Two reviewers', ground, summary, constraint: AT_REVIEWER }
    const asCard = sayAfter(AT_REVIEWER, AT_REVIEWER, record.totals, summary.totals, graph).replace(/\s+/g, ' ').trim()
    const alone = sayConstraint(AT_REVIEWER, record, graph, shownBy(AT_REVIEWER, triedRows(openScenario(), [tried]))).replace(/\s+/g, ' ').trim()
    expect(asCard).toMatch(/Reviewer/)
    expect(asCard).not.toBe(alone)
    useRun.setState({ constraint: AT_REVIEWER, whatIf: 'w1', tried: [none, tried] })
    expect(currentViewState().bottleneck).toBe(asCard)
    // Until the runtime holds the run with no what-if, the sentence is the one of the run by itself.
    useRun.setState({ tried: [tried] })
    expect(currentViewState().bottleneck).toBe(alone)
    // A "No what-if" of another ground (before "Keep this change and look for the next bottleneck") is not what this run is compared with.
    useRun.setState({ tried: [{ ...none, ground: '[{"other":"ground"}]' }, tried] })
    expect(currentViewState().bottleneck).toBe(alone)
    // With no what-if on the stage it is as it was, whatever the trail holds.
    useRun.setState({ whatIf: null, tried: [none, tried] })
    expect(currentViewState().bottleneck).toBe(sayConstraint(AT_REVIEWER, record, graph, shownBy(AT_REVIEWER, triedRows(openScenario(), [none, tried]))).replace(/\s+/g, ' ').trim())
  })
})

describe('what waits at the playhead, as the tab reports it', () => {
  it('is the legend’s sentence, in one line; absent while nothing says so, and in Basic', () => {
    onStage('load')
    expect('waiting' in currentViewState()).toBe(false)
    stage.says = 'Reviewer sets the pace:  12 wait,\nevery place taken.'
    expect(currentViewState().waiting).toBe('Reviewer sets the pace: 12 wait, every place taken.')
    expect(describeView(readViewState(currentViewState()))).toContain('Waiting at the playhead: Reviewer sets the pace: 12 wait, every place taken.')
    useUI.setState({ appMode: 'basic' })
    expect('waiting' in currentViewState()).toBe(false)
  })

  it('reads as it was said, cut to a length; what is no sentence is not there', () => {
    expect(readViewState({ bottleneck: ' The bottleneck is Reviewers. ', waiting: 'Reviewers sets the pace.' })).toMatchObject({ bottleneck: 'The bottleneck is Reviewers.', waiting: 'Reviewers sets the pace.' })
    const none = readViewState({ bottleneck: 7, waiting: '   ' })
    expect(['bottleneck' in none, 'waiting' in none]).toEqual([false, false])
    expect(readViewState({ bottleneck: 'x'.repeat(2000) }).bottleneck).toHaveLength(600)
    // A view with neither says neither.
    expect(describeView(readViewState({ appMode: 'factory' }))).not.toMatch(/bottleneck|Waiting at/)
  })
})

describe('a shape that is picked', () => {
  it('has what waits for it lit, where it carries a sign: its card’s chain is what the stage lights first', async () => {
    onStage('load')
    stage.cards = ['reviewer']
    expect(await applyUiAction({ type: 'playback', do: 'pause', pick: 'Reviewer' })).toBe(true)
    expect(useUI.getState().selection.nodeIds).toEqual(['reviewer'])
    expect(useUI.getState().waitCard).toEqual({ node: 'reviewer' })
    // It stays lit while what the pick left on screen stays: something else that changes does not end it.
    useUI.getState().toast('Something else')
    expect(useUI.getState().waitCard).toEqual({ node: 'reviewer' })
    // A shape nothing waits for is picked next: it is selected, and what was lit for the one before is no longer.
    await applyUiAction({ type: 'playback', do: 'pause', pick: 'Tickets' })
    expect(useUI.getState().selection.nodeIds).toEqual(['tickets'])
    expect(useUI.getState().waitCard).toBeNull()
  })

  it('what was lit for it ends when the person selects something else, opens another view or the other interface; a card the scene shows meanwhile is left alone', async () => {
    onStage('load')
    stage.cards = ['reviewer']
    const pick = (): Promise<boolean> => applyUiAction({ type: 'playback', do: 'pause', pick: 'Reviewer' })
    await pick()
    useUI.getState().select({ nodeIds: ['tickets'], edgeIds: [] })
    expect(useUI.getState().waitCard).toBeNull()
    await pick()
    useUI.getState().clearSelection()
    expect(useUI.getState().waitCard).toBeNull()
    await pick()
    useUI.setState({ factoryView: 'build' })
    expect(useUI.getState().waitCard).toBeNull()
    await pick()
    useUI.setState({ appMode: 'basic' })
    expect(useUI.getState().waitCard).toBeNull()
    // A person points at another sign: that card is the scene's to take back, and the pick's end does not touch it.
    useUI.setState({ appMode: 'factory' })
    await pick()
    useUI.getState().setWaitCard({ edge: 'to-review' })
    useUI.getState().clearSelection()
    expect(useUI.getState().waitCard).toEqual({ edge: 'to-review' })
  })

  it('in Observe its row is picked instead: the row lights its own path, and no card is asked for', async () => {
    onStage('load')
    stage.cards = ['reviewer']
    stage.chains = { reviewer: { nodes: ['tickets', 'reviewer'], edges: ['to-review'] } }
    useUI.setState({ factoryView: 'observe' })
    await applyUiAction({ type: 'playback', do: 'pause', pick: 'Reviewer' })
    expect(useUI.getState().selection.nodeIds).toEqual(['reviewer'])
    expect(useUI.getState().waitCard).toBeNull()
    // And the camera frames the one shape, as it did.
    expect(fits).toEqual([['reviewer']])
  })

  it('is framed with the chain that is lit for it, not alone; by itself where nothing is lit', async () => {
    onStage('load')
    const pick = (shape: string): Promise<boolean> => applyUiAction({ type: 'playback', do: 'pause', pick: shape })
    // The chain of its card, as the stage says it while that card is the one wanted: what waits, the way, what holds it up.
    stage.cards = ['reviewer']
    stage.chains = { reviewer: { nodes: ['tickets', 'reviewer'], edges: ['to-review'] } }
    await pick('Reviewer')
    expect(fits).toEqual([['tickets', 'reviewer']])
    expect(useUI.getState().waitCard).toEqual({ node: 'reviewer' })
    // One move of the camera for one pick, and the shape itself is always in the frame.
    stage.chains = { reviewer: { nodes: ['tickets'], edges: [] } }
    await pick('Reviewer')
    expect(fits).toEqual([['tickets', 'reviewer'], ['reviewer', 'tickets']])
    // A sign whose chain is not on the stage (the stage answers none), and a shape nothing waits for: the one shape.
    stage.chains = {}
    await pick('Reviewer')
    await pick('Tickets')
    expect(fits.slice(2)).toEqual([['reviewer'], ['tickets']])
  })

  it('while the tab is presenting the chain is framed too, and stays lit once the selection is let go', async () => {
    onStage('load')
    stage.cards = ['reviewer']
    stage.chains = { reviewer: { nodes: ['tickets', 'reviewer'], edges: ['to-review'] } }
    useUI.setState({ presenting: true })
    await applyUiAction({ type: 'playback', do: 'pause', pick: 'Reviewer' })
    expect(fits).toEqual([['tickets', 'reviewer']])
    expect(useUI.getState().selection.nodeIds).toEqual([])
    expect(useUI.getState().waitCard).toEqual({ node: 'reviewer' })
    // It ends as every pick's light does: here when presenting ends.
    useUI.setState({ presenting: false })
    expect(useUI.getState().waitCard).toBeNull()
  })
})
