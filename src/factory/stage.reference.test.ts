import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CLASSIC_THEME } from '../art/registry'
import { scenariosOf } from '../model/factory'
import type { ID } from '../model/types'
import { loadSample } from '../samples/index'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { shiftsOf, workersAt } from './engine'
import { factoryGraph, playhead, runBeats, runReader, useRun } from './runStore'
import { advancePlayback, connectorLook, hideRun, stageLeast, stageMoment, stagePicture, stageTies, stageWaits, stationLook, waitCard } from './stage'
import { waitingAt } from './waits'
import type { Constraint } from './waits'

/**
 * The stage and the one reader of what work waits for together (ai-factory-toc.md, T10 row 5, item 1; T12, check
 * 3), on the reference as it ships: "An approval that waits over a weekend", the lead in steps in Build. The three
 * signs are there at the step where the ask reaches Inbox, and not at the step before; under the lens Waiting a
 * sign leaves its text to the line under its shape and keeps it where that line has nothing to say;
 * and at the end what held the lead is still on the drawing. Nothing here is a stand-in: the
 * record is the engine's, the reader is `src/factory/waits`, the words are its own.
 */

const FRAME = 1 / 60
const run = () => useRun.getState()

function watch(seconds: number): void {
  for (let i = 0; i < Math.round(seconds / FRAME); i++) advancePlayback(FRAME, true)
}

const nodeNamed = (label: string): ID => {
  const found = Object.values(useDoc.getState().doc.nodes).find((node) => node.label === label)
  if (!found) throw new Error(`the reference has a shape "${label}"`)
  return found.id
}
const looks = (): Record<string, string> => {
  const { doc } = useDoc.getState()
  for (const id of Object.keys(doc.edges)) connectorLook(id)
  const signs: Record<string, string> = {}
  for (const node of Object.values(doc.nodes)) {
    const sign = stationLook(node.id).wait
    if (sign) signs[node.label] = `${sign.sign} ${sign.cause} ${sign.line ? 'line' : 'held'}${sign.keeps ? ' lock' : ''}${sign.past ? ' past' : ''}: ${sign.text}`
  }
  return signs
}
const ties = (): string[] => {
  const { doc } = useDoc.getState()
  return Object.values(doc.edges)
    .filter((edge) => connectorLook(edge.id).tie !== undefined)
    .map((edge) => `${doc.nodes[edge.source.nodeId].label} > ${doc.nodes[edge.target.nodeId].label}: ${connectorLook(edge.id).tie?.toward} ${connectorLook(edge.id).tie?.end}`)
    .sort()
}
/** The shape of the drawing with this name, as the run knows it. */
const stationNamed = (label: string): string => {
  const found = [...factoryGraph().stations.values()].find((station) => station.label === label)
  if (!found) throw new Error(`the drawing has a shape "${label}"`)
  return found.id
}
/** A bottleneck named at a shape, as a view hands one to the store once it has read the record. */
const namedAt = (at: string, kind: Constraint['kind']): Constraint => ({ none: null, at, seenAt: null, kind, rule: false, limits: 'done', share: 0.5, closedShare: 0, also: null, second: null, room: [], moment: 0, usual: false })
/** The step of the scenario in hand with this title, as a beat of the run. */
const beatTitled = (title: string): number => {
  const index = runBeats().findIndex((beat) => beat.title === title)
  if (index < 0) throw new Error(`the scenario has a step "${title}"`)
  return index
}
/** The step at which the lead agent asks a person, and the next, at which its ask reaches Inbox. */
const ASKS = 'Needs a sign-off'
const REACHES = 'Into the inbox'

/**
 * An example on the stage with one of its scenarios in hand: its lead in steps in Build, or its load in time in
 * Simulate at a moment ('end': where its record ends), with one of the scenario's what-ifs where one is named.
 */
function open(sample: string, name: string, at?: number | 'end', whatIf?: string): void {
  const doc = loadSample(sample, CLASSIC_THEME)
  if (!doc) throw new Error(`the example "${sample}" ships with the app`)
  useDoc.getState().setDocument(doc)
  watch(0.5)
  const scenario = scenariosOf(useDoc.getState().doc).find((one) => one.name === name)
  if (!scenario) throw new Error(`the example "${sample}" ships with "${name}"`)
  useUI.setState({ scenarioId: scenario.id })
  watch(0.5)
  if (at === undefined) {
    run().ensure()
    watch(0.5)
    return
  }
  useUI.getState().setFactoryView('simulate')
  run().setPart('load')
  run().setMotion('time')
  if (whatIf !== undefined) {
    const tried = scenario.whatIfs?.find((one) => one.name === whatIf)
    if (!tried) throw new Error(`"${name}" ships with the what-if "${whatIf}"`)
    run().setWhatIf(tried.id)
  }
  run().ensure()
  // A long load is worked out in slices, a frame at a time.
  for (let i = 0; i < 400 && run().status !== 'ready'; i++) watch(0.5)
  expect(run().status).toBe('ready')
  expect(run().run?.part).toBe('load')
  run().seek(at === 'end' ? run().run!.ended : at)
  watch(0.5)
}

beforeEach(() => {
  vi.useFakeTimers()
  useUI.setState({
    appMode: 'factory',
    factoryView: 'build',
    scenarioId: null,
    toasts: [],
    lens: { build: 'none', story: 'none', simulate: 'none', observe: 'none', bottleneck: 'none', movie: 'none', phases: 'none' },
    selection: { nodeIds: [], edgeIds: [] },
    hoveredNodeId: null,
    hoveredEdgeId: null,
    presenting: false,
    exporting: false,
    shownNodeIds: null,
    shownBy: null,
    waits: true,
    waitCard: null,
  })
  useRun.setState({ speed: 1, motion: 'beats', lightBeats: false, cameraHeld: false, lensGroups: null, spotlight: null, caption: null, constraint: null })
})

afterEach(() => {
  hideRun(false)
  if (run().playing) run().pause()
  vi.useRealTimers()
})

describe('the reference, "An approval that waits over a weekend", the lead in steps in Build', () => {
  beforeEach(() => open('agent-platform-2027', 'An approval that waits over a weekend'))

  it('has the three signs and their tie at the step where the ask reaches Inbox, and not at the step before', () => {
    expect(run().run?.part).toBe('lead')
    expect(run().motion).toBe('beats')
    const before = beatTitled(ASKS)
    const reaches = beatTitled(REACHES)
    expect(reaches).toBeGreaterThan(before)

    run().seekBeat(before)
    watch(0.2)
    const earlier = looks()
    expect(earlier['Inbox']).toBeUndefined()
    expect(earlier['Reviewer']).toBeUndefined()

    run().seekBeat(reaches)
    watch(0.2)
    const signs = looks()
    // A dotted sign with the hourglass and the lock on the asker, which says how long; a hatched one on the inbox;
    // a filled one with the moon on who serves it, closed over the weekend.
    expect(signs['Lead agent']).toMatch(/^waits answer held lock: waits \d+(\.\d+)? (h|days?)$/)
    expect(signs['Inbox']).toBe('waits closed line: in line')
    // (No work stands in line at Reviewer itself: its line is the inbox's.)
    expect(signs['Reviewer']).toBe('holds closed held: closed · holds up 1')
    // Ask a person, the tool the ask goes through, is on the tie and carries no sign of its own.
    expect(signs['Ask a person']).toBeUndefined()
    expect(Object.keys(signs).sort()).toEqual(['Inbox', 'Lead agent', 'Reviewer'])
    // The dashes go from the asker by Ask a person and Inbox to Reviewer, and end in a bar there.
    expect(ties()).toEqual(['Ask a person > Inbox: to null', 'Inbox > Reviewer: to bar', 'Lead agent > Ask a person: to null'])
    expect(stageTies()).toEqual([])
    expect(stageWaits()).toMatchObject({ any: true, shown: null })
    expect(stageWaits().causes).toContain('closed')
    // The sign that beats is the one of what holds the lead; at rest every sign stands at its fullest.
    expect(stationLook(nodeNamed('Reviewer')).wait).toMatchObject({ pace: false, beat: 1, past: false, never: false, tone: 'plain' })
    // The card of each, in the reader's own words.
    expect(waitCard({ node: nodeNamed('Reviewer') })?.title).toMatch(/Reviewer/)
    expect(waitCard({ node: nodeNamed('Lead agent') })?.title).toMatch(/Lead agent/)
    expect(waitCard({ node: nodeNamed('Conversation') })).toBeNull()
  })

  it('shows them when the glide of that step is over, not while the ask is on its way; and the step rests two beats while P plays', () => {
    const reaches = beatTitled(REACHES)
    run().seekBeat(reaches - 1)
    watch(0.2)
    const was = looks()
    run().stepForward()
    // Half way through the glide: what was shown before, and no sign yet on Inbox.
    for (let i = 0; i < 27; i++) {
      advancePlayback(FRAME, true)
      looks()
    }
    expect(run().beat).toBe(reaches)
    expect(looks()).toEqual(was)
    for (let i = 0; i < 40; i++) {
      advancePlayback(FRAME, true)
      looks()
    }
    expect(Object.keys(looks()).sort()).toEqual(['Inbox', 'Lead agent', 'Reviewer'])
    // While P plays the sign on Reviewer beats, and the step rests for two beats of it at least (R9).
    run().seekBeat(reaches - 1)
    watch(0.2)
    looks()
    run().play()
    let onStage = 0
    let left = 0
    for (let i = 0; i < 1200 && run().beat <= reaches; i++) {
      advancePlayback(FRAME, true)
      looks()
      if (run().beat !== reaches) continue
      onStage += FRAME
      const beat = stationLook(nodeNamed('Reviewer')).wait?.beat
      if (beat !== undefined && beat < 1) left++
    }
    run().pause()
    // 0.9 s of glide and two beats of 1.6 s of rest.
    expect(onStage).toBeGreaterThan(0.9 + 3.2 - 0.1)
    expect(left).toBeGreaterThan(150)
  })

  it('under the lens Waiting a sign drops its text where the line under its shape says it and keeps it where that line has nothing to say; nothing with the signs off', () => {
    run().seekBeat(beatTitled(REACHES))
    watch(0.2)
    /** How long the lead's wait lasts in all, as its sign says it under another lens ("waits 2.6 days"). */
    const lasts = /^waits answer held lock: waits (.+)$/.exec(looks()['Lead agent'])?.[1]
    expect(lasts).toMatch(/^\d+(\.\d+)? (h|days?)$/)
    useUI.getState().setLens('waiting')
    watch(0.2)
    const under = looks()
    expect(Object.keys(under).sort()).toEqual(['Inbox', 'Lead agent', 'Reviewer'])
    // The line under the shape says what the sign leaves out (T2.6): the lead keeps its place while its ask is
    // out, which the record calls work and the picture counts as none held; and how long that lasts in all.
    const lead = nodeNamed('Lead agent')
    expect(stagePicture()?.stations.get(lead)).toMatchObject({ held: 0 })
    expect(stationLook(lead).badge?.text).toBe(`1 held for an answer, ${lasts}`)
    expect(under['Lead agent']).toBe('waits answer held lock: null')
    // The ask has only just come to stand in the inbox: its line says the work and no time (a wait of under a second).
    expect(stationLook(nodeNamed('Inbox')).badge?.text).toBe('1 waiting')
    expect(under['Inbox']).toBe('waits closed line: null')
    // Nothing stands at Reviewer itself, so the lens's line has nothing to say there, and its sign still says why
    // it holds the lead up: one place says a thing, and no thing is said nowhere.
    expect(stationLook(nodeNamed('Reviewer')).badge).toBeNull()
    expect(under['Reviewer']).toBe('holds closed held: closed · holds up 1')
    // The line is the lens's, not the signs': it says the same with the signs turned off.
    useUI.setState({ waits: false })
    watch(0.2)
    expect(looks()).toEqual({})
    expect(stationLook(lead).badge?.text).toBe(`1 held for an answer, ${lasts}`)
    useUI.setState({ waits: true })
    watch(0.2)
    useUI.getState().setLens('none')
    useUI.setState({ waits: false })
    watch(0.2)
    expect(looks()).toEqual({})
    expect(ties()).toEqual([])
    useUI.setState({ waits: true })
    watch(0.2)
    expect(Object.keys(looks()).sort()).toEqual(['Inbox', 'Lead agent', 'Reviewer'])
  })

  it('passes on the moment its signs are of: the arrival of the step\'s last move, later than the playhead\'s time where a hop takes time; null before the first step', () => {
    const record = run().run!
    const beats = runBeats()
    const endOf = new Map(record.spans.map((span) => [span.id, span.end]))
    /** The arrival of the last move of a step; a step with no move keeps the moment of the one before it. */
    const arrives = (index: number): number | null => {
      for (let i = index; i >= 0; i--) if (beats[i].moves.length > 0) return Math.max(...beats[i].moves.map((id) => endOf.get(id)!))
      return null
    }
    // Before the first step nothing has arrived anywhere: no moment.
    expect(run().beat).toBe(-1)
    expect(stageMoment()).toBeNull()
    /** The shapes that carry a "holds work up" sign of a wait that stands now. */
    const holding = (): string[] =>
      Object.entries(looks())
        .filter(([, sign]) => sign.startsWith('holds') && !sign.includes(' past'))
        .map(([label]) => label)
        .sort()
    let later = 0
    let waited = 0
    for (let index = 0; index < beats.length; index++) {
      run().seekBeat(index)
      watch(0.1)
      const moment = stageMoment()
      expect(moment).toBe(arrives(index))
      expect(moment).not.toBeNull()
      expect(moment!).toBeGreaterThanOrEqual(playhead().time)
      if (moment! > playhead().time) later++
      // One moment and one bar: asked at that moment with the stage's bar, the reader
      // names the very shapes that carry a "holds work up" sign, at every step. This is what Alt+G asks.
      const stops = waitingAt(record, factoryGraph(), runReader()!, moment!, { scope: '', least: stageLeast(), orVisit: true }).stops
      const named = stops.map((one) => useDoc.getState().doc.nodes[one.at]?.label ?? one.at).sort()
      expect(holding()).toEqual(named)
      if (named.length > 0) waited++
    }
    // The two moments differ at steps of this lead, and its wait is among the steps.
    expect(later).toBeGreaterThan(0)
    expect(waited).toBeGreaterThan(0)
    // The step before the ask reaches Inbox: its hop takes time, and the signs are of its end.
    const reaches = beatTitled(REACHES)
    run().seekBeat(reaches)
    watch(0.1)
    expect(stageMoment()).toBe(arrives(reaches))
    expect(holding()).toEqual(['Reviewer'])
    // The same with the signs turned off: the key keeps its moment as it keeps its bar.
    useUI.setState({ waits: false })
    expect(stageMoment()).toBe(arrives(reaches))
    useUI.setState({ waits: true })
  })

  it('through the glide of a step its moment is still that of the step before, as its signs are', () => {
    const record = run().run!
    const beats = runBeats()
    const endOf = new Map(record.spans.map((span) => [span.id, span.end]))
    const arrives = (index: number): number => Math.max(...beats[index].moves.map((id) => endOf.get(id)!))
    const reaches = beatTitled(REACHES)
    expect(beats[reaches].moves.length).toBeGreaterThan(0)
    expect(beats[reaches - 1].moves.length).toBeGreaterThan(0)
    run().seekBeat(reaches - 1)
    watch(0.2)
    expect(stageMoment()).toBe(arrives(reaches - 1))
    run().stepForward()
    for (let i = 0; i < 27; i++) {
      advancePlayback(FRAME, true)
      looks()
    }
    // Half way: the step in hand is the next one, and nothing of it has arrived yet.
    expect(run().beat).toBe(reaches)
    expect(stageMoment()).toBe(arrives(reaches - 1))
    expect(looks()['Reviewer']).toBeUndefined()
    for (let i = 0; i < 40; i++) {
      advancePlayback(FRAME, true)
      looks()
    }
    expect(stageMoment()).toBe(arrives(reaches))
    expect(looks()['Reviewer']).toBe('holds closed held: closed · holds up 1')
    // And through the glide of the step after it, while its signs stay.
    run().stepForward()
    for (let i = 0; i < 27; i++) {
      advancePlayback(FRAME, true)
      looks()
    }
    expect(run().beat).toBe(reaches + 1)
    expect(stageMoment()).toBe(arrives(reaches))
    expect(looks()['Reviewer']).toBe('holds closed held: closed · holds up 1')
  })

  it('leaves what held the lead on the drawing at the end, still, each with how long', () => {
    run().seekBeat(runBeats().length - 1)
    watch(0.2)
    const signs = looks()
    expect(signs['Lead agent']).toMatch(/^waits answer held lock past: waited \d+(\.\d+)? (h|days?)$/)
    expect(signs['Reviewer']).toMatch(/^holds closed (line|held) past: closed · \d+(\.\d+)? (h|days?)$/)
    for (const node of Object.values(useDoc.getState().doc.nodes)) expect(stationLook(node.id).wait?.beat ?? 1).toBe(1)
    // The tie of the last wait it passed stays on the drawing.
    expect(ties()).toContain('Inbox > Reviewer: to bar')
    // Under the lens Waiting the line has nothing to say of a wait that is over (no work stands there now), so the
    // two signs keep their text: "waited 2.6 days" is still said. In Simulate and
    // Bottleneck, which open with that lens, as in Build.
    for (const view of ['build', 'simulate', 'bottleneck'] as const) {
      useUI.getState().setFactoryView(view)
      useUI.getState().setLens('waiting')
      watch(0.2)
      expect(useUI.getState().lens[view]).toBe('waiting')
      expect(stationLook(nodeNamed('Lead agent')).badge).toBeNull()
      expect(stationLook(nodeNamed('Reviewer')).badge).toBeNull()
      const under = looks()
      expect(under['Lead agent'], view).toBe(signs['Lead agent'])
      expect(under['Reviewer'], view).toBe(signs['Reviewer'])
    }
  })
})

describe('a wait the lead has passed inside a closed shape', () => {
  it('"A chat message becomes a release": the doorway wears the sign, and its card begins "Inside:" and names the doorway, not the join inside it', () => {
    const doc = loadSample('ai-software-factory', CLASSIC_THEME)
    if (!doc) throw new Error('the example "ai-software-factory" ships with the app')
    useDoc.getState().setDocument(doc)
    watch(0.5)
    const scenario = scenariosOf(useDoc.getState().doc).find((one) => one.name === 'A chat message becomes a release')
    if (!scenario) throw new Error('the example ships with "A chat message becomes a release"')
    useUI.setState({ scenarioId: scenario.id })
    watch(0.5)
    run().setPart('lead')
    run().ensure()
    watch(0.5)
    expect(run().run?.part).toBe('lead')
    expect(run().motion).toBe('beats')
    // The join "All green?" is inside CI pipeline, which is closed on the stage: no shape of that name is drawn.
    const drawn = Object.values(useDoc.getState().doc.nodes).map((node) => node.label)
    expect(drawn).toContain('CI pipeline')
    expect(drawn).not.toContain('All green?')
    const ci = nodeNamed('CI pipeline')
    run().seekBeat(runBeats().length - 1)
    watch(0.3)
    // The lead waited at the join for its other parts: the sign of that wait stays on the doorway, still.
    expect(looks()['CI pipeline']).toMatch(/^waits parts held( lock)? past: waited \d+(\.\d+)? (s|min|h)$/)
    const lasts = /waited (.+)$/.exec(looks()['CI pipeline'])?.[1]
    // Its card is said at the doorway, as the reader answers there: "Inside:", the doorway's name, how long.
    const card = waitCard({ node: ci })
    expect(card?.title).toBe(`Inside: held at CI pipeline for the other parts, ${lasts}`)
    expect(`${card?.title} ${card?.lines.join(' ')}`).not.toMatch(/All green\?/)
    expect(card?.lines.length).toBeGreaterThan(0)
  })
})

describe('the loads of the examples, in time (T12, checks 2, 4 and 5)', () => {
  const DAY = 24 * 3600
  /** Saturday 08:45 of a week that begins on Monday at 09:00. */
  const SATURDAY = 5 * DAY - 15 * 60

  it('"One pull request in a busy week" on Saturday morning: Reviewers closed with its line, Coding agents full, and the lens Waiting\'s line says ", closed"', () => {
    open('review-bottleneck', 'One pull request in a busy week', SATURDAY)
    const signs = looks()
    expect(signs['Reviewers']).toMatch(/^holds closed line: closed · holds up \d+$/)
    expect(signs['Coding agents']).toMatch(/^holds full line: all 6 busy · holds up \d+$/)
    // One sign a shape, and what the sign counts is what the reader counts.
    const reviewers = stationLook(nodeNamed('Reviewers'))
    expect(reviewers.wait).toMatchObject({ sign: 'holds', cause: 'closed', never: false, past: false, beat: 1 })
    expect(reviewers.wait!.count).toBeGreaterThan(100)
    // One number on one screen: the sign says what the lens Waiting's line counts.
    const said = Number(reviewers.wait!.text!.replace(/\D/g, ''))
    expect(said).toBe(reviewers.wait!.count)
    expect(stagePicture()?.stations.get(nodeNamed('Reviewers'))?.waiting).toBe(said)
    expect(stageWaits()).toMatchObject({ any: true })
    expect(stageWaits().causes.slice(0, 2).sort()).toEqual(['closed', 'full'])
    expect(stageWaits().says).toMatch(/Reviewers/)
    // In time the moment of the signs is the playhead's, and the bar is one beat of a sign on screen.
    expect(stageMoment()).toBe(SATURDAY)
    expect(stageMoment()).toBe(playhead().time)
    expect(stageLeast()).toBeGreaterThan(3600)
    // Under the lens Waiting the line under each of the two shapes says it, with ", closed": their signs carry no text.
    useUI.getState().setLens('waiting')
    watch(0.3)
    expect(looks()['Reviewers']).toBe('holds closed line: null')
    expect(looks()['Coding agents']).toBe('holds full line: null')
    expect(stationLook(nodeNamed('Reviewers')).badge?.text).toMatch(/^\d+ waiting, .+, closed$/)
    expect(stationLook(nodeNamed('Coding agents')).badge?.text).toMatch(/^\d+ waiting, [^,]+$/)
  })

  it('under the lens Waiting one place says a thing at every shape that wears a sign: the line under the shape where it speaks, else the sign\'s own text as under another lens', () => {
    /** The shapes whose sign keeps its text under the lens Waiting, by the example's load. */
    const KEEP: ReadonlyArray<readonly [sample: string, name: string, at: number, whatIf: string | undefined, keeps: readonly string[], drops: readonly string[]]> = [
      // The asks stand in Inbox and are held at Mail agent: Reviewer, which holds them up, has no line of its own.
      ['agent-platform-2027', 'Every email, then in batches', 28_320, 'Ten times the mail', ['Reviewer'], ['Inbox', 'Mail agent']],
      // The work is held at Swarm; the computers it is held for have no line.
      ['agent-platform-2027', 'A thousand agents on a hundred computers', 25 * 60, undefined, ['Cloud computers'], ['Swarm']],
      // Both shapes that hold work up have it standing in their own line.
      ['review-bottleneck', 'One pull request in a busy week', SATURDAY, undefined, [], ['Coding agents', 'Reviewers']],
    ]
    for (const [sample, name, at, whatIf, keeps, drops] of KEEP) {
      open(sample, name, at, whatIf)
      const { doc } = useDoc.getState()
      /** What each sign says under the lens Nothing, where no line stands under a shape. */
      const plain = new Map<ID, string | null>()
      for (const id of Object.keys(doc.nodes)) {
        const look = stationLook(id)
        expect(look.badge, `${name}: no line under the lens Nothing`).toBeNull()
        if (look.wait) plain.set(id, look.wait.text)
      }
      expect(plain.size, name).toBeGreaterThan(0)
      useUI.getState().setLens('waiting')
      watch(0.3)
      const kept: string[] = []
      const dropped: string[] = []
      for (const [id, text] of plain) {
        const look = stationLook(id)
        const label = doc.nodes[id].label
        expect(look.wait, `${name}: ${label} wears its sign under either lens`).toBeDefined()
        if (look.badge !== null) {
          // The line speaks: the sign leaves its text to it.
          expect(look.wait!.text, `${name}: ${label}`).toBeNull()
          dropped.push(label)
        } else {
          // The line has nothing to say: the sign says what it says under every other lens.
          expect(look.wait!.text, `${name}: ${label}`).toBe(text)
          expect(text, `${name}: ${label}`).not.toBeNull()
          kept.push(label)
        }
      }
      expect(kept.sort(), name).toEqual([...keeps])
      expect(dropped.sort(), name).toEqual([...drops])
      useUI.getState().setLens('none')
      watch(0.3)
    }
  })

  it('"A kill switch stops the swarm" at 09:15: Swarm, closed, holds up the tasks that stand in Task board and waits itself for a machine; under the lens Waiting its sign keeps its words beside the line of its own wait, and its card keeps "It waits too: …" where a bottleneck is named', () => {
    open('agent-platform-2027', 'A kill switch stops the swarm', 902)
    const [board, swarm, computers] = [nodeNamed('Task board'), nodeNamed('Swarm'), nodeNamed('Cloud computers')]
    // Under the lens Nothing no line stands under a shape, and each of the three signs says its own.
    for (const id of [board, swarm, computers]) expect(stationLook(id).badge).toBeNull()
    expect(stationLook(board).wait).toMatchObject({ sign: 'waits', line: true })
    // The work Swarm holds up stands elsewhere (`line` false): in Task board.
    expect(stationLook(swarm).wait).toMatchObject({ sign: 'holds', cause: 'closed', line: false })
    const plain = stationLook(swarm).wait!.text
    expect(plain).toMatch(/^closed · holds up \d+$/)
    const heldUp = Number(plain!.replace(/\D/g, ''))
    expect(heldUp).toBeGreaterThan(1)
    expect(stationLook(board).wait!.text).toBe(`${heldUp} wait`)
    const lender = stationLook(computers).wait!.text
    expect(lender).toMatch(/^no machine · holds up \d+$/)
    useUI.getState().setLens('waiting')
    watch(0.3)
    // The line under Swarm speaks of the work held there for a machine, not of the tasks in Task board: the sign
    // says those, as under any other lens. No thing is said nowhere, and none twice.
    expect(stationLook(swarm).badge?.text).toMatch(/^\d+ held for a machine, \d/)
    expect(stationLook(swarm).wait!.text).toBe(plain)
    // The tasks stand in line in Task board, and its line says them: its sign carries no text.
    expect(stationLook(board).badge?.text).toMatch(new RegExp(`^${heldUp} waiting, `))
    expect(stationLook(board).wait!.text).toBeNull()
    // Nothing stands at the computers themselves: no line, and the sign says what it holds up.
    expect(stationLook(computers).badge).toBeNull()
    expect(stationLook(computers).wait!.text).toBe(lender)
    useUI.getState().setLens('none')
    watch(0.3)
    // The card of Swarm says both (T2.2): what it holds up, and that it waits too.
    const TOO = /^It waits too: \d+ tasks? (is|are) held here for a machine\.$/
    const card = waitCard({ node: swarm })
    expect(card?.title).toBe(`Swarm holds up ${heldUp}`)
    expect(card?.lines).toHaveLength(3)
    expect(card?.lines[2]).toMatch(TOO)
    // With a bottleneck named the line of what sets the pace gives way to it on that card: three
    // lines are the most, and the chain of what waits for what is the card's first duty. The bottleneck's own
    // card, which does not wait itself, ends with the pace.
    useRun.setState({ constraint: namedAt(stationNamed('Cloud computers'), 'tooFew') })
    watch(0.1)
    expect(stationLook(computers).wait).toMatchObject({ pace: true })
    expect(waitCard({ node: swarm })).toEqual(card)
    expect(waitCard({ node: computers })?.lines[2]).toMatch(/^It sets the pace of this run\. Bottleneck has what to try/)
  })

  it('"One pull request in a busy week" on Saturday morning with its bottleneck named: under the lens Waiting the sign of Reviewers keeps "sets the pace" beside the line that says the rest, and Coding agents\' says no word', () => {
    open('review-bottleneck', 'One pull request in a busy week', SATURDAY)
    useRun.setState({ constraint: namedAt(stationNamed('Reviewers'), 'hours') })
    watch(0.1)
    expect(stationLook(nodeNamed('Reviewers')).wait).toMatchObject({ pace: true, line: true })
    expect(stationLook(nodeNamed('Reviewers')).wait!.text).toMatch(/^closed · holds up \d+\nsets the pace$/)
    expect(stationLook(nodeNamed('Coding agents')).wait).toMatchObject({ pace: false, line: true })
    useUI.getState().setLens('waiting')
    watch(0.3)
    // The Bottleneck view opens under this lens: the stage still shows which shape sets the pace.
    expect(stationLook(nodeNamed('Reviewers')).badge?.text).toMatch(/^\d+ waiting, .+, closed$/)
    expect(stationLook(nodeNamed('Reviewers')).wait).toMatchObject({ pace: true, text: 'sets the pace' })
    expect(stationLook(nodeNamed('Coding agents')).badge?.text).toMatch(/^\d+ waiting, [^,]+$/)
    expect(stationLook(nodeNamed('Coding agents')).wait).toMatchObject({ pace: false, text: null })
  })

  it('"Every email, then in batches" with "Ten times the mail" at 16:52 (T12, check 5 a): one sign a shape, one number on the screen, every tie drawn, and the card of Inbox names three "and 80 more"', () => {
    open('agent-platform-2027', 'Every email, then in batches', 28_320, 'Ten times the mail')
    const signs = looks()
    // One sign a shape: Mail agent waits, held for an answer; its asks stand in line in Inbox; Reviewer, full, holds them up.
    expect(Object.keys(signs).sort()).toEqual(['Inbox', 'Mail agent', 'Reviewer'])
    expect(signs['Inbox']).toMatch(/^waits full line: \d+ wait$/)
    expect(signs['Reviewer']).toMatch(/^holds full (line|held): busy · holds up \d+$/)
    expect(signs['Mail agent']).toMatch(/^waits answer held( lock)?: \d+ wait$/)
    // One number on one screen: what stands in Inbox is what Reviewer holds up, all of
    // it, also the three that have not stood a beat of the sign yet; and it is the picture's own count there.
    const inbox = stationLook(nodeNamed('Inbox')).wait!.count
    const reviewer = stationLook(nodeNamed('Reviewer')).wait!.count
    const mail = stationLook(nodeNamed('Mail agent')).wait!.count
    expect(reviewer).toBe(83)
    expect(inbox).toBe(reviewer)
    expect(signs['Inbox']).toBe(`waits full line: ${inbox} wait`)
    expect(stagePicture()?.stations.get(nodeNamed('Inbox'))?.waiting).toBe(inbox)
    // At Mail agent all the work that is held there, the one whose ask is being put to the tool included.
    expect(stagePicture()?.stations.get(nodeNamed('Mail agent'))?.held).toBe(mail)
    expect(mail).toBeGreaterThanOrEqual(reviewer)
    // Every tie is drawn, with one bar, at Reviewer, and no dot on the way of the many (one ask is being put); nothing is left out.
    expect(ties()).toEqual(['Ask a person > Inbox: to null', 'Inbox > Reviewer: to bar', 'Mail agent > Ask a person: to null'])
    expect(stageTies()).toEqual([])
    expect(stageWaits()).toMatchObject({ any: true, shown: null })
    expect(stageWaits().says).toMatch(new RegExp(`^Reviewer holds up ${reviewer}: `))
    // The card of Inbox says all of them: the three oldest by name and the rest counted.
    const card = waitCard({ node: nodeNamed('Inbox') })!
    expect(card.title).toBe(`${inbox} wait in Inbox`)
    expect(card.lines.some((line) => new RegExp(`^The first for .+: [^,]+, [^,]+, [^,]+ and ${inbox - 3} more\\.$`).test(line))).toBe(true)
    expect(waitCard({ node: nodeNamed('Reviewer') })!.title).toBe(`Reviewer holds up ${reviewer}`)
    expect(waitCard({ node: nodeNamed('Reviewer') })!.lines.some((line) => line.startsWith(`${reviewer} `))).toBe(true)
  })

  it('"A budget runs out" at its end (T12, check 5 c): the budget is the whole drawing\'s: its shape says it, the shapes it stopped carry no sign, and the legend says that everything is stopped', () => {
    open('agent-platform-2027', 'A budget runs out', 'end')
    const signs = looks()
    expect(signs['Budget']).toMatch(/^holds budget (line|held): spent · \d+ over budget$/)
    // Every shape that takes part is stopped, and none of them carries the coins: the shape that holds the budget says it.
    const stations = stagePicture()!.stations
    const stopped = Object.values(useDoc.getState().doc.nodes).filter((node) => stations.get(node.id)?.state === 'stopped')
    expect(stopped.length).toBeGreaterThan(30)
    expect(stations.get(nodeNamed('Mail agent'))?.state).toBe('stopped')
    expect(Object.values(signs).filter((sign) => / budget /.test(sign))).toEqual([signs['Budget']])
    for (const node of stopped) expect(stationLook(node.id).wait?.cause).not.toBe('budget')
    expect(ties()).toEqual([])
    expect(stageTies()).toEqual([])
    // The legend's sentence says that everything is stopped, and so does the card of the shape that holds the budget.
    expect(stageWaits().causes).toContain('budget')
    expect(stageWaits().says).toMatch(/^Budget has spent its whole budget of \$[\d.,]+: no more work starts anywhere\.$/)
    const card = waitCard({ node: nodeNamed('Budget') })!
    expect(card.title).toMatch(/^Budget has spent its whole budget of \$[\d.,]+$/)
    expect(card.lines).toContain('No more work starts anywhere.')
    // Pointing at a shape it stopped draws no arc and shows no card of a wait: the shape looks as it did.
    useUI.setState({ hoveredNodeId: nodeNamed('Mail agent') })
    watch(0.2)
    looks()
    expect(stageTies()).toEqual([])
    expect(ties()).toEqual([])
    expect(waitCard({ node: nodeNamed('Mail agent') })).toBeNull()
  })

  it('in Observe, following one piece of work of the busy week in steps: at the step where it comes to stand in line the signs of that moment are there, and its card says what it waits for', () => {
    open('review-bottleneck', 'One pull request in a busy week', SATURDAY)
    const record = run().run!
    const reviewers = nodeNamed('Reviewers')
    // The piece of work that has stood in line at Reviewers longest on Saturday morning.
    const standing = waitingAt(record, factoryGraph(), runReader()!, SATURDAY, { scope: '', least: 0 }).waits.find((wait) => wait.at === reviewers && wait.line)
    expect(standing).toBeDefined()
    const followed = standing!.cases[0]
    useUI.getState().setFactoryView('observe')
    run().follow(followed, { camera: false })
    run().setMotion('beats')
    watch(0.3)
    expect(run().run?.part).toBe('load')
    expect(run().motion).toBe('beats')
    expect(run().followCase).toBe(followed)
    const beats = runBeats()
    expect(beats.length).toBeGreaterThan(1)
    const endOf = new Map(record.spans.map((span) => [span.id, span.end]))
    const item = record.items.find((one) => one.case === followed)!
    for (let index = 0; index < beats.length; index++) {
      run().seekBeat(index)
      watch(0.1)
      const signs = looks()
      const moment = stageMoment()
      // In steps the signs are of the arrival of the step's last move, on a load as with the lead alone; and the
      // reader asked at that moment with the stage's bar names the shapes that carry a "holds work up" sign.
      if (beats[index].moves.length > 0) expect(moment).toBe(Math.max(...beats[index].moves.map((id) => endOf.get(id)!)))
      expect(stageLeast()).toBe(60)
      const named = waitingAt(record, factoryGraph(), runReader()!, moment!, { scope: '', least: stageLeast(), orVisit: true, follow: followed }).stops
      expect(Object.keys(signs).filter((label) => signs[label].startsWith('holds')).sort()).toEqual(named.map((stop) => useDoc.getState().doc.nodes[stop.at].label).sort())
    }
    // The last of its steps: it comes to stand in line at Reviewers, which is closed. All the work of the load
    // that stands still then has its signs, with its numbers; and the card of the followed work says what it waits for.
    expect(beats[beats.length - 1].title).toBe('To Reviewers')
    const signs = looks()
    expect(signs['Reviewers']).toMatch(/^holds closed line: closed · holds up [\d,]+$/)
    expect(signs['Coding agents']).toMatch(/^holds full line: all 6 busy · holds up [\d,]+$/)
    const line = waitCard({ item: item.id })
    expect(line?.title).toBe('')
    expect(line?.lines.length).toBe(1)
    expect(line?.lines[0]).toMatch(/^In line at Reviewers, ([\d,]+|nothing) ahead of it\. Reviewers is closed until \w+ \d\d:\d\d\.$/)
    // How many are ahead of it is counted among all the work that stands there.
    const ahead = Number(/, ([\d,]+) ahead/.exec(line!.lines[0])?.[1]?.replace(/,/g, '') ?? 0)
    expect(ahead).toBeLessThan(stationLook(reviewers).wait!.count)
    expect(ahead).toBeGreaterThan(0)
  })

  it('"A thousand agents on a hundred computers" at a moment when a computer is starting (T12, check 4): the sign on Cloud computers is still there with its count', () => {
    open('agent-platform-2027', 'A thousand agents on a hundred computers', 25 * 60)
    const record = run().run!
    const computers = nodeNamed('Cloud computers')
    // The computers in force: the hundred of this scenario (the drawing has ten), by the engine's own reading.
    const lender = factoryGraph().stations.get(computers)!
    const limit = workersAt(lender, shiftsOf(lender, record), 25 * 60)
    expect(limit).toBe(100)
    /** At a moment of the record: the pieces of work held for a machine, and the units of the lender in use. */
    const at = (time: number): { held: number; used: number } => {
      let held = 0
      let used = 0
      for (const span of record.spans) {
        if (span.start > time || span.end <= time) continue
        if (span.kind === 'hold' && span.reason === 'machine') held++
        else if (span.via !== undefined && span.at === computers) used++
      }
      return { held, used }
    }
    // A script finds one: a hold for a machine is open while fewer units are in use than the limit (a computer has
    // been taken and only starts), and more are held than computers are left.
    let found: number | null = null
    for (let time = 5; time < record.ended && found === null; time += 5) {
      const { held, used } = at(time)
      if (used < limit && held > limit - used) found = time
    }
    expect(found).not.toBeNull()
    run().seek(found!)
    watch(0.5)
    const signs = looks()
    const { held, used } = at(found!)
    // It does not blink off at a start: the filled sign is there, with the work it holds up, those whose computer only starts aside.
    expect(signs['Cloud computers']).toMatch(/^holds machine (line|held): no machine · holds up [\d,]+$/)
    expect(stationLook(computers).wait!.count).toBe(held - (limit - used))
    expect(signs['Swarm']).toMatch(/^waits machine held( lock)?: [\d,]+ waits?$/)
    expect(stationLook(nodeNamed('Swarm')).wait!.count).toBeGreaterThanOrEqual(stationLook(computers).wait!.count)
  })

  it('after a shape is renamed the legend\'s sentence and the card say its new name, on the same record (a rename makes no new run)', () => {
    open('review-bottleneck', 'One pull request in a busy week', SATURDAY)
    const reviewers = nodeNamed('Reviewers')
    const record = run().run
    const before = stageWaits().says!
    expect(before).toMatch(/^Reviewers holds up \d+: closed until Mon 09:00\.$/)
    // As the panel writes it.
    useDoc.getState().updateNode(reviewers, { label: 'Night reviewers' })
    for (let i = 0; i < 200 && run().status !== 'ready'; i++) watch(0.5)
    watch(0.5)
    expect(run().run).toBe(record)
    expect(playhead().time).toBe(SATURDAY)
    expect(stageWaits().says).toBe(before.replace('Reviewers', 'Night reviewers'))
    expect(waitCard({ node: reviewers })?.title).toMatch(/^Night reviewers holds up \d+$/)
    // The sign is the same sign.
    expect(looks()['Night reviewers']).toMatch(/^holds closed line: closed · holds up \d+$/)
  })

  it('the lens Waiting\'s line says what held work waits for and how long from the first moment, in the numbers the sign beside it says (T2.6, T11)', () => {
    open('agent-platform-2027', 'A thousand agents on a hundred computers', 5)
    useUI.getState().setLens('waiting')
    watch(0.3)
    const swarm = nodeNamed('Swarm')
    const tilesHeld = (): number => stagePicture()!.resting.filter((item) => item.nodeId === swarm && item.doing === 'held').length
    // Five seconds in all thousand are still drawn gliding in: no tile is at rest at Swarm, and the line says them all the same.
    expect(stagePicture()?.stations.get(swarm)).toMatchObject({ held: 1000 })
    expect(tilesHeld()).toBe(0)
    expect(stationLook(swarm).badge?.text).toBe('1,000 held for a machine, 5 s')
    expect(stationLook(swarm).wait).toMatchObject({ sign: 'waits', cause: 'machine', text: null })
    run().seek(60)
    watch(0.3)
    expect(tilesHeld()).toBe(0)
    expect(stationLook(swarm).badge?.text).toBe('900 held for a machine, 1 min')
    // Later six tiles are at rest there, of the hundreds that are held: the line is still of them all.
    run().seek(25 * 60)
    watch(0.3)
    expect(tilesHeld()).toBeGreaterThan(0)
    expect(stationLook(swarm).badge?.text).toBe(`${stagePicture()!.stations.get(swarm)!.held} held for a machine, 25 min`)
    // The line is the lens's, not the signs' (T2.6): with the signs turned off it says the same at every one of
    // these moments, also where no tile is at rest to read the reason from; and no sign is drawn.
    useUI.setState({ waits: false })
    watch(0.3)
    expect(stationLook(swarm).badge?.text).toBe(`${stagePicture()!.stations.get(swarm)!.held} held for a machine, 25 min`)
    run().seek(5)
    watch(0.3)
    expect(tilesHeld()).toBe(0)
    expect(stationLook(swarm).badge?.text).toBe('1,000 held for a machine, 5 s')
    run().seek(60)
    watch(0.3)
    expect(stationLook(swarm).badge?.text).toBe('900 held for a machine, 1 min')
    expect(stationLook(swarm).wait).toBeUndefined()
    expect(stageWaits()).toMatchObject({ any: false, causes: [], shown: null, says: null })
    useUI.setState({ waits: true })
  })

  it('"A thousand agents on a hundred computers", 25 minutes in: Swarm waits for a machine, Cloud computers holds it up, the use between them is the tie; with the layer hidden, a stub that says where', () => {
    open('agent-platform-2027', 'A thousand agents on a hundred computers', 25 * 60)
    const signs = looks()
    expect(signs['Swarm']).toMatch(/^waits machine held( lock)?: \d+ wait$/)
    expect(signs['Cloud computers']).toMatch(/^holds machine (line|held): no machine · holds up \d+$/)
    expect(ties().some((tie) => /^Swarm > Cloud computers: to bar$/.test(tie))).toBe(true)
    const swarm = stationLook(nodeNamed('Swarm')).wait!
    const computers = stationLook(nodeNamed('Cloud computers')).wait!
    // The work whose computer only starts waits at Swarm and is not in the lender's count.
    expect(swarm.count).toBeGreaterThanOrEqual(computers.count)
    expect(computers.count).toBeGreaterThan(500)
    expect(stageWaits().says).toMatch(/^Cloud computers holds up [\d,]+: [^.]+\.$/)
    // Hide the layer the computers are on: no tie on a connector that is not drawn, a stub toward them, and where they are.
    const { doc } = useDoc.getState()
    const layer = doc.layers.find((one) => one.id === doc.nodes[nodeNamed('Cloud computers')].layerId)!
    useDoc.getState().setDocument({ ...doc, layers: doc.layers.map((one) => (one.id === layer.id ? { ...one, visible: false } : one)) })
    for (let i = 0; i < 200 && run().status !== 'ready'; i++) watch(0.5)
    run().seek(25 * 60)
    watch(0.5)
    looks()
    expect(ties().some((tie) => tie.startsWith('Swarm > Cloud computers'))).toBe(false)
    const stub = stageTies().find((tie) => tie.from === nodeNamed('Swarm') && tie.end === 'away')
    expect(stub).toMatchObject({ to: nodeNamed('Cloud computers'), away: `On the hidden layer ${layer.name}` })
    // The card of the shape that waits says where what it waits for is (T6.3).
    const card = waitCard({ node: nodeNamed('Swarm') })
    expect(card?.lines[card.lines.length - 1]).toBe(`Cloud computers, on the hidden layer ${layer.name}.`)
    // And so does the legend's sentence, which a picture carries where nobody can point (T2.5): what the sign
    // and its stub wait for, and where that is.
    expect(stageWaits().says).toMatch(new RegExp(`^Cloud computers holds up [\\d,]+: .+\\. On the hidden layer ${layer.name}\\.$`))
  })
})
