// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// What the stage says of what work waits for at the playhead (src/factory/stage.ts) is the stage's to work out
// and is tested there: here it says what a test tells it to, so that what a turn carries of it is held on a
// sentence of a known shape. Everything else of the stage is the real one.
const stage = vi.hoisted(() => ({ says: null as string | null }))
vi.mock('../../factory/stage', async (original) => {
  const real = await original<typeof import('../../factory/stage')>()
  return { ...real, stageWaits: () => ({ any: stage.says !== null, causes: [], shown: null, says: stage.says }) }
})

import type { ViewState } from '../../api/view'
import { shownBy, triedRows } from '../../factory/bottleneck'
import { atReviewer } from '../../factory/bottleneck/testkit'
import { factoryGraph, openScenario, useRun } from '../../factory/runStore'
import { verdict, verdictText } from '../../factory/simulate'
import { sayConstraint } from '../../factory/waits'
import type { AgentTurnRequest } from '../../remote/agent'
import { currentViewState } from '../../remote/uiActions'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { currentUiContext, inHandSentence } from './context'

/**
 * What a turn of the agent chat carries of what work waits for (ai-factory-toc.md, T8.2 and the
 * note under check 13 of T12: "the turn carries 'the bottleneck on their card' with the card's sentence"): the
 * view state's `bottleneck` and `waiting`, under its names, and in the Bottleneck view the card's sentence as
 * what is in hand. On a record the product's engine makes, in which a line grows in front of one reviewer, with
 * the bottleneck the rule reads from it.
 */

const startUi = useUI.getState()
const startRun = useRun.getState()
const startDoc = useDoc.getState()

/** The fixture's load on the stage, with the bottleneck the rule names in it; null where the test wants none read yet. */
function onStage(part: 'lead' | 'load', read = true): ReturnType<typeof atReviewer> {
  const fixture = atReviewer()
  useDoc.setState((s) => ({ doc: fixture.doc, past: [], future: [], revision: s.revision + 1 }))
  // After the document: the runtime reads a new drawing as it arrives, and this test says what it holds itself.
  useRun.setState({ run: { ...fixture.run, part }, status: 'ready', part, problems: [], advice: [], whatIf: null, comparing: null, playing: false, time: 0, beat: -1, followCase: null, constraint: read ? fixture.constraint : null, tried: [] })
  return fixture
}

beforeEach(() => {
  stage.says = null
  useUI.setState({ appMode: 'factory', factoryView: 'bottleneck', scenarioId: null, selection: { nodeIds: [], edgeIds: [] }, shownNodeIds: null, focusLayerIds: [], presenting: false })
})

afterEach(() => {
  useUI.setState(startUi, true)
  useRun.setState(startRun, true)
  useDoc.setState(startDoc, true)
})

describe('what a turn carries of what work waits for', () => {
  it('in the Bottleneck view has the card\'s sentence in hand: the bottleneck on their card', () => {
    const { run, graph, constraint } = onStage('load')
    // The rule names the reviewer on this record: the sentence is its one writer's, as the card puts it together.
    expect(constraint.at).toBe('reviewer')
    const card = currentViewState().bottleneck
    expect(card).toBe(sayConstraint(constraint, { ...run, part: 'load' }, factoryGraph(), shownBy(constraint, triedRows(openScenario(), []))).replace(/\s+/g, ' ').trim())
    expect(card).toMatch(/^The bottleneck is Reviewer\b/)
    const sent = currentUiContext()
    expect(sent).toMatchObject({ appMode: 'factory', factoryView: 'bottleneck', part: 'load', inHand: card, bottleneck: card })
    expect(inHandSentence(null, card ?? null)).toBe(card)
    // Not Simulate's verdict, which that view has in hand, and never what is picked.
    expect(sent.inHand).not.toBe(verdictText(verdict(run, graph, atReviewer().reader)))
    expect(inHandSentence('Reviewer worked for 30 min and ended as done.', null)).toBeNull()
  })

  it('says the bottleneck in every view while the load is on the stage, as the view state says it; in hand there is what that view has', () => {
    onStage('load')
    const card = currentViewState().bottleneck
    expect(card).toBeTruthy()
    for (const factoryView of ['build', 'story', 'simulate', 'observe'] as const) {
      useUI.setState({ factoryView })
      const sent = currentUiContext()
      expect(sent.bottleneck, factoryView).toBe(card)
      expect(sent.inHand, factoryView).not.toBe(card)
    }
    // Field for field what the tab reports to the server: the two cannot say different things.
    useUI.setState({ factoryView: 'simulate' })
    stage.says = 'Reviewer sets the pace: full · holds up 12.'
    const view = currentViewState()
    const sent = currentUiContext()
    expect(sent.bottleneck).toBe(view.bottleneck)
    expect(sent.waiting).toBe(view.waiting)
  })

  it('says what work waits for at the playhead in the legend\'s sentence, in one line', () => {
    onStage('load')
    expect(currentUiContext()).not.toHaveProperty('waiting')
    stage.says = 'Reviewer sets the pace:  full · holds up 12,\nthe next place comes free at Mon 09:35.'
    expect(currentUiContext().waiting).toBe('Reviewer sets the pace: full · holds up 12, the next place comes free at Mon 09:35.')
    // With the lead on the stage too (Build, Story): what the one piece of work waits for.
    onStage('lead')
    useUI.setState({ factoryView: 'build' })
    stage.says = 'Reviewer holds work up.'
    const sent = currentUiContext()
    expect(sent.waiting).toBe('Reviewer holds work up.')
    // The bottleneck is said in the numbers of the load's record: with the lead on the stage it is not there.
    expect(sent).not.toHaveProperty('bottleneck')
  })

  it('has nothing in hand in the Bottleneck view while the card has no such sentence, and sends neither field then', () => {
    // The bottleneck is read a moment after the verdict: until then there is none to say.
    onStage('load', false)
    const waitingForIt = currentUiContext()
    expect(waitingForIt).not.toHaveProperty('bottleneck')
    expect(waitingForIt).not.toHaveProperty('waiting')
    expect(waitingForIt).not.toHaveProperty('inHand')
    expect(inHandSentence(null)).toBeNull()
    // A scenario of one piece of work in this view: the card says what held it, and names no bottleneck.
    onStage('lead')
    expect(currentUiContext()).not.toHaveProperty('inHand')
    // No run at all.
    useRun.setState({ run: null, status: 'none' })
    expect(currentUiContext()).not.toHaveProperty('inHand')
  })

  it('sends none of it from Basic', () => {
    onStage('load')
    stage.says = 'Reviewer sets the pace: full · holds up 12.'
    useUI.setState({ appMode: 'basic' })
    const sent = currentUiContext()
    for (const key of ['bottleneck', 'waiting', 'inHand']) expect(sent, key).not.toHaveProperty(key)
  })

  it('goes over the wire as plain data, the card\'s sentence whole up to what the view state holds it to', () => {
    onStage('load')
    stage.says = 'Reviewer sets the pace: full · holds up 12.'
    const sent = currentUiContext()
    expect(JSON.parse(JSON.stringify(sent))).toEqual(sent)
    // A turn's request takes it as it is: the two names are the wire's own (`AgentFactoryContext` of
    // src/remote/agent.ts), typed by the view state, and no type of the chat's stands beside it.
    const request: AgentTurnRequest = { diagram: 'review', message: 'What holds this factory back?', ui: sent }
    const view: Pick<ViewState, 'bottleneck' | 'waiting'> = { bottleneck: request.ui?.bottleneck, waiting: request.ui?.waiting }
    expect(view).toEqual({ bottleneck: currentViewState().bottleneck, waiting: 'Reviewer sets the pace: full · holds up 12.' })
    // 600 characters, as `readViewState` keeps of it; the other views' sentences keep their 400.
    const long = `The bottleneck is ${'x'.repeat(900)}`
    expect(inHandSentence(null, long)).toHaveLength(600)
    expect(inHandSentence(null, long)?.endsWith('…')).toBe(true)
    useUI.setState({ factoryView: 'observe' })
    expect(inHandSentence(long, long)).toHaveLength(400)
  })
})
