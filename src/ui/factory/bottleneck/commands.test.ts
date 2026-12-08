// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ViewCommandDef } from '../../../commands/defs/factory'
import { baselineReader, useRun } from '../../../factory'
import { bottleneckDocument, inLineAt } from '../../../factory/bottleneck'
import type { Offer, Play, Tried } from '../../../factory/bottleneck'
import { PUT_IN_THE_CHAT } from '../../../factory/bottleneck/plays/most'
import { ALREADY_IN_WHAT_IF } from '../../../factory/bottleneck/plays/reads'
import { AT_REVIEWER } from '../../../factory/bottleneck/testkit'
import { verdict } from '../../../factory/simulate'
import type { Verdict } from '../../../factory/simulate'
import type { Constraint } from '../../../factory/waits'
import { lineAtReviewer } from '../../../factory/waits/testkit'
import { KEEP_ARRIVING_TITLE } from '../../../factory/words/loadTitles'
import type { ScenarioChange, WhatIf } from '../../../model/types'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { agent } from '../../agent/agent'
import { focusDock } from '../shell'
import { registerWhatIfActions } from '../whatIfActions'
import { WITHOUT_WHAT_IF_TITLE, WRITE_WHAT_IF_DOES, WRITE_WHAT_IF_FOUND_BY, WRITE_WHAT_IF_TITLE } from '../whatIfWords'
import { bottleneckCommands, KEEPS_UP, NO_NUMBER, NONE_NAMED, NOTHING_TO_COPY, rowToEdit, TRY_IT_FIRST } from './commands'
import { triedWithDrawing } from './dock/rows'
import { suggestions } from './enter'
import { useTab } from './panel/tabState'
import * as session from './session'
import { lightChain } from './stageNotes'
import { initialBottleneck, useBottleneck } from './store'

/*
 * The Bottleneck view's own commands (ai-factory-toc.md, T7.2): their ids, titles and chords to the letter, in
 * their order, and that each one's body is the session's action the card, the bar and the tab call, with the
 * session's own reason when it cannot run. What the actions DO is held by the session's tests; here the session,
 * the shell and the plates are watched.
 */

vi.mock('./session', async (original) => {
  const actual = await original<typeof import('./session')>()
  return {
    ...actual,
    context: vi.fn(() => null),
    handNow: vi.fn(() => ({ of: 1, play: null, offer: null, tried: null })),
    nothingInHand: vi.fn((): string | undefined => actual.NO_LOAD_RUN),
    cannotKeep: vi.fn((): string | undefined => actual.NO_WHAT_IF_SHOWN),
    onStage: vi.fn(() => null),
    playOnStage: vi.fn((): string | null => null),
    plays: vi.fn((): ReturnType<typeof actual.plays> => []),
    triedNow: vi.fn(() => []),
    tryInHand: vi.fn(() => true),
    stepPlay: vi.fn(),
    prove: vi.fn(async () => true),
    goToWorst: vi.fn(() => true),
    keep: vi.fn(() => true),
    takeBack: vi.fn(() => true),
    adopt: vi.fn(() => true),
    noWhatIf: vi.fn(),
    joinPlay: vi.fn(() => true),
    putAside: vi.fn(),
    askAgent: vi.fn(() => true),
  }
})
vi.mock('./stageNotes', async (original) => ({ ...(await original<typeof import('./stageNotes')>()), lightChain: vi.fn(() => true) }))
vi.mock('../shell', async (original) => ({ ...(await original<typeof import('../shell')>()), focusDock: vi.fn(() => true) }))
vi.mock('../../../factory/bottleneck', async (original) => ({ ...(await original<typeof import('../../../factory/bottleneck')>()), bottleneckDocument: vi.fn(() => '') }))
// The reader of the record the run is compared with is the runtime's, made when it works that record out: a test hands one in.
vi.mock('../../../factory', async (original) => ({ ...(await original<typeof import('../../../factory')>()), baselineReader: vi.fn(() => null) }))
// The rows of the dock, with the drawing handed in (./dock/rows.ts, held by its own test): what the copy lists as tried.
vi.mock('./dock/rows', () => ({ triedWithDrawing: vi.fn((): Tried[] => []) }))
vi.mock('../../../factory/simulate', async (original) => {
  const actual = await original<typeof import('../../../factory/simulate')>()
  return { ...actual, verdict: vi.fn(actual.verdict) }
})

const initialRun = useRun.getState()
const command = (id: string): ViewCommandDef => bottleneckCommands().find((def) => def.id === id)!
const unavailable = (id: string): string | undefined => {
  const why = command(id).meta?.unavailable
  return typeof why === 'function' ? why() : why
}
const toasts = (): string[] => useUI.getState().toasts.map((toast) => toast.message)

/** What a view hands the shell: the shared actions, as the registration takes them. */
type Handed = Parameters<typeof registerWhatIfActions>[0]

const selected: string[] = []
function actions(over: Partial<Handed> = {}): Handed {
  const none = () => {}
  return {
    tryChanges: none,
    tryTrials: async () => {},
    putOnStage: vi.fn(),
    stepWhatIf: none,
    dropWhatIf: none,
    adoptWhatIf: none,
    keepWhatIf: none,
    dropOwnChange: none,
    sendStream: vi.fn(),
    selectStation: (id) => {
      selected.push(id)
      // As the shell's action does: the shape becomes the selection.
      useUI.setState({ selection: { nodeIds: [id], edgeIds: [] } })
      return true
    },
    applyFix: none,
    ...over,
  }
}

const fixture = lineAtReviewer()
const AT = { node: 'reviewer' }
const ONE_MORE: Play = { id: 'oneMore', of: 4, name: 'One more at once', offer: () => ({ not: '' }) }
const START_LESS: Play = { id: 'startLess', of: 3, name: 'Start no more than it finishes', offer: () => ({ not: '' }) }
const PROVE_IT: Play = { id: 'prove', of: 1, name: 'Prove it', offer: () => ({ not: '' }) }
const offer = (over: Partial<Offer> = {}): Offer => ({ why: 'Why.', watch: 'Watch.', usual: false, at: AT, makes: 'whatIf', button: 'Try: one more at once', changes: [], ...over })
const tried = (over: Partial<Tried> = {}): Tried => ({ whatIf: null, name: 'One more at once', play: 'oneMore', by: null, totals: null, constraint: null, before: null, trial: false, ...over })

function constraint(over: Partial<Constraint> | null): void {
  useRun.setState({ constraint: over === null ? null : { ...AT_REVIEWER, ...over } })
}

let hand: Handed
beforeEach(() => {
  vi.clearAllMocks()
  selected.length = 0
  useDoc.getState().setDocument(lineAtReviewer().doc)
  useUI.setState({ appMode: 'factory', factoryView: 'bottleneck', sidePanel: 'design', showUI: true, selection: { nodeIds: [], edgeIds: [] }, toasts: [] })
  useRun.setState(initialRun, true)
  useBottleneck.setState(initialBottleneck())
  useTab.setState({ folds: {}, misfits: {}, all: false, cannot: false, editing: null, picker: 0, renaming: null })
  vi.mocked(session.context).mockReturnValue(null)
  vi.mocked(session.handNow).mockReturnValue({ of: 1, play: null, offer: null, tried: null })
  vi.mocked(session.nothingInHand).mockReturnValue(session.NO_LOAD_RUN)
  vi.mocked(session.cannotKeep).mockReturnValue(session.NO_WHAT_IF_SHOWN)
  vi.mocked(session.onStage).mockReturnValue(null)
  vi.mocked(session.playOnStage).mockReturnValue(null)
  vi.mocked(session.plays).mockReturnValue([])
  vi.mocked(baselineReader).mockReturnValue(null)
  hand = actions()
  registerWhatIfActions(hand)
})

describe('the commands of T7.2', () => {
  it('are the six of the grammar on their chords, then eighteen with no chord, by id and title, in order', () => {
    expect(bottleneckCommands().map((def) => [def.id, def.title, def.keys ?? []])).toEqual([
      ['bottleneck.play.new', 'Choose something to try…', ['Shift+6']],
      ['bottleneck.play.previous', 'The previous thing to try', ['Shift+8']],
      ['bottleneck.play.next', 'The next thing to try', ['Shift+9']],
      ['bottleneck.go', 'Go to the bottleneck', ['Shift+Y']],
      ['bottleneck.try', 'Try the one that is picked', ['Shift+Z']],
      ['bottleneck.play.edit', 'Change the number this sets', ['Shift+Q']],
      ['bottleneck.prove', 'Prove it', []],
      ['bottleneck.worst', 'Go to the worst moment', []],
      ['bottleneck.keep', 'Keep this change and look for the next bottleneck', []],
      ['bottleneck.back', 'Remove the change that was kept last', []],
      ['bottleneck.adopt', WRITE_WHAT_IF_TITLE, []],
      ['bottleneck.none', WITHOUT_WHAT_IF_TITLE, []],
      ['bottleneck.join', 'Add this to the what-if that is shown', []],
      ['bottleneck.aside', 'Skip this thing to try for now', []],
      ['bottleneck.ask', PUT_IN_THE_CHAT, []],
      ['bottleneck.find', 'Go to “1 Find it”', []],
      ['bottleneck.most', 'Go to “2 Get the most out of it”', []],
      ['bottleneck.pace', 'Go to “3 Make everything else keep its pace”', []],
      ['bottleneck.add', 'Go to “4 Add to it”', []],
      ['bottleneck.again', 'Go to “5 Look again”', []],
      ['bottleneck.tried', 'Show what was tried', []],
      ['bottleneck.copy', 'Copy the bottleneck as text', []],
      ['bottleneck.card', 'Fold or unfold the card', []],
      ['bottleneck.load.stream', KEEP_ARRIVING_TITLE, []],
    ])
  })

  it('never call a thing to try "a play", one of the five "a step", or say the theory’s words in a title or a hint', () => {
    for (const def of bottleneckCommands()) {
      const hint = typeof def.meta?.hint === 'function' ? def.meta.hint() : def.meta?.hint
      const words = `${def.title} ${hint ?? ''}`
      expect(words, def.id).not.toMatch(/\bplays?\b|\bsteps?\b|constraint|throughput|utilisation|\bidle\b|\bstation\b|\bqueue\b/i)
    }
    // The words people search by are keywords, not words on screen.
    expect(command('bottleneck.go').keywords).toMatch(/constraint/)
    expect(command('bottleneck.go').keywords).toMatch(/throughput/)
    expect(command('bottleneck.go').keywords).toMatch(/blocked/)
  })

  it('says “the one that is picked” for the thing to try a person picked, never “in hand”, in a title or a second line', () => {
    for (const def of bottleneckCommands()) {
      const hint = typeof def.meta?.hint === 'function' ? def.meta.hint() : def.meta?.hint
      expect(`${def.title} ${hint ?? ''}`, def.id).not.toMatch(/in hand/i)
    }
    expect(command('bottleneck.join').meta?.hint).toBe('The one that is picked joins what is there')
  })

  it('titles “bottleneck.ask” by what a press does: with nobody to ask it reads “Copy the question”, and its second line says that it copies', () => {
    const second = (): string | undefined => {
      const hint = command('bottleneck.ask').meta?.hint
      return typeof hint === 'function' ? hint() : hint
    }
    expect([command('bottleneck.ask').title, second()]).toEqual([PUT_IN_THE_CHAT, 'Puts a question in the agent’s box; nothing is sent'])
    agent.store.setState({ service: 'absent' })
    try {
      expect([command('bottleneck.ask').title, second()]).toEqual([session.COPY_THE_QUESTION, 'Copies a question, to paste into any assistant'])
    } finally {
      agent.store.setState({ service: 'unknown' })
    }
  })

  it('says in the second line of “bottleneck.keep” what its title does not: short enough to stand whole on its row', () => {
    expect(command('bottleneck.keep').meta?.hint).toBe('The change becomes the scenario’s own')
  })

  it('says of writing the what-if into the drawing what Simulate’s command says, as its second line in the palette', () => {
    expect(command('bottleneck.adopt').meta?.hint).toBe(WRITE_WHAT_IF_DOES)
  })

  it('leads the keywords of that command with the other verbs for the act, so the palette finds it by them', () => {
    expect(command('bottleneck.adopt').keywords).toMatch(new RegExp(`^${WRITE_WHAT_IF_FOUND_BY} `))
  })

  it('leave Shift+6, Shift+8 and Shift+9 always able to run: none of the three keys falls through to the plain digit', () => {
    for (const id of ['bottleneck.play.new', 'bottleneck.play.previous', 'bottleneck.play.next']) expect(command(id).enabled, id).toBeUndefined()
  })
})

describe('Shift+8, Shift+9, Shift+Z and the bar’s three', () => {
  it('step the list’s cursor through the session', () => {
    command('bottleneck.play.previous').run()
    command('bottleneck.play.next').run()
    expect(vi.mocked(session.stepPlay).mock.calls).toEqual([[-1], [1]])
  })

  it('try what is in hand, and say the session’s reason while nothing is', () => {
    expect(command('bottleneck.try').enabled?.()).toBe(false)
    expect(unavailable('bottleneck.try')).toBe('Nothing to try yet: this view reads a run of all the work')
    vi.mocked(session.nothingInHand).mockReturnValue(undefined)
    expect(command('bottleneck.try').enabled?.()).toBe(true)
    command('bottleneck.try').run()
    expect(session.tryInHand).toHaveBeenCalledTimes(1)
  })

  it('keep it and begin again only when the session says it can, with its reason otherwise', () => {
    expect(command('bottleneck.keep').enabled?.()).toBe(false)
    expect(unavailable('bottleneck.keep')).toBe('No what-if is shown: try something first')
    vi.mocked(session.cannotKeep).mockReturnValue(session.NOT_A_GAIN)
    expect(unavailable('bottleneck.keep')).toBe('This what-if gets no more done: there is nothing to keep')
    vi.mocked(session.cannotKeep).mockReturnValue(undefined)
    expect(command('bottleneck.keep').enabled?.()).toBe(true)
    command('bottleneck.keep').run()
    expect(session.keep).toHaveBeenCalledTimes(1)
  })

  it('go to the worst moment, prove, take back, adopt, put aside and join through the session’s one action each', () => {
    command('bottleneck.worst').run()
    expect(session.goToWorst).toHaveBeenCalledTimes(1)

    // "Prove it" needs a whole record of the load, and the playbook's own answer that it fits.
    expect(command('bottleneck.prove').enabled?.()).toBe(false)
    expect(unavailable('bottleneck.prove')).toBe('Nothing to try yet: this view reads a run of all the work')
    vi.mocked(session.context).mockReturnValue({} as never)
    expect(unavailable('bottleneck.prove')).toBe('No bottleneck is named for this run: there is nothing to prove')
    vi.mocked(session.plays).mockReturnValue([{ play: PROVE_IT, offer: offer({ button: 'Prove it' }), not: null, tried: null }])
    expect(command('bottleneck.prove').enabled?.()).toBe(true)
    expect(unavailable('bottleneck.prove')).toBeUndefined()
    command('bottleneck.prove').run()
    expect(session.prove).toHaveBeenCalledTimes(1)

    expect(command('bottleneck.adopt').enabled?.()).toBe(false)
    expect(unavailable('bottleneck.adopt')).toBe('No what-if is shown: try something first')
    vi.mocked(session.onStage).mockReturnValue({ id: 'w1', name: 'Six reviewers', changes: [] })
    expect(command('bottleneck.adopt').enabled?.()).toBe(true)
    command('bottleneck.adopt').run()
    expect(session.adopt).toHaveBeenCalledTimes(1)

    command('bottleneck.none').run()
    expect(session.noWhatIf).toHaveBeenCalledTimes(1)
    expect(command('bottleneck.none').checked?.()).toBe(true)

    vi.mocked(session.nothingInHand).mockReturnValue(undefined)
    vi.mocked(session.handNow).mockReturnValue({ of: 4, play: ONE_MORE, offer: offer(), tried: null })
    expect(command('bottleneck.join').enabled?.()).toBe(true)
    command('bottleneck.join').run()
    expect(session.joinPlay).toHaveBeenCalledWith('oneMore')
    command('bottleneck.aside').run()
    expect(session.putAside).toHaveBeenCalledTimes(1)
  })

  it('prove where the playbook offers it, also where the run keeps up, and say the playbook’s own reason where it does not (T5.3 row 1, T5.2)', () => {
    vi.mocked(session.context).mockReturnValue({} as never)
    // The run keeps up: no bottleneck limits what gets done, and the shape most of the waiting is for is named.
    constraint({ none: 'keepsUp', at: 'reviewer', limits: 'leadTime' })
    vi.mocked(session.plays).mockReturnValue([{ play: PROVE_IT, offer: offer({ button: 'Prove it' }), not: null, tried: null }])
    expect(command('bottleneck.prove').enabled?.()).toBe(true)
    command('bottleneck.prove').run()
    expect(session.prove).toHaveBeenCalledTimes(1)

    // The trials were made: the thing fits no more, and the command says what its row says.
    constraint({})
    vi.mocked(session.plays).mockReturnValue([{ play: PROVE_IT, offer: null, not: 'Already tried: the trials stand under Tried.', tried: null }])
    expect(command('bottleneck.prove').enabled?.()).toBe(false)
    expect(unavailable('bottleneck.prove')).toBe('Already tried: the trials stand under Tried')
    // No wait is a tenth of the lead time: nothing is named to try.
    constraint({ none: 'keepsUp', at: null, limits: 'leadTime' })
    vi.mocked(session.plays).mockReturnValue([{ play: PROVE_IT, offer: null, not: 'No wait is a tenth of the lead time.', tried: null }])
    expect(unavailable('bottleneck.prove')).toBe('No wait is a tenth of the lead time')
  })

  it('removes what was kept last only while the scenario has a change of its own', () => {
    expect(command('bottleneck.back').enabled?.()).toBe(false)
    expect(unavailable('bottleneck.back')).toBe('Nothing was kept in this scenario')
  })
})

describe('Shift+Y: go to the bottleneck', () => {
  it('cannot run while none is named, and says so; where the run keeps up it says there is none', () => {
    expect(command('bottleneck.go').enabled?.()).toBe(false)
    expect(unavailable('bottleneck.go')).toBe(NONE_NAMED)
    expect(NONE_NAMED).toBe('No bottleneck is named for this run')
    for (const none of ['lead', 'nothing', 'unknown'] as const) {
      constraint({ none, at: null, limits: 'leadTime' })
      expect(unavailable('bottleneck.go'), none).toBe(NONE_NAMED)
    }
    constraint({ none: 'keepsUp', at: null, limits: 'leadTime' })
    expect(command('bottleneck.go').enabled?.()).toBe(false)
    expect(unavailable('bottleneck.go')).toBe(KEEPS_UP)
    expect(KEEPS_UP).toBe('No bottleneck: it finishes what arrives')
  })

  it('selects the bottleneck and puts the spotlight back; again the second line, then what has room, then round', () => {
    constraint({ at: 'reviewer', second: 'tickets', room: ['merge'] })
    expect(command('bottleneck.go').enabled?.()).toBe(true)
    // The graph of the fixture knows 'reviewer' and 'tickets'; a shape that is gone ('merge') is passed.
    hand = actions({
      selectStation: (id) => {
        if (!fixture.graph.stations.has(id)) return false
        selected.push(id)
        useUI.setState({ selection: { nodeIds: [fixture.graph.stations.get(id)!.nodeId], edgeIds: [] } })
        return true
      },
    })
    registerWhatIfActions(hand)
    command('bottleneck.go').run()
    expect(selected).toEqual(['reviewer'])
    expect(lightChain).toHaveBeenCalledTimes(1)
    command('bottleneck.go').run()
    expect(selected).toEqual(['reviewer', 'tickets'])
    // What has room is gone from the drawing: round to the bottleneck, and the spotlight is put back again.
    command('bottleneck.go').run()
    expect(selected).toEqual(['reviewer', 'tickets', 'reviewer'])
    expect(lightChain).toHaveBeenCalledTimes(2)
  })

  it('begins with the bottleneck when what is selected is not where it went itself: a shape another command or a person selected is no place in its round (T12, check 1: Alt+G twice, then Shift+Y)', () => {
    constraint({ at: 'reviewer', second: 'tickets', room: [] })
    // Alt+G went to the second line: it is the one thing selected when Shift+Y is pressed.
    useUI.setState({ selection: { nodeIds: ['tickets'], edgeIds: [] } })
    command('bottleneck.go').run()
    expect(selected).toEqual(['reviewer'])
    expect(lightChain).toHaveBeenCalledTimes(1)
    // Again, with the shape it went to still selected: the second line.
    command('bottleneck.go').run()
    expect(selected).toEqual(['reviewer', 'tickets'])
    // A person selects another shape, then the bottleneck itself: each time the next press is the first of a round.
    useUI.setState({ selection: { nodeIds: ['reviewer'], edgeIds: [] } })
    command('bottleneck.go').run()
    expect(selected).toEqual(['reviewer', 'tickets', 'reviewer'])
    expect(lightChain).toHaveBeenCalledTimes(2)
  })

  it('goes, where the run keeps up, to the shape most of the waiting is for', () => {
    constraint({ none: 'keepsUp', at: 'reviewer', limits: 'leadTime', second: null, room: [] })
    expect(command('bottleneck.go').enabled?.()).toBe(true)
    command('bottleneck.go').run()
    expect(selected).toEqual(['reviewer'])
  })
})

describe('the tab’s commands', () => {
  it('open one of the five in the tab and bring the tab forward', () => {
    const ids = ['bottleneck.find', 'bottleneck.most', 'bottleneck.pace', 'bottleneck.add', 'bottleneck.again']
    ids.forEach((id, index) => {
      useUI.setState({ sidePanel: 'design' })
      command(id).run()
      expect(useBottleneck.getState().asked, id).toMatchObject({ of: index + 1, tick: index + 1 })
      expect(useUI.getState().sidePanel, id).toBe('view')
    })
  })

  it('ask for the picker (Shift+6) once a run of the load is read, and say why before', () => {
    command('bottleneck.play.new').run()
    expect(useTab.getState().picker).toBe(0)
    expect(toasts()).toEqual(['Nothing to try yet: this view reads a run of all the work.'])
    vi.mocked(session.context).mockReturnValue({} as never)
    command('bottleneck.play.new').run()
    expect(useTab.getState().picker).toBe(1)
    expect(useUI.getState().sidePanel).toBe('view')
  })

  it('put the keyboard on the number of what is in hand (Shift+Q), once that has a what-if that sets one', () => {
    expect(unavailable('bottleneck.play.edit')).toBe('Nothing to try yet: this view reads a run of all the work')
    vi.mocked(session.context).mockReturnValue({} as never)
    // Nothing in hand: the session's reason.
    vi.mocked(session.nothingInHand).mockReturnValue(session.NOTHING_TO_TRY)
    expect(unavailable('bottleneck.play.edit')).toBe('Nothing to try here')
    vi.mocked(session.nothingInHand).mockReturnValue(undefined)
    vi.mocked(session.handNow).mockReturnValue({ of: 4, play: ONE_MORE, offer: offer(), tried: null })
    expect(command('bottleneck.play.edit').enabled?.()).toBe(false)
    expect(unavailable('bottleneck.play.edit')).toBe(TRY_IT_FIRST)
    expect(TRY_IT_FIRST).toBe('Try it first: this changes the number its what-if sets')

    const scenario = useDoc.getState().addScenario({ name: 'A busy morning', load: 'stream' })
    useUI.getState().setScenario(scenario)
    const hours: ScenarioChange = { target: AT, set: { hours: 'always' } }
    useDoc.getState().setWhatIf(scenario, { id: 'w1', name: 'Open when work is waiting', changes: [hours] })
    vi.mocked(session.handNow).mockReturnValue({ of: 4, play: ONE_MORE, offer: offer(), tried: tried({ whatIf: 'w1' }) })
    expect(unavailable('bottleneck.play.edit')).toBe(NO_NUMBER)

    useDoc.getState().setWhatIf(scenario, { id: 'w2', name: 'One more at once', changes: [{ target: AT, set: { workers: 2 } }] })
    vi.mocked(session.handNow).mockReturnValue({ of: 4, play: ONE_MORE, offer: offer(), tried: tried({ whatIf: 'w2' }) })
    expect(command('bottleneck.play.edit').enabled?.()).toBe(true)
    command('bottleneck.play.edit').run()
    expect(hand.putOnStage).toHaveBeenCalledWith('w2')
    expect(useTab.getState().editing).toBe('oneMore')
    // Its heading is unfolded, and not asked for: the keyboard is the number's, not the heading's.
    expect(useTab.getState().folds[scenario]).toEqual({ 4: true })
    expect(useBottleneck.getState().asked).toBeNull()
    expect(useUI.getState().sidePanel).toBe('view')

    // An example's own what-if stands in the thing's place before it was run in this session: the file marks it.
    useDoc.getState().setWhatIf(scenario, { id: 'w3', name: 'Six reviewers', play: 'oneMore', changes: [{ target: AT, set: { workers: 6 } }] })
    vi.mocked(session.handNow).mockReturnValue({ of: 4, play: ONE_MORE, offer: offer(), tried: null })
    expect(command('bottleneck.play.edit').enabled?.()).toBe(true)
    command('bottleneck.play.edit').run()
    expect(hand.putOnStage).toHaveBeenLastCalledWith('w3')
  })

  it('change the number of a thing whose own what-if is on the stage, though the playbook offers it no more (T5.4: the cursor on a tried row)', () => {
    vi.mocked(session.context).mockReturnValue({} as never)
    const scenario = useDoc.getState().addScenario({ name: 'A busy week', load: 'stream' })
    useUI.getState().setScenario(scenario)
    const two: WhatIf = { id: 'w2', name: 'Two agents at once', play: 'startLess', changes: [{ target: AT, set: { workers: 2 } }] }
    useDoc.getState().setWhatIf(scenario, two)
    useRun.setState({ whatIf: 'w2' })
    // As the session answers with the cursor on a tried row: in hand, not offered ("This what-if already has this."), its what-if on the stage.
    const row = { play: START_LESS, offer: null, not: ALREADY_IN_WHAT_IF, tried: tried({ whatIf: 'w2', name: 'Two agents at once', play: 'startLess' }) }
    vi.mocked(session.plays).mockReturnValue([row])
    vi.mocked(session.handNow).mockReturnValue({ of: 3, play: START_LESS, offer: null, tried: row.tried })
    vi.mocked(session.nothingInHand).mockReturnValue(ALREADY_IN_WHAT_IF)
    vi.mocked(session.onStage).mockReturnValue(two)
    vi.mocked(session.playOnStage).mockReturnValue('startLess')

    expect(unavailable('bottleneck.play.edit')).toBeUndefined()
    expect(command('bottleneck.play.edit').enabled?.()).toBe(true)
    command('bottleneck.play.edit').run()
    expect(useTab.getState().editing).toBe('startLess')
    expect(useTab.getState().folds[scenario]).toEqual({ 3: true })
    expect(useUI.getState().sidePanel).toBe('view')
    // It is on the stage already: nothing is put there again.
    expect(hand.putOnStage).not.toHaveBeenCalled()
    // Trying it again is still not offered, with the playbook's reason: only the number is another question.
    expect(command('bottleneck.try').enabled?.()).toBe(false)
    expect(unavailable('bottleneck.try')).toBe(ALREADY_IN_WHAT_IF.slice(0, -1))
  })

  it('change, right after a Try, the number of the thing that was just tried: the rule has moved on to the next thing in hand (T5.4: "for less … the cursor is offered on the play’s number")', () => {
    vi.mocked(session.context).mockReturnValue({} as never)
    const scenario = useDoc.getState().addScenario({ name: 'A busy week', load: 'stream' })
    useUI.getState().setScenario(scenario)
    const two: WhatIf = { id: 'w2', name: 'Two agents at once', play: 'startLess', changes: [{ target: AT, set: { workers: 2 } }] }
    useDoc.getState().setWhatIf(scenario, two)
    useRun.setState({ whatIf: 'w2' })
    const triedRow = tried({ whatIf: 'w2', name: 'Two agents at once', play: 'startLess' })
    vi.mocked(session.plays).mockReturnValue([
      { play: ONE_MORE, offer: offer(), not: null, tried: null },
      { play: START_LESS, offer: null, not: ALREADY_IN_WHAT_IF, tried: triedRow },
    ])
    // In hand by the rule: the next thing, which has no what-if yet.
    vi.mocked(session.handNow).mockReturnValue({ of: 4, play: ONE_MORE, offer: offer(), tried: null })
    vi.mocked(session.nothingInHand).mockReturnValue(undefined)
    vi.mocked(session.onStage).mockReturnValue(two)
    vi.mocked(session.playOnStage).mockReturnValue('startLess')

    expect(command('bottleneck.play.edit').enabled?.()).toBe(true)
    command('bottleneck.play.edit').run()
    expect(useTab.getState().editing).toBe('startLess')
    expect(useTab.getState().folds[scenario]).toEqual({ 3: true })
    expect(hand.putOnStage).not.toHaveBeenCalled()

    // A what-if the agent made beside the thing's own stands in a row of its own: that row takes the keyboard.
    const agents: WhatIf = { id: 'w9', name: 'Three agents at once', play: 'startLess', by: 'agent', changes: [{ target: AT, set: { workers: 3 } }] }
    useDoc.getState().setWhatIf(scenario, agents)
    vi.mocked(session.onStage).mockReturnValue(agents)
    command('bottleneck.play.edit').run()
    expect(useTab.getState().editing).toBe('w9')

    // What is on the stage sets no number of how many at once (a step taken out has no limit; hours are no number):
    // the thing in hand is asked, and says what it lacks.
    const skip: WhatIf = { id: 'w3', name: 'No human review', play: 'takeOut', changes: [{ target: AT, set: { by: 'code', workers: 0, hours: 'always' } }] }
    useDoc.getState().setWhatIf(scenario, skip)
    const TAKE_OUT: Play = { ...ONE_MORE, id: 'takeOut', name: 'Take the step out' }
    vi.mocked(session.onStage).mockReturnValue(skip)
    vi.mocked(session.playOnStage).mockReturnValue('takeOut')
    expect(command('bottleneck.play.edit').enabled?.()).toBe(false)
    expect(unavailable('bottleneck.play.edit')).toBe(TRY_IT_FIRST)
    // With the cursor on that row itself: it sets no number.
    vi.mocked(session.handNow).mockReturnValue({ of: 4, play: TAKE_OUT, offer: null, tried: tried({ whatIf: 'w3', name: 'No human review', play: 'takeOut' }) })
    vi.mocked(session.nothingInHand).mockReturnValue(ALREADY_IN_WHAT_IF)
    expect(unavailable('bottleneck.play.edit')).toBe(NO_NUMBER)
    expect(NO_NUMBER).toBe('The one that is picked sets no number of how many at once')
  })

  it('say which row of the tab Shift+Q is about, for the row’s menu that shows the chord: the row whose number takes the keyboard; where the command only says why, the row in hand', () => {
    // No run of a load, nothing in hand: no row.
    expect(rowToEdit()).toBeNull()
    vi.mocked(session.context).mockReturnValue({} as never)
    const scenario = useDoc.getState().addScenario({ name: 'A busy week', load: 'stream' })
    useUI.getState().setScenario(scenario)
    const two: WhatIf = { id: 'w2', name: 'Two agents at once', play: 'startLess', changes: [{ target: AT, set: { workers: 2 } }] }
    useDoc.getState().setWhatIf(scenario, two)
    useRun.setState({ whatIf: 'w2' })
    vi.mocked(session.plays).mockReturnValue([
      { play: ONE_MORE, offer: offer(), not: null, tried: null },
      { play: START_LESS, offer: null, not: ALREADY_IN_WHAT_IF, tried: tried({ whatIf: 'w2', name: 'Two agents at once', play: 'startLess' }) },
    ])
    // Right after a Try: the rule has put another thing in hand, and the press goes to the row on the stage.
    vi.mocked(session.handNow).mockReturnValue({ of: 4, play: ONE_MORE, offer: offer(), tried: null })
    vi.mocked(session.nothingInHand).mockReturnValue(undefined)
    vi.mocked(session.onStage).mockReturnValue(two)
    vi.mocked(session.playOnStage).mockReturnValue('startLess')
    expect(rowToEdit()).toBe('startLess')
    // "No what-if" on the stage: the command can only say why, of the row in hand.
    useRun.setState({ whatIf: null })
    vi.mocked(session.onStage).mockReturnValue(null)
    vi.mocked(session.playOnStage).mockReturnValue(null)
    expect(unavailable('bottleneck.play.edit')).toBe(TRY_IT_FIRST)
    expect(rowToEdit()).toBe('oneMore')
    // Nothing in hand and nothing on the stage: no row shows the chord.
    vi.mocked(session.handNow).mockReturnValue({ of: 5, play: null, offer: null, tried: null })
    expect(rowToEdit()).toBeNull()
  })

  it('show what was tried, fold the card, and send a stream', () => {
    command('bottleneck.tried').run()
    expect(focusDock).toHaveBeenCalledTimes(1)
    expect(useBottleneck.getState().cardFolded).toBe(false)
    command('bottleneck.card').run()
    expect(useBottleneck.getState().cardFolded).toBe(true)
    command('bottleneck.card').run()
    expect(useBottleneck.getState().cardFolded).toBe(false)
    command('bottleneck.load.stream').run()
    expect(hand.sendStream).toHaveBeenCalledTimes(1)
  })
})

describe('the agent and the text', () => {
  it('put the view’s first suggestion in the agent’s box, or the question of the idea in hand', () => {
    command('bottleneck.ask').run()
    expect(session.askAgent).toHaveBeenLastCalledWith(suggestions[0])
    expect(suggestions[0]).toBe('What holds this factory back, and what would you try first?')
    const idea = offer({ makes: 'idea', button: PUT_IN_THE_CHAT, ask: 'Draw an on-call reviewer beside Reviewer who works all hours, and try it' })
    vi.mocked(session.handNow).mockReturnValue({ of: 2, play: { ...ONE_MORE, id: 'coverHours', of: 2, name: 'Cover the closed hours' }, offer: idea, tried: null })
    command('bottleneck.ask').run()
    expect(session.askAgent).toHaveBeenLastCalledWith('Draw an on-call reviewer beside Reviewer who works all hours, and try it')
  })

  it('copy the bottleneck as its one writer says it, for a person, and say so when there is nothing yet', async () => {
    expect(command('bottleneck.copy').enabled?.()).toBe(false)
    expect(unavailable('bottleneck.copy')).toBe('Nothing to try yet: this view reads a run of all the work')
    const { run, graph, reader, doc, scenario } = fixture
    const ctx = { run, graph, reader, doc, scenario, whatIf: null, verdict: { kind: 'fallsBehind', tone: 'bad', say: '' }, constraint: AT_REVIEWER, findings: [], tried: [], kept: [], adopted: null }
    vi.mocked(session.context).mockReturnValue(ctx as never)
    expect(command('bottleneck.copy').enabled?.()).toBe(true)

    // The writer has nothing to say yet: nothing is copied, and the command says so.
    const written: string[] = []
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (text: string) => void written.push(text) } })
    await command('bottleneck.copy').run()
    await Promise.resolve()
    expect(written).toEqual([])
    expect(toasts()).toEqual([`${NOTHING_TO_COPY}.`])

    vi.mocked(bottleneckDocument).mockReturnValue('# The bottleneck\n\nThe bottleneck is Reviewer: too few at once.')
    useUI.setState({ toasts: [] })
    command('bottleneck.copy').run()
    await vi.waitFor(() => expect(written).toHaveLength(1))
    expect(written[0]).toContain('The bottleneck is Reviewer: too few at once.')
    // With nothing beside the run, the verdict is the run's own: made as the card and the export make it.
    expect(vi.mocked(verdict)).toHaveBeenLastCalledWith(run, graph, reader, null)
    expect(vi.mocked(bottleneckDocument)).toHaveBeenLastCalledWith(run, graph, reader, vi.mocked(verdict).mock.results.at(-1)?.value, { doc, scenario, trials: [] })
    await vi.waitFor(() => expect(toasts()).toEqual(['Copied the bottleneck as text.']))
  })

  it('hand the copy the card’s verdict: made against the record the stage holds beside the run, so that it says "Still falls behind" as the card and the export do', async () => {
    const { run, graph, reader, doc, scenario } = fixture
    const ctx = { run, graph, reader, doc, scenario, whatIf: null, verdict: { kind: 'fallsBehind', tone: 'bad', say: 'Falls behind at Reviewer' }, constraint: AT_REVIEWER, findings: [], tried: [], kept: [], adopted: null }
    vi.mocked(session.context).mockReturnValue(ctx as never)
    // The run is compared with another record, as with a what-if on the stage.
    const beside = lineAtReviewer().run
    useRun.setState({ comparing: { what: 'noWhatIf', name: 'No what-if', summary: { totals: beside.totals } as never, run: beside } })
    const still: Verdict = { kind: 'fallsBehind', tone: 'bad', say: 'Still falls behind at Reviewer' }
    vi.mocked(verdict).mockReturnValueOnce(still)
    vi.mocked(bottleneckDocument).mockReturnValue('Still falls behind at Reviewer.')
    const written: string[] = []
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (text: string) => void written.push(text) } })
    command('bottleneck.copy').run()
    await vi.waitFor(() => expect(written).toHaveLength(1))
    expect(vi.mocked(verdict)).toHaveBeenLastCalledWith(run, graph, reader, beside)
    // The document is handed that verdict, not the playbook's own (which is made with nothing beside it).
    expect(vi.mocked(bottleneckDocument)).toHaveBeenLastCalledWith(run, graph, reader, still, { doc, scenario, trials: [] })
  })

  it('hand the copy the two counts of a line that moved, as the card and the tab count them, with a what-if on the stage beside the record it is compared with', async () => {
    const { run, graph, reader, doc, scenario } = fixture
    const other = lineAtReviewer()
    const whatIf: WhatIf = { id: 'w2', name: 'Two agents at once', play: 'startLess', changes: [{ target: AT, set: { workers: 2 } }] }
    const ctx = { run, graph, reader, doc, scenario, whatIf, verdict: { kind: 'fallsBehind', tone: 'bad', say: 'Falls behind at Reviewer' }, constraint: AT_REVIEWER, findings: [], tried: [], kept: [], adopted: null }
    vi.mocked(session.context).mockReturnValue(ctx as never)
    // Both records are held, whole: the run on the stage and "No what-if", each with its reader.
    useRun.setState({ run, status: 'ready', whatIf: 'w2', comparing: { what: 'noWhatIf', name: 'No what-if', summary: { totals: other.run.totals } as never, run: other.run } })
    vi.mocked(baselineReader).mockReturnValue(other.reader)
    vi.mocked(bottleneckDocument).mockReturnValue('Less gets done: 97, was 108. The line moved to Coding agents: 546 in line, was 185.')
    // What was tried is listed from the dock's own rows, a round before under the line the drawing gives it.
    const rounds = [tried({ whatIf: 'w2', name: 'Two agents at once', play: 'startLess' }), tried({ name: 'No what-if', play: null, before: 'Before, on top of Reviewers: works all hours:' })]
    vi.mocked(triedWithDrawing).mockReturnValue(rounds)
    const written: string[] = []
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (text: string) => void written.push(text) } })
    command('bottleneck.copy').run()
    await vi.waitFor(() => expect(written).toHaveLength(1))
    // The pieces of work in line at the end of each run, at the shape work waited at for longest in the run on the stage.
    const at = run.totals.bottleneck!
    const lines = { now: inLineAt(run, graph, reader, at, run.ended), was: inLineAt(other.run, graph, other.reader, at, other.run.ended) }
    expect(lines.now).toBeGreaterThan(0)
    expect(vi.mocked(bottleneckDocument)).toHaveBeenLastCalledWith(run, graph, reader, expect.anything(), { doc, scenario, trials: rounds, lines })
    vi.mocked(triedWithDrawing).mockReturnValue([])

    // While the record it is compared with is not held, the document is asked without them and ends at the shape's name.
    const later = lineAtReviewer()
    vi.mocked(session.context).mockReturnValue({ ...ctx, run: later.run, reader: later.reader } as never)
    vi.mocked(baselineReader).mockReturnValue(null)
    useRun.setState({ run: later.run, comparing: { what: 'noWhatIf', name: 'No what-if', summary: { totals: other.run.totals } as never, run: null } })
    command('bottleneck.copy').run()
    await vi.waitFor(() => expect(written).toHaveLength(2))
    expect(vi.mocked(bottleneckDocument)).toHaveBeenLastCalledWith(later.run, graph, later.reader, expect.anything(), { doc, scenario, trials: [] })
  })
})
