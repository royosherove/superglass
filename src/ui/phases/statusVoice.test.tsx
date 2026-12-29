// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { copySelection, pasteText } from '../../commands/clipboard'
import { registerAllCommands } from '../../commands/defs'
import { doc, resetApp, select } from '../../commands/defs/testkit'
import { runCommand } from '../../commands/registry'
import { useRun } from '../../factory/runStore'
import type { RunState } from '../../factory/runStore'
import type { Block } from '../../model/block'
import { FIXTURE_PHASES, phasesFixture } from '../../model/phasesFixture'
import type { ArchDocument, KindChoice } from '../../model/types'
import { blockDocument } from '../../patterns/block'
import { nameShapes } from '../../scene/overlay/labelCommit'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import type { AnyView } from '../../store/uiStore'
import { statusHint } from '../chrome/hints'
import type { HintContext } from '../chrome/hints'
import { keyNames } from '../chrome/keyNames'
import { LIVE_NOTICE_MS } from '../chrome/liveNotice'
import { PhaseRows } from './marks'
import { cameFromTheFirst, changedInEveryPhase, movedFromPhaseOn, movedInEveryPhase, renamedFromPhaseOn, resizedFromPhaseOn, resizedInEveryPhase, tookOwnColours, turnedInEveryPhase, useFromTheFirstNotice, useMovedInEveryPhaseNotice, useRunOfAllVoice } from './statusVoice'

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

/* What the status line says of phases where nothing of them stands over the drawing, and what a new shape comes in with. */

const { today: TODAY, pilot: PILOT, scale: SCALE } = FIXTURE_PHASES
const IN_SHORT = 'This run is of all phases at once.'
const ONE_SHAPE = 'This shape is there from the first phase. Its options say “Comes in with”. To draw into a later phase, open the tab “Phases”.'
const REVIEW_MOVED = '“Review” moved in every phase.'
const REVIEW_MOVED_FROM_PILOT = '“Review” moved from “Pilot” on. Earlier phases keep it where it was.'
const REVIEW_CHANGED = '“Second look” changed in every phase: looks, zone names and sticky note text do not change by phase.'
const REVIEW_RESIZED_FROM_PILOT = '“Review” resized from “Pilot” on. Earlier phases keep it as it was.'
const NOTHING = { shapes: [], connectors: [] }
const OUTSIDE: readonly AnyView[] = ['build', 'story', 'simulate', 'observe', 'bottleneck', 'movie', 'x-added']
let host: HTMLElement
let root: Root

/** Draws what the three hooks say, for the cases to read. */
function Probe() {
  return <output data-run={useRunOfAllVoice() ?? ''} data-notice={useFromTheFirstNotice() ?? ''} data-moved={useMovedInEveryPhaseNotice() ?? ''} />
}

const said = {
  get run(): string | null {
    return host.querySelector('output')?.getAttribute('data-run') || null
  },
  get notice(): string | null {
    return host.querySelector('output')?.getAttribute('data-notice') || null
  },
  get moved(): string | null {
    return host.querySelector('output')?.getAttribute('data-moved') || null
  },
}

const view = (factoryView: AnyView) => act(() => useUI.setState({ factoryView }))
const run = (on: boolean) => act(() => useRun.setState({ run: on ? ({} as RunState['run']) : null }))
const layer = (): string => Object.values(doc().nodes)[0].layerId
const draw = (id: string, phase?: string) => act(() => void useDoc.getState().addNode({ id, label: id, layerId: layer(), x: 900, z: 900, phase }))
/** Sets a shape a little to the right of where it stands: one write of the store. */
const shift = (id: string) => useDoc.getState().updateNode(id, { position: { x: doc().nodes[id].position.x + 10, z: doc().nodes[id].position.z } })
/** The phase in hand in the view Phases: a phase, or null for all phases at once. */
const takeInHand = (phase: string | null) => {
  act(() => useUI.getState().showPhase(phase))
  view('phases')
}

/** The fixture as a drawing whose phases only add things: nothing is gone from a phase and no phase changes a number. */
function onlyAdds(): ArchDocument {
  const plain = phasesFixture()
  plain.phases = plain.phases!.map(({ changes: _changes, ...phase }) => phase)
  for (const content of [plain, ...Object.values(plain.diagrams ?? {})]) for (const item of [...Object.values(content.nodes), ...Object.values(content.edges)]) delete item.until
  return plain
}

/** The phase of each shape an act brings into the drawing. */
function phasesOfWhatComes(bring: () => void): (string | undefined)[] {
  const before = new Set(Object.keys(doc().nodes))
  act(bring)
  return Object.keys(doc().nodes)
    .filter((id) => !before.has(id))
    .map((id) => doc().nodes[id].phase)
}

/** The app's part "Review" as a block, at its usual answers. */
function reviewBlock(): Block {
  const made = blockDocument('review')
  if ('refused' in made) throw new Error(made.refused)
  return { name: made.doc.name, doc: made.doc, ways: made.ways }
}

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  registerAllCommands()
  resetApp(phasesFixture())
  useUI.setState({ appMode: 'factory', factoryView: 'build', phaseAt: null, showUI: true, toasts: [] })
  useRun.setState({ run: null })
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<Probe />))
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.useRealTimers()
})

describe('what a run is of, in the status line', () => {
  it.each(OUTSIDE)('says in the view %s that the run on the stage is of all phases at once, and nothing with no run there', (factoryView) => {
    view(factoryView)
    expect(said.run).toBeNull()
    run(true)
    expect(said.run).toBe(IN_SHORT)
    run(false)
    expect(said.run).toBeNull()
  })

  it('says it in the view Phases with all phases at once, and not while a phase holds the stage: the run is of that phase', () => {
    view('phases')
    expect(said.run).toBeNull()
    run(true)
    expect(said.run).toBe(IN_SHORT)
    act(() => useUI.setState({ phaseAt: PILOT }))
    expect(said.run).toBeNull()
    act(() => useUI.setState({ phaseAt: null }))
    expect(said.run).toBe(IN_SHORT)
  })

  it('says nothing in Basic, and on a drawing that is the factory of one moment', () => {
    run(true)
    view('simulate')
    act(() => useUI.setState({ appMode: 'basic' }))
    expect(said.run).toBeNull()
    act(() => useUI.setState({ appMode: 'factory' }))
    act(() => useDoc.getState().setDocument(onlyAdds()))
    run(true)
    expect(said.run).toBeNull()
  })

  it('says nothing in Build on a drawing whose phases only add things, whatever the phase on the stage leaves out: the run is of the phase in hand, and with all phases at once it is of the last', () => {
    act(() => useDoc.getState().setDocument(onlyAdds()))
    run(true)
    view('build')
    expect(said.run).toBeNull()
    act(() => useUI.getState().showPhase(TODAY))
    expect(said.run).toBeNull()
    act(() => useUI.getState().showPhase(SCALE))
    expect(said.run).toBeNull()
    act(() => useUI.getState().showPhase(null))
    expect(said.run).toBeNull()
  })

  it('with a phase in hand says it where every phase is drawn, in Bottleneck, in Movie and in an added view, and not in Build, Story, Simulate and Observe, where the run is of that phase', () => {
    run(true)
    act(() => useUI.getState().showPhase(PILOT))
    for (const everyPhase of ['bottleneck', 'movie', 'x-added'] as const) {
      view(everyPhase)
      expect(said.run).toBe(IN_SHORT)
    }
    for (const ofPhase of ['build', 'story', 'simulate', 'observe'] as const) {
      view(ofPhase)
      expect(said.run).toBeNull()
    }
  })

  it('is said before the view’s own sentence and before the keys’ where the keyboard is, and takes the place of nothing', () => {
    const ctx: HintContext = { tool: 'select', gesture: null, viewMode: '2d', editing: false, placing: null, selection: { nodes: 0, edges: 0 }, empty: false, keys: keyNames(true) }
    const keys = 'Space plays, the arrows step'
    expect(statusHint(ctx, { view: keys, phases: IN_SHORT })).toBe(`${IN_SHORT} ${keys}`)
    expect(statusHint(ctx, { view: keys })).toBe(keys)
    expect(statusHint(ctx, { view: null, phases: IN_SHORT })).toBe(IN_SHORT)
    // What speaks before the view speaks before the two.
    expect(statusHint(ctx, { notice: 'A notice.', view: keys, phases: IN_SHORT })).toBe('A notice.')
    expect(statusHint(ctx, { focus: 'Enter opens the row.', view: keys, phases: IN_SHORT })).toBe(`${IN_SHORT} Enter opens the row.`)
    // With something selected and no sentence of the view, the selection's own sentence stands.
    const one = { ...ctx, selection: { nodes: 1, edges: 0 } }
    expect(statusHint(one, { phases: IN_SHORT })).toBe(statusHint(one, {}))
    expect(statusHint({ ...ctx, selection: { nodes: 1, edges: 0 } }, { wait: 'It waits for a reviewer.', view: keys, phases: IN_SHORT })).toBe('It waits for a reviewer.')
  })
})

describe('a move made with a later phase in hand, and how the app says it', () => {
  // The first case of this file that moves a shape of an earlier phase while a later one is in hand: the sentence is said once in a visit of the page, which a file's run is.
  it('is said once in a visit, after the move: not in Bottleneck, not with all phases at once or the first in hand, not for a shape that came in with the phase in hand', () => {
    vi.useFakeTimers()
    // In Bottleneck no phase holds the stage, whatever is in hand.
    view('bottleneck')
    act(() => useUI.getState().showPhase(PILOT))
    act(() => shift('n_review'))
    expect(said.moved).toBeNull()
    for (const inHand of [null, TODAY]) {
      takeInHand(inHand)
      act(() => shift('n_review'))
      expect(said.moved).toBeNull()
    }
    takeInHand(PILOT)
    act(() => shift('n_reviewer_agent'))
    expect(said.moved).toBeNull()
    // A drag writes many times and lays its one step when it ends: nothing is said while it is held.
    act(() => useDoc.getState().begin())
    act(() => shift('n_review'))
    act(() => shift('n_review'))
    expect(said.moved).toBeNull()
    act(() => useDoc.getState().commit())
    expect(said.moved).toBe(REVIEW_MOVED)
    act(() => void vi.advanceTimersByTime(LIVE_NOTICE_MS))
    expect(said.moved).toBeNull()
    act(() => shift('n_review'))
    expect(said.moved).toBeNull()
  })

  it('sees the shapes of an earlier phase that stand at another place, and no other', () => {
    const was = doc()
    act(() => ['n_review', 'n_reviewer_agent'].forEach(shift))
    // Review is there in Today; the reviewer agent came in with Pilot and was in no phase before it.
    expect(movedInEveryPhase(was, doc(), PILOT)).toEqual(['n_review'])
    expect(movedInEveryPhase(was, doc(), SCALE).sort()).toEqual(['n_review', 'n_reviewer_agent'])
    // With no later phase in hand, on another drawing, and where no shape moved.
    expect(movedInEveryPhase(was, doc(), undefined)).toEqual([])
    expect(movedInEveryPhase(was, { ...doc(), id: 'other' }, PILOT)).toEqual([])
    expect(movedInEveryPhase(doc(), doc(), PILOT)).toEqual([])
  })

  it('does not say of a shape that says where it stands from a later phase on that it has one place', () => {
    act(() => useDoc.getState().apply((draft) => void (draft.nodes.n_review.later = [{ from: SCALE, position: { x: 0, z: 0 } }])))
    const was = doc()
    act(() => ['n_review', 'n_build'].forEach(shift))
    expect(movedInEveryPhase(was, doc(), PILOT)).toEqual(['n_build'])
  })

  it('leaves a shape that the step also resized to the resize: a handle’s drag sets its middle at another place, and that is no move', () => {
    const was = doc()
    const { position, size } = was.nodes.n_review
    act(() => useDoc.getState().updateNode('n_review', { position: { x: position.x + 10 }, size: { width: size.width + 20 } }))
    expect(movedInEveryPhase(was, doc(), PILOT)).toEqual([])
    expect(resizedInEveryPhase(was, doc(), PILOT)).toEqual(['n_review'])
    expect(changedInEveryPhase(was, doc(), PILOT)).toEqual(NOTHING)
  })

  it.each([
    ['a drag', () => [useDoc.getState().begin(), shift('n_review'), shift('n_review'), useDoc.getState().commit()]],
  ] as const)('%s sets a shape of an earlier phase at another place', (_road, move) => {
    takeInHand(PILOT)
    const was = doc()
    act(() => void move())
    expect(movedInEveryPhase(was, doc(), PILOT)).not.toEqual([])
  })
})

describe('a change of shape made with a later phase in hand, and what the status line says of it', () => {
  const become = (choice: KindChoice) => act(() => useDoc.getState().becomeShape(['n_review'], choice))

  it('says nothing where the shape is another from that phase on, also as a plain outline: the file has the name, the size and the look that it had', () => {
    takeInHand(PILOT)
    become({ concept: 'database' })
    become({ concept: 'reviewer' })
    become({ kind: 'cylinder' })
    expect(doc().nodes.n_review.later).toEqual([{ from: PILOT, kind: 'cylinder' }])
    expect(said.moved).toBeNull()
  })

  it('says once in a visit that an outline given where the phase in hand made the shape a ready-made one keeps the colours of the shape itself', () => {
    vi.useFakeTimers()
    takeInHand(PILOT)
    become({ concept: 'database' })
    const was = doc()
    become({ kind: 'cylinder' })
    expect(tookOwnColours(was, doc(), PILOT)).toEqual(['n_review'])
    for (const inHand of [TODAY, undefined]) expect(tookOwnColours(was, doc(), inHand)).toEqual([])
    expect(said.moved).toBe('“Review” keeps its own colours: a shape has one look in every phase.')
    act(() => void vi.advanceTimersByTime(LIVE_NOTICE_MS))
    become({ concept: 'database' })
    become({ kind: 'box' })
    expect(said.moved).toBeNull()
  })
})

describe('a move that counts from the phase in hand on, and how the app says it', () => {
  /** Sets a shape a little to the right of where the phase in hand draws it, written from that phase on: one write of the store. */
  const shiftFromPhaseOn = (id: string) => useDoc.getState().apply((draft) => void (draft.nodes[id].position.x += 10), { fromPhaseOn: true })

  // The first case of this file whose move counts from the phase in hand on: the sentence is said once in a visit of the page, which a file's run is.
  it('is said once in a visit, whole, after the step and so once after a drag; a shape that came in with the phase in hand says nothing', () => {
    vi.useFakeTimers()
    takeInHand(PILOT)
    act(() => shiftFromPhaseOn('n_reviewer_agent'))
    expect(said.moved).toBeNull()
    act(() => useDoc.getState().begin())
    act(() => shiftFromPhaseOn('n_review'))
    act(() => shiftFromPhaseOn('n_review'))
    expect(said.moved).toBeNull()
    act(() => useDoc.getState().commit())
    expect(said.moved).toBe(REVIEW_MOVED_FROM_PILOT)
    act(() => void vi.advanceTimersByTime(LIVE_NOTICE_MS))
    expect(said.moved).toBeNull()
    act(() => shiftFromPhaseOn('n_review'))
    expect(said.moved).toBeNull()
  })

  it('sees the shapes that the phase in hand draws at another place while every earlier phase draws them where it did, and no other', () => {
    takeInHand(PILOT)
    const was = doc()
    act(() => ['n_review', 'n_reviewer_agent'].forEach(shiftFromPhaseOn))
    // Review is there in Today and keeps its place there; the reviewer agent came in with Pilot and moved in the file.
    expect(movedFromPhaseOn(was, doc(), PILOT)).toEqual(['n_review'])
    expect(movedInEveryPhase(was, doc(), PILOT)).toEqual([])
    // As of Scale the move was made in an earlier phase; with no later phase in hand, the first in hand, another drawing and no move there is none.
    for (const inHand of [SCALE, TODAY, undefined]) expect(movedFromPhaseOn(was, doc(), inHand)).toEqual([])
    expect(movedFromPhaseOn(was, { ...doc(), id: 'other' }, PILOT)).toEqual([])
    expect(movedFromPhaseOn(doc(), doc(), PILOT)).toEqual([])
  })

  it('an arrow key moves a shape of an earlier phase from the phase in hand on, and in no phase before it', () => {
    takeInHand(PILOT)
    const was = doc()
    act(() => void [select(['n_review']), runCommand('edit.nudge.right')])
    expect(movedFromPhaseOn(was, doc(), PILOT)).toEqual(['n_review'])
    expect(movedInEveryPhase(was, doc(), PILOT)).toEqual([])
  })

  it('“Arrange the shapes left to right” moves the shapes of an earlier phase from the phase in hand on, and none in a phase before it', () => {
    takeInHand(PILOT)
    const was = doc()
    act(() => void runCommand('arrange.shapes.right'))
    expect(movedFromPhaseOn(was, doc(), PILOT)).not.toEqual([])
    expect(movedInEveryPhase(was, doc(), PILOT)).toEqual([])
  })

  it('sees no shape that moved in the file itself: that move is of every phase', () => {
    takeInHand(PILOT)
    const was = doc()
    act(() => shift('n_review'))
    expect(movedFromPhaseOn(was, doc(), PILOT)).toEqual([])
    expect(movedInEveryPhase(was, doc(), PILOT)).toEqual(['n_review'])
  })
})

describe('a size made with a later phase in hand, and how the app says it', () => {
  /** Makes a shape a little wider than the phase in hand draws it, written from that phase on: one write of the store. */
  const widenFromPhaseOn = (id: string) => useDoc.getState().apply((draft) => void (draft.nodes[id].size.width += 20), { fromPhaseOn: true })
  /** Makes the shape of the file a little wider: one write of the store, as for a zone. */
  const widen = (id: string) => useDoc.getState().updateNode(id, { size: { width: doc().nodes[id].size.width + 20 } })

  // The first case of this file whose size counts from the phase in hand on: the sentence is said once in a visit of the page, which a file's run is.
  it('a size that counts from the phase in hand on is said once in a visit, whole, after the step; a shape that came in with the phase in hand says nothing', () => {
    vi.useFakeTimers()
    takeInHand(PILOT)
    act(() => widenFromPhaseOn('n_reviewer_agent'))
    expect(said.moved).toBeNull()
    act(() => widenFromPhaseOn('n_review'))
    expect(said.moved).toBe(REVIEW_RESIZED_FROM_PILOT)
    act(() => void vi.advanceTimersByTime(LIVE_NOTICE_MS))
    expect(said.moved).toBeNull()
    act(() => widenFromPhaseOn('n_review'))
    expect(said.moved).toBeNull()
  })

  it('sees the shapes that the phase in hand draws in another size while every earlier phase draws them as it did; a pull that also set the middle elsewhere resized and did not move', () => {
    takeInHand(PILOT)
    const was = doc()
    act(() =>
      useDoc.getState().apply(
        (draft) => {
          for (const id of ['n_review', 'n_reviewer_agent']) [draft.nodes[id].size.width, draft.nodes[id].position.x] = [draft.nodes[id].size.width + 20, draft.nodes[id].position.x + 10]
        },
        { fromPhaseOn: true },
      ),
    )
    // Review is there in Today and keeps its size there; the reviewer agent came in with Pilot and was resized in the file.
    expect(resizedFromPhaseOn(was, doc(), PILOT)).toEqual(['n_review'])
    expect(movedFromPhaseOn(was, doc(), PILOT)).toEqual([])
    expect(resizedInEveryPhase(was, doc(), PILOT)).toEqual([])
    expect(changedInEveryPhase(was, doc(), PILOT)).toEqual(NOTHING)
    for (const inHand of [SCALE, TODAY, undefined]) expect(resizedFromPhaseOn(was, doc(), inHand)).toEqual([])
    expect(resizedFromPhaseOn(was, { ...doc(), id: 'other' }, PILOT)).toEqual([])
  })

  it('a step that made the shape another sort of shape from the phase in hand on, which works out another size, did not resize it', () => {
    takeInHand(PILOT)
    const was = doc()
    act(() => useDoc.getState().becomeShape(['n_review'], { concept: 'database' }))
    expect(doc().nodes.n_review.later).toEqual([{ from: PILOT, concept: 'database' }])
    expect(resizedFromPhaseOn(was, doc(), PILOT)).toEqual([])
    expect(resizedInEveryPhase(was, doc(), PILOT)).toEqual([])
  })

  it('a size written into the file itself and a turn are of every phase for a shape that was there before the phase in hand, each said once in a visit', () => {
    vi.useFakeTimers()
    takeInHand(PILOT)
    const was = doc()
    act(() => widen('n_review'))
    expect(resizedInEveryPhase(was, doc(), PILOT)).toEqual(['n_review'])
    expect(resizedFromPhaseOn(was, doc(), PILOT)).toEqual([])
    expect(resizedInEveryPhase(was, doc(), undefined)).toEqual([])
    expect(said.moved).toBe('“Review” resized in every phase.')
    act(() => void vi.advanceTimersByTime(LIVE_NOTICE_MS))
    const before = doc()
    act(() => useDoc.getState().updateNode('n_review', { rotation: 45 }))
    expect(turnedInEveryPhase(before, doc(), PILOT)).toEqual(['n_review'])
    expect(turnedInEveryPhase(before, doc(), TODAY)).toEqual([])
    expect(said.moved).toBe('“Review” turned in every phase.')
    act(() => void vi.advanceTimersByTime(LIVE_NOTICE_MS))
    act(() => [widen('n_review'), useDoc.getState().updateNode('n_review', { rotation: 90 })])
    expect(said.moved).toBeNull()
  })
})

/** The three changes that hold in every phase, each as one write of the store, with what is changed by it. */
const CHANGES = [
  ['a rename', () => useDoc.getState().updateNode('n_review', { label: 'Second look' }), { shapes: ['n_review'], connectors: [] }],
  ['a change of look', () => useDoc.getState().updateNode('n_review', { style: { fill: '#123456' } }), { shapes: ['n_review'], connectors: [] }],
  ['a change of a connector’s ends', () => useDoc.getState().updateEdge('e_ticket_build', { target: { nodeId: 'n_review' } }), { shapes: [], connectors: ['e_ticket_build'] }],
] as const

describe('a rename that counts from the phase in hand on, and how the app says it', () => {
  // The first case of this file whose rename counts from the phase in hand on: the sentence is said once in a visit of the page, which a file's run is.
  it('is said once in a visit, whole, after the step, by the name that the phase in hand now draws; a shape that came in with the phase in hand says nothing', () => {
    vi.useFakeTimers()
    takeInHand(PILOT)
    act(() => nameShapes(['n_reviewer_agent'], 'Second reader'))
    expect(said.moved).toBeNull()
    act(() => nameShapes(['n_review'], 'Second look'))
    expect(doc().nodes.n_review.label).toBe('Review')
    expect(said.moved).toBe('“Second look” renamed from “Pilot” on. Earlier phases keep it as it was.')
    act(() => void vi.advanceTimersByTime(LIVE_NOTICE_MS))
    expect(said.moved).toBeNull()
    act(() => nameShapes(['n_review'], 'Third look'))
    expect(said.moved).toBeNull()
  })

  it('sees the shapes that the phase in hand draws with another name while every earlier phase draws them as it did, and such a rename is not of every phase', () => {
    takeInHand(PILOT)
    const was = doc()
    act(() => nameShapes(['n_review', 'n_reviewer_agent'], 'Second look'))
    expect(renamedFromPhaseOn(was, doc(), PILOT)).toEqual(['n_review'])
    expect(changedInEveryPhase(was, doc(), PILOT)).toEqual(NOTHING)
    for (const inHand of [SCALE, TODAY, undefined]) expect(renamedFromPhaseOn(was, doc(), inHand)).toEqual([])
    expect(renamedFromPhaseOn(was, { ...doc(), id: 'other' }, PILOT)).toEqual([])
  })

  it('sees no shape whose name was written into the file itself: that name is of every phase', () => {
    // With no phase in hand nothing is said of the write: the sentence of every phase keeps its one time for its own case.
    takeInHand(null)
    const was = doc()
    act(() => useDoc.getState().updateNode('n_review', { label: 'Second look' }))
    expect(renamedFromPhaseOn(was, doc(), PILOT)).toEqual([])
    expect(changedInEveryPhase(was, doc(), PILOT)).toEqual({ shapes: ['n_review'], connectors: [] })
  })
})

describe('a rename, a change of look and of a connector’s ends made with a later phase in hand, and how the app says them', () => {
  // The first case of this file that makes such a change while a later phase is in hand: the sentence is said once in a visit of the page, which a file's run is.
  it('the first of them is said once in a visit, after its step: not in Bottleneck, not with all phases at once or the first in hand, not for a shape that came in with the phase in hand; a second change of any of the three says nothing', () => {
    vi.useFakeTimers()
    const rename = (id: string, label: string) => act(() => useDoc.getState().updateNode(id, { label }))
    // In Bottleneck no phase holds the stage, whatever is in hand.
    view('bottleneck')
    act(() => useUI.getState().showPhase(PILOT))
    rename('n_review', 'Renamed in Bottleneck')
    expect(said.moved).toBeNull()
    for (const inHand of [null, TODAY]) {
      takeInHand(inHand)
      rename('n_review', `Renamed with ${inHand ?? 'no phase'} in hand`)
      expect(said.moved).toBeNull()
    }
    takeInHand(PILOT)
    rename('n_reviewer_agent', 'Came in with Pilot')
    expect(said.moved).toBeNull()
    // The name that the phase in hand draws, which the shape has from that phase on; the look is changed for every phase.
    act(() => useDoc.getState().apply((draft) => void (draft.nodes.n_review.later = [{ from: PILOT, label: 'Second look' }])))
    act(() => useDoc.getState().updateNode('n_review', { style: { fill: '#123456' } }))
    expect(said.moved).toBe(REVIEW_CHANGED)
    act(() => void vi.advanceTimersByTime(LIVE_NOTICE_MS))
    expect(said.moved).toBeNull()
    for (const [, change] of CHANGES) {
      act(() => change())
      expect(said.moved).toBeNull()
    }
  })

  it.each(CHANGES)('%s is of every phase for a thing that was there before the phase in hand, and of none with no later phase in hand or on another drawing', (_kind, change, changed) => {
    const was = doc()
    act(() => change())
    expect(changedInEveryPhase(was, doc(), PILOT)).toEqual(changed)
    expect(changedInEveryPhase(was, doc(), undefined)).toEqual(NOTHING)
    expect(changedInEveryPhase(was, { ...doc(), id: 'other' }, PILOT)).toEqual(NOTHING)
  })

  it('is of no phase before for a shape that came in with the phase in hand, and nothing is changed by a move alone', () => {
    const was = doc()
    act(() => useDoc.getState().updateNode('n_reviewer_agent', { label: 'Second reader' }))
    expect(changedInEveryPhase(was, doc(), PILOT)).toEqual(NOTHING)
    expect(changedInEveryPhase(was, doc(), SCALE)).toEqual({ shapes: ['n_reviewer_agent'], connectors: [] })
    const before = doc()
    act(() => shift('n_review'))
    expect(changedInEveryPhase(before, doc(), PILOT)).toEqual(NOTHING)
    expect(changedInEveryPhase(doc(), doc(), PILOT)).toEqual(NOTHING)
  })
})

describe('what a new shape comes in with, and how the app says it', () => {
  // The first case of this file that draws: the sentence is said once in a visit of the page, which a file's run is.
  it('says so once in a visit of the page, for as long as a notice of the status line stands', () => {
    vi.useFakeTimers()
    expect(said.notice).toBeNull()
    draw('n_first')
    expect(said.notice).toBe(ONE_SHAPE)
    // While the new shape's name is typed the line says the keys of typing: the sentence's time has not begun.
    act(() => useUI.setState({ editing: { id: 'n_first' } as never }))
    act(() => void vi.advanceTimersByTime(LIVE_NOTICE_MS * 2))
    expect(said.notice).toBe(ONE_SHAPE)
    act(() => useUI.setState({ editing: null }))
    act(() => void vi.advanceTimersByTime(LIVE_NOTICE_MS))
    expect(said.notice).toBeNull()
    draw('n_second')
    expect(said.notice).toBeNull()
  })

  it('in Bottleneck a drawn shape is there from the first phase whatever is in hand, and its row reads the first phase’s name', () => {
    view('bottleneck')
    act(() => useUI.getState().showPhase(PILOT))
    draw('n_new')
    expect(doc().nodes.n_new.phase).toBeUndefined()
    act(() => select(['n_new']))
    act(() => root.render(<PhaseRows />))
    expect(host.textContent).toBe('Comes in withTodayGone fromit stays')
  })

  it('in the view Phases and in Build with Pilot in hand it comes in with Pilot; an operation that names a phase is given that phase in every view', () => {
    act(() => useUI.getState().showPhase(PILOT))
    view('phases')
    draw('n_in_view')
    expect(doc().nodes.n_in_view.phase).toBe(PILOT)
    view('build')
    draw('n_in_build')
    expect(doc().nodes.n_in_build.phase).toBe(PILOT)
    draw('n_named', SCALE)
    expect(doc().nodes.n_named.phase).toBe(SCALE)
  })

  it('a copy made in Build with all phases at once keeps its original’s phase; with a phase in hand it comes in with that phase', () => {
    act(() => select(['n_reviewer_agent']))
    expect(phasesOfWhatComes(() => void runCommand('edit.duplicate'))).toEqual([PILOT])
    act(() => useUI.getState().showPhase(SCALE))
    act(() => select(['n_reviewer_agent']))
    expect(phasesOfWhatComes(() => void runCommand('edit.duplicate'))).toEqual([SCALE])
  })

  it('a connector made by “Connect the selected shapes” is there from the first phase in Bottleneck, whatever is in hand; in Build and in the view Phases it comes in with the phase in hand', () => {
    const phasesOfConnectors = (from: string, to: string): (string | undefined)[] => {
      const before = new Set(Object.keys(doc().edges))
      act(() => select([from, to]))
      act(() => void runCommand('insert.connector'))
      return Object.keys(doc().edges)
        .filter((id) => !before.has(id))
        .map((id) => doc().edges[id].phase)
    }
    view('bottleneck')
    act(() => useUI.getState().showPhase(PILOT))
    expect(phasesOfConnectors('n_ticket', 'n_review')).toEqual([undefined])
    view('build')
    expect(phasesOfConnectors('n_build', 'n_production')).toEqual([PILOT])
    view('phases')
    expect(phasesOfConnectors('n_ticket', 'n_manual_deploy')).toEqual([PILOT])
  })

  it('a paste keeps its original’s phase with all phases at once; in Build and in the view Phases it comes in with the phase in hand', () => {
    act(() => select(['n_reviewer_agent']))
    const copied = copySelection() as string
    expect(phasesOfWhatComes(() => void pasteText(copied))).toEqual([PILOT])
    act(() => useUI.getState().showPhase(SCALE))
    expect(phasesOfWhatComes(() => void pasteText(copied))).toEqual([SCALE])
    view('phases')
    expect(phasesOfWhatComes(() => void pasteText(copied))).toEqual([SCALE])
  })

  it('a block inserted in Bottleneck is there from the first phase whatever is in hand; in Build and in the view Phases it comes in with the phase in hand', () => {
    view('bottleneck')
    act(() => useUI.getState().showPhase(PILOT))
    expect(new Set(phasesOfWhatComes(() => void useDoc.getState().insertBlock(reviewBlock(), { on: 'e_ticket_build' })))).toEqual(new Set([undefined]))
    view('build')
    expect(new Set(phasesOfWhatComes(() => void useDoc.getState().insertBlock(reviewBlock(), { on: 'e_reviewer_agent_review' })))).toEqual(new Set([PILOT]))
    view('phases')
    expect(new Set(phasesOfWhatComes(() => void useDoc.getState().insertBlock(reviewBlock(), { on: 'e_build_reviewer_agent' })))).toEqual(new Set([PILOT]))
  })

  it.each([
    ['one drawn in Build', (now: ArchDocument) => now, 'build', 1],
    ['one drawn in Simulate', (now: ArchDocument) => now, 'simulate', 1],
    ['one drawn in Movie', (now: ArchDocument) => now, 'movie', 1],
    ['one drawn in the view Phases, where the bar says its phase', (now: ArchDocument) => now, 'phases', 0],
    ['one that names a phase of its own', (now: ArchDocument) => ({ ...now, nodes: { ...now.nodes, n_new: { ...now.nodes.n_new, phase: PILOT } } }), 'build', 0],
    ['another drawing', (now: ArchDocument) => ({ ...now, id: 'other' }), 'build', 0],
    ['a drawing with no phases', (now: ArchDocument) => ({ ...now, phases: [] }), 'build', 0],
  ] as const)('counts the shapes that came in from the first phase: %s', (_name, change, factoryView, count) => {
    const before = doc()
    draw('n_new')
    expect(cameFromTheFirst(before, change(doc()), { appMode: 'factory', factoryView, phaseHolds: null })).toBe(count)
  })

  it('counts nothing while a phase holds the stage: what is drawn there comes in with it, and the window says the phase', () => {
    const before = doc()
    draw('n_new')
    expect(cameFromTheFirst(before, doc(), { appMode: 'factory', factoryView: 'build', phaseHolds: { phase: TODAY, shapes: [], gone: [] } })).toBe(0)
  })

  it('counts nothing in Basic and when no shape came', () => {
    const before = doc()
    draw('n_new')
    expect(cameFromTheFirst(before, doc(), { appMode: 'basic', factoryView: 'build', phaseHolds: null })).toBe(0)
    expect(cameFromTheFirst(doc(), doc(), { appMode: 'factory', factoryView: 'build', phaseHolds: null })).toBe(0)
  })
})
