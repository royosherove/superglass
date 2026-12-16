// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { applyOps } from '../../api/ops'
import type { Finding } from '../../factory/advice/types'
import { factoryGraph, runReader, useRun } from '../../factory/runStore'
import { verdict, verdictText } from '../../factory/simulate'
import { runHeadline } from '../../factory/words'
import { createDocument } from '../../model/defaults'
import { isTour } from '../../model/factory'
import type { ArchDocument, FactoryRun } from '../../model/types'
import { currentViewState } from '../../remote/uiActions'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { scorecard } from '../factory/simulate/model/score'
import { currentUiContext, inHandSentence } from './context'

/**
 * What a turn of the agent chat says the person is looking at (docs/design/ai-factory-core.md, 7.6;
 * docs/design/ai-factory-spec.md, 12.4): the six things it always said, and in the AI factory interface what
 * the view state says of it (the part on the stage, the what-if, the lens and the rest among it) and one
 * sentence for what is in hand. From Basic nothing of the factory goes out unless the document has scenarios
 * of its own.
 */

const BASIC_KEYS = ['selection', 'shown', 'activeLayer', 'openDiagram', 'viewMode', 'focusLayers']
const FACTORY_KEYS = ['appMode', 'factoryView', 'scenario', 'playing', 'time', 'beat', 'run']
/** What the view state gained with the specification (12.3): sent from the AI factory interface only. */
const STAGE_KEYS = ['part', 'whatIf', 'lens', 'presenting', 'following', 'picked', 'toFix']

function plain(): ArchDocument {
  return applyOps(createDocument('Plain'), [
    { op: 'addShape', concept: 'service', label: 'API' },
    { op: 'addShape', concept: 'database', label: 'Orders DB' },
    { op: 'connect', from: 'API', to: 'Orders DB' },
  ]).doc
}

function withScenarios(): ArchDocument {
  return applyOps(plain(), [
    { op: 'setScenario', scenario: 'An order comes in', steps: ['API -> Orders DB'] },
    { op: 'setScenario', scenario: 'A busy day', load: 'stream' },
  ]).doc
}

function show(doc: ArchDocument): void {
  useDoc.setState((s) => ({ doc, past: [], future: [], revision: s.revision + 1 }))
}

/** A record with the totals a headline is made of: one piece of work, done in twenty minutes for $1.20. */
function runOf(doc: ArchDocument): FactoryRun {
  const totals = { started: 1, done: 1, failed: 0, dropped: 0, open: 0, cost: 1.2, costPerDone: 1.2, leadTime: { typical: 1200, slow: 1200 } }
  return { scenario: doc.factory?.scenarios[0], ended: 1200, items: [{}], totals } as unknown as FactoryRun
}

/** A finding as the chip counts it (`useRun.advice`): only its level is read. */
const problem = (level: Finding['level']): Finding => ({ level, code: 'noSource', say: 'Nothing starts work.', at: {} }) as unknown as Finding

const startUi = useUI.getState()
const startRun = useRun.getState()
const startDoc = useDoc.getState()

beforeEach(() => {
  useUI.setState({ appMode: 'basic', factoryView: 'build', scenarioId: null, selection: { nodeIds: [], edgeIds: [] }, shownNodeIds: null, focusLayerIds: [], viewMode: '3d' })
  useRun.setState({ run: null, status: 'none', problems: [], advice: [], playing: false, time: 0, beat: -1 })
})

afterEach(() => {
  useUI.setState(startUi, true)
  useRun.setState(startRun, true)
  useDoc.setState(startDoc, true)
})

describe('what a turn says the person is looking at', () => {
  it('from Basic, on a diagram with no scenarios: the six things it always said, and nothing of the factory', () => {
    const doc = plain()
    show(doc)
    const [first] = Object.keys(doc.nodes)
    useUI.setState({ selection: { nodeIds: [first], edgeIds: [] }, activeLayerId: doc.layers[0].id, viewMode: '2d' })
    // What the runtime may still hold from a visit to the AI factory interface is not sent from Basic either.
    useRun.setState({ run: runOf(doc), status: 'ready', advice: [problem('error')] })
    const sent = currentUiContext()
    expect(Object.keys(sent)).toEqual(BASIC_KEYS)
    expect(sent).toEqual({ selection: { shapes: [first], connectors: [] }, shown: null, activeLayer: doc.layers[0].id, openDiagram: null, viewMode: '2d', focusLayers: [] })
  })

  it('from the AI factory interface: what the view state says of it, field for field', () => {
    const doc = withScenarios()
    show(doc)
    useUI.setState({ appMode: 'factory', factoryView: 'story', scenarioId: 's1', lens: { ...useUI.getState().lens, story: 'memory' } })
    useRun.setState({ run: runOf(doc), status: 'ready', part: 'lead', playing: true, time: 754.26, beat: 3, advice: [problem('error'), problem('warning'), problem('hint')] })
    const sent = currentUiContext()
    // Nothing is in hand (no caption on the stage), so no sentence for it goes out.
    expect(Object.keys(sent)).toEqual([...BASIC_KEYS, ...FACTORY_KEYS, ...STAGE_KEYS])
    expect(sent).toMatchObject({
      appMode: 'factory',
      factoryView: 'story',
      scenario: 's1',
      playing: true,
      // To the tenth of a second, as the view state reports it.
      time: 754.3,
      beat: 3,
      // The headline is the one the strip's chip shows (`runHeadline`, 2.5).
      run: { status: 'ready', headline: runHeadline(runOf(doc), factoryGraph()) },
      part: 'lead',
      whatIf: null,
      lens: 'memory',
      presenting: false,
      // What would not run and what would run wrongly are to fix; a suggestion is not counted.
      toFix: 2,
    })
    // All fourteen are the view state's own: the two cannot say different things.
    const view = currentViewState()
    for (const key of [...FACTORY_KEYS, ...STAGE_KEYS]) expect(sent[key as keyof typeof sent], key).toEqual(view[key as keyof typeof view])
  })

  it('names the what-if on the stage by its name, and the load when that is the part', () => {
    const doc = applyOps(withScenarios(), [{ op: 'setScenario', scenario: 'A busy day', whatIfs: [{ name: 'A second database', changes: [{ shape: 'Orders DB', set: { workers: 2 } }] }] }]).doc
    show(doc)
    const busy = doc.factory?.scenarios.find((scenario) => scenario.name === 'A busy day')
    useUI.setState({ appMode: 'factory', factoryView: 'simulate', scenarioId: busy?.id ?? null })
    useRun.setState({ part: 'load', whatIf: busy?.whatIfs?.[0]?.id ?? null })
    expect(currentUiContext()).toMatchObject({ factoryView: 'simulate', part: 'load', whatIf: 'A second database' })
  })

  it('paused before the first step, with no scenario chosen and no run yet', () => {
    show(plain())
    useUI.setState({ appMode: 'factory', factoryView: 'build' })
    const sent = currentUiContext()
    expect(sent).toMatchObject({ appMode: 'factory', factoryView: 'build', scenario: null, playing: false, time: 0, beat: -1, run: { status: 'none', headline: '' } })
    // The count is of the list the runtime holds at that moment, which is the one the strip's chip shows.
    const held = useRun.getState().advice
    expect(sent.toFix).toBe(held.filter((found) => found.level !== 'hint').length)
    expect(sent.inHand).toBeUndefined()
  })

  it('from Basic, on a diagram that has scenarios: that it is Basic and the scenario in hand, and nothing of what is on a stage', () => {
    show(withScenarios())
    useUI.setState({ appMode: 'basic', factoryView: 'simulate', scenarioId: 's2' })
    // Basic does not look at the factory: what the runtime holds may be from an earlier visit.
    useRun.setState({ advice: [problem('error')], caption: { title: 'In the inbox', text: 'The request lands.' } })
    const sent = currentUiContext()
    expect(Object.keys(sent)).toEqual([...BASIC_KEYS, ...FACTORY_KEYS])
    expect(sent).toMatchObject({ appMode: 'basic', factoryView: 'simulate', scenario: 's2', playing: false })
    for (const key of [...STAGE_KEYS, 'inHand']) expect(sent[key as keyof typeof sent], key).toBeUndefined()
  })

  it('goes over the wire as plain data', () => {
    const doc = withScenarios()
    show(doc)
    useUI.setState({ appMode: 'factory', factoryView: 'observe', scenarioId: 's1' })
    useRun.setState({ run: runOf(doc), status: 'old', time: 30, beat: 0 })
    const sent = currentUiContext()
    expect(JSON.parse(JSON.stringify(sent))).toEqual(sent)
    expect(sent.run).toEqual({ status: 'old', headline: runHeadline(runOf(doc), factoryGraph()) })
    expect(sent.run?.headline).toMatch(/20 min, \$1\.20/)
  })
})

describe('the one sentence for what is in hand', () => {
  const FINDING = 'Orders DB can end as failed, and failed work has no way on.'

  it('in Build and in Observe is what is picked: the open finding, the picked row', () => {
    show(withScenarios())
    useUI.setState({ appMode: 'factory', factoryView: 'build' })
    expect(inHandSentence(FINDING)).toBe(FINDING)
    expect(inHandSentence(null)).toBeNull()
    expect(inHandSentence('   ')).toBeNull()
    useUI.setState({ factoryView: 'observe' })
    expect(inHandSentence('Orders DB worked for 2 s and ended as done, $0.01.')).toBe('Orders DB worked for 2 s and ended as done, $0.01.')
    // A caption left on the stage by another view is not what is in hand here.
    useRun.setState({ caption: { title: 'In the inbox', text: 'The request lands.' } })
    expect(inHandSentence(null)).toBeNull()
  })

  it('in Story is the step on the stage: which step, and its caption with its title', () => {
    show(withScenarios())
    useUI.setState({ appMode: 'factory', factoryView: 'story', scenarioId: 's1' })
    expect(inHandSentence(FINDING)).toBeNull()
    useRun.setState({ caption: { title: 'In the inbox', text: 'The request lands in the\n approver\'s inbox.' }, beat: 8, beats: 12 })
    expect(inHandSentence(null)).toBe('Step 9 of 12, In the inbox: The request lands in the approver\'s inbox.')
    expect(currentUiContext().inHand).toBe('Step 9 of 12, In the inbox: The request lands in the approver\'s inbox.')
    useRun.setState({ caption: { text: 'The order is written down.' }, beat: 0, beats: 1 })
    expect(inHandSentence(null)).toBe('Step 1 of 1, The order is written down.')
    // Before the first step there is no step to name; a caption with no words is none.
    useRun.setState({ caption: { text: 'A word before it begins.' }, beat: -1 })
    expect(inHandSentence(null)).toBe('A word before it begins.')
    useRun.setState({ caption: { title: 'A title alone', text: '  ' } })
    expect(inHandSentence(null)).toBeNull()
  })

  it('in Simulate is the verdict of the run on the stage, as the engine\'s run and the card\'s function give it', () => {
    show(withScenarios())
    useUI.setState({ appMode: 'factory', factoryView: 'simulate', scenarioId: 's2' })
    expect(inHandSentence(FINDING)).toBeNull()
    // The product's own engine makes the run, of the load.
    useRun.getState().setPart('load')
    useRun.getState().rerun()
    const { run, status } = useRun.getState()
    const reader = runReader()
    expect(status).toBe('ready')
    if (!run || !reader) throw new Error('The store made no run to read.')
    // The sentence is the card's, whole: its headline with what follows it, and a full stop at its end (10.5).
    const said = verdict(run, factoryGraph(), reader)
    const sentence = verdictText(said)
    expect(sentence.startsWith(said.say)).toBe(true)
    expect(sentence).toMatch(/[.!?]$/)
    expect(sentence).not.toBe(said.say)
    expect(inHandSentence(null)).toBe(sentence)
    expect(currentUiContext()).toMatchObject({ part: 'load', inHand: sentence })
    // With no run there is no verdict to say.
    useRun.setState({ run: null, status: 'none' })
    expect(inHandSentence(null)).toBeNull()
  })

  it('in Simulate on a tour is nothing: the card has no verdict there, and says that nothing travels', () => {
    // A scenario of captions only, listing nothing (2.3): the reference's "The platform, part by part" is one.
    const doc = applyOps(withScenarios(), [{ op: 'setScenario', scenario: 'The parts, one by one', steps: [{ say: 'Requests come in here.', at: 'API' }, { say: 'Orders are kept here.', at: 'Orders DB' }] }]).doc
    const tour = doc.factory?.scenarios.find((scenario) => scenario.name === 'The parts, one by one')
    if (!tour) throw new Error('The tour was not written.')
    expect(isTour(tour)).toBe(true)
    show(doc)
    useUI.setState({ appMode: 'factory', factoryView: 'simulate', scenarioId: tour.id })
    useRun.getState().setPart('lead')
    useRun.getState().rerun()
    const { run, status } = useRun.getState()
    const reader = runReader()
    expect(status).toBe('ready')
    if (!run || !reader) throw new Error('The store made no run to read.')
    // What the card's own model says of it: a tour, in words no verdict has.
    const card = scorecard({ run, graph: factoryGraph(), scenario: tour, whatIf: null, compared: null, problems: [], reader, doc })
    expect(card.state).toBe('tour')
    expect(card.verdict.say).toBe('This scenario is a tour of the drawing: nothing travels')
    // The engine's verdict of that run is a sentence the card never shows: it is not sent as what is in hand.
    expect(card.verdict.say).not.toBe(verdict(run, factoryGraph(), reader).say)
    expect(inHandSentence(null)).toBeNull()
    expect(currentUiContext()).not.toHaveProperty('inHand')
    // "Keep work arriving for the whole run" gives the same scenario a load: it is no tour's card any more, and has a verdict to say.
    show(applyOps(doc, [{ op: 'setScenario', scenario: tour.id, load: 'stream' }]).doc)
    useRun.getState().setPart('load')
    useRun.getState().rerun()
    const stream = useRun.getState().run
    const streamReader = runReader()
    if (!stream || !streamReader) throw new Error('The store made no run of the stream.')
    expect(inHandSentence(null)).toBe(verdictText(verdict(stream, factoryGraph(), streamReader)))
  })

  it('of a recorded run on the stage is nothing, in every view: the agent is told that there is one, and no word or number of it', () => {
    show(withScenarios())
    useUI.setState({ appMode: 'factory', factoryView: 'simulate', scenarioId: 's2' })
    useRun.getState().setPart('load')
    useRun.getState().rerun()
    const { run } = useRun.getState()
    if (!run) throw new Error('The store made no run to read.')
    expect(inHandSentence(null)).toBeTruthy()
    // The same record, said to be read from a real system: somebody's own numbers (the owner's feature "traces").
    useRun.setState({ run: { ...run, source: 'recorded' }, caption: { title: 'Span 4', text: 'checkout-agent called gpt-internal.' }, beat: 3, beats: 9 })
    for (const factoryView of ['build', 'story', 'simulate', 'observe', 'bottleneck'] as const) {
      useUI.setState({ factoryView })
      useRun.setState({ playing: true })
      expect(inHandSentence('checkout-agent worked for 2 s and ended as done.', 'The bottleneck is checkout-agent.'), factoryView).toBeNull()
      const sent = currentUiContext()
      expect(sent.run, factoryView).toEqual({ status: 'ready', headline: 'A recorded run' })
      for (const key of ['inHand', 'bottleneck', 'waiting']) expect(sent, `${factoryView}: ${key}`).not.toHaveProperty(key)
      // Nor whether it plays: where it pauses by itself is where its work arrives.
      expect(sent, factoryView).toMatchObject({ picked: null, following: null, playing: false, time: 0, beat: -1 })
      expect(JSON.stringify(sent), factoryView).not.toMatch(/checkout-agent|gpt-internal|Span 4/)
    }
    // The simulated run of the same scenario is said as before.
    useUI.setState({ factoryView: 'simulate' })
    useRun.setState({ run, playing: true })
    expect(inHandSentence(null)).toBeTruthy()
    expect(currentUiContext()).toMatchObject({ playing: true })
    useRun.setState({ playing: false })
  })

  it('is one line of 400 characters at most', () => {
    show(withScenarios())
    useUI.setState({ appMode: 'factory', factoryView: 'build' })
    const long = inHandSentence(`A finding\n\twith   a label of ${'x'.repeat(600)}`)
    expect(long).toHaveLength(400)
    expect(long?.startsWith('A finding with a label of xxx')).toBe(true)
    expect(long?.endsWith('…')).toBe(true)
  })
})
