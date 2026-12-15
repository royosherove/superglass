// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { factoryGraph } from '../../factory'
import { runKind } from '../../factory/build/usual'
import { factoryDoc } from '../../factory/engine/testkit'
import { createEdge, createNode } from '../../model/defaults'
import type { ArchDocument, ID, Selection } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { startShell } from '../../store/shellChoice'
import { useUI } from '../../store/uiStore'
import { BASIC_PLACE } from '../chrome/leanPlace'
import type { Place } from '../chrome/leanPlace'
import { asWhereNoFolderCame } from '../chrome/leanStands'
import { CONNECTOR_PART, CONNECTOR_PARTS } from '../inspector/connectorParts'
import { PART } from '../inspector/partNames'
import { SHAPE_PARTS } from '../inspector/shapeParts'
import { PLACES } from './places'
import { breakpointOnLine, goesWithInMore, pressedWords } from './pressed'

/*
 * Which words the tool line of the simple UI (UI-v2) holds for what is pressed, place by place (./pressed.ts):
 * the rule alone, by the real answer of whether the line holds them (../chrome/leanStands.ts), by the real
 * reading of the drawing as a run reads it and by the real lists of what a shape has and of what a connector has. The buttons are ./ToolLine.test.tsx's and ./PressedTools.test.tsx's,
 * the panel that a word opens ./PartWord.test.tsx's.
 */

/** A view that was added while the app runs. */
const ADDED: Place = 'x-costs'
/** The diagram inside the shape "door". */
const INSIDE = 'inner'

/**
 * A drawing with a shape of each kind that these rows name: a start, an agent, a system that the agent calls, a
 * place where work waits and a budget, which have rows of a run; a text and a zone, as the app makes them, which
 * take no part in one; and a shape with a diagram inside, in which one shape takes part and a zone takes none.
 */
function drawing(): ArchDocument {
  const doc = factoryDoc(
    [
      { id: 'trigger', role: 'source', every: 60 },
      { id: 'agent', by: 'agent' },
      { id: 'api', by: 'system' },
      { id: 'line', role: 'wait' },
      { id: 'budget', role: 'none', budget: 500 },
      { id: 'door', inside: INSIDE },
    ],
    [
      { id: 'in', from: 'trigger', to: 'agent' },
      { id: 'calls', from: 'agent', to: 'api', role: 'call' },
    ],
    { [INSIDE]: { shapes: [{ id: 'step' }], connectors: [] } },
  )
  doc.nodes.title = createNode({ id: 'title', layerId: doc.groundLayerId, kind: 'text', label: 'A title' })
  doc.nodes.zone = createNode({ id: 'zone', layerId: doc.groundLayerId, kind: 'zone', label: 'A zone' })
  const inside = doc.diagrams![INSIDE]
  inside.nodes.frame = createNode({ id: 'frame', layerId: inside.groundLayerId, kind: 'zone', label: 'A frame' })
  return doc
}

const one = (id: ID): Selection => ({ nodeIds: [id], edgeIds: [] })
/** What a run takes each of these shapes of the diagram on the stage for, by the house's own reading (`scope`: the shape that was opened to reach it). */
const kinds = (ids: readonly ID[], scope = ''): string[] => ids.map((id) => runKind(factoryGraph().stations.get(`${scope}${id}`)!, factoryGraph()))

/** Connectors alone. */
const lines = (...ids: ID[]): Selection => ({ nodeIds: [], edgeIds: ids })
const THE_FOUR = ['rename', 'look', 'delete', 'more']
const THE_FOUR_OF_A_CONNECTOR = ['is', 'look', 'delete', 'more']
const WITH_WHAT_IT_DOES = ['rename', 'does', 'look', 'delete', 'more']
/** For a shape that is not of the diagram on the stage: no part of it is in sight, and no word that opens one stands. */
const OF_ANOTHER_DIAGRAM = ['rename', 'delete', 'more']
const HAVE_ROWS = ['agent', 'api', 'trigger', 'line', 'budget']
const HAVE_NONE = ['title', 'zone']
/** Several shapes alone; and shapes with connectors. */
const several = (...ids: ID[]): Selection => ({ nodeIds: ids, edgeIds: [] })
/** The words over pressed shapes where a run is read. */
const WHERE_A_RUN_IS_READ = ['breakpoint', 'more']
const mix = (shapes: ID[], ...connectors: ID[]): Selection => ({ nodeIds: shapes, edgeIds: connectors })

beforeEach(() => {
  localStorage.clear()
  useDoc.getState().setDocument(drawing())
  useUI.setState({ appMode: 'factory', factoryView: 'build' })
  startShell('lean')
})

afterEach(() => {
  startShell(null)
  asWhereNoFolderCame()
  vi.restoreAllMocks()
})

describe('the words of what is pressed, place by place', () => {
  it('with one shape pressed that has no rows of a run the words are Rename, Look, Delete and More in Build and on a plain diagram, in that order, More last; in each of the six other places the word of a breakpoint and More', () => {
    const TITLE = one('title')
    expect([pressedWords('build', TITLE), pressedWords(BASIC_PLACE, TITLE)]).toEqual([THE_FOUR, THE_FOUR])
    const others = PLACES.map((place) => place.view).filter((view) => view !== 'build')
    expect(others).toHaveLength(6)
    for (const place of [...others, ADDED]) expect(pressedWords(place, TITLE), place).toEqual(WHERE_A_RUN_IS_READ)
    // Nothing where the line does not hold the words: nothing pressed; and the classic UI.
    expect(pressedWords('build', { nodeIds: [], edgeIds: [] })).toEqual([])
    startShell(null)
    expect(pressedWords('build', TITLE)).toEqual([])
  })

  it('What it does stands in Build for one pressed shape that has rows of a run: an agent, a called system, a start, a wait, a budget; not for a text or a zone that takes no part; not on a plain diagram; in none of the six other places; not for a connector', () => {
    expect([kinds(HAVE_ROWS), kinds(HAVE_NONE)]).toEqual([['agent', 'called', 'start', 'wait', 'budget'], ['none', 'none']])
    // Before Delete, which keeps its spot beside More whatever is pressed.
    for (const id of HAVE_ROWS) expect(pressedWords('build', one(id)), id).toEqual(WITH_WHAT_IT_DOES)
    for (const id of HAVE_NONE) expect(pressedWords('build', one(id)), id).toEqual(THE_FOUR)
    const AGENT = one('agent')
    expect(pressedWords(BASIC_PLACE, AGENT)).toEqual(THE_FOUR)
    const others = PLACES.map((place) => place.view).filter((view) => view !== 'build')
    for (const place of [...others, ADDED]) expect(pressedWords(place, AGENT), place).toEqual(WHERE_A_RUN_IS_READ)
    // A connector alone has words of its own, and this is none of them; nor does it stand for a shape with a connector, which has no word that opens a part.
    expect(pressedWords('build', { nodeIds: [], edgeIds: ['in'] })).not.toContain('does')
    expect(pressedWords('build', mix(['agent'], 'in'))).not.toContain('does')
  })

  it('Look stands wherever the list of what a shape has shows the part of the shape’s colours: in Build and on a plain diagram, for one pressed shape of any kind and for several, after What it does and before Delete; where the list does not show that part the word is gone; not where a run is read, not for a shape with a connector, not in the classic UI (a guard)', () => {
    const doc = useDoc.getState().doc
    const shows = vi.spyOn(SHAPE_PARTS.find((part) => part.id === PART.colours)!, 'shows')
    // Every kind alike: the folder names no kind, and the list has the part for each.
    for (const id of [...HAVE_ROWS, ...HAVE_NONE]) expect([pressedWords('build', one(id)).includes('look'), pressedWords(BASIC_PLACE, one(id)).includes('look')], id).toEqual([true, true])
    // The list is asked as the page Properties asks it: the pressed shape alone, in the interface of the place.
    expect(pressedWords('build', one('agent'))).toEqual(WITH_WHAT_IT_DOES)
    expect(shows.mock.calls.at(-1)).toEqual([{ nodes: [doc.nodes.agent], ids: ['agent'], factory: true, together: false }, doc])
    expect(pressedWords(BASIC_PLACE, one('title'))).toEqual(THE_FOUR)
    expect(shows.mock.calls.at(-1)).toEqual([{ nodes: [doc.nodes.title], ids: ['title'], factory: false, together: false }, doc])
    // The list's answer is the word's: a shape for which the list has no such part brings no Look.
    shows.mockReturnValue(false)
    expect([pressedWords('build', one('agent')), pressedWords(BASIC_PLACE, one('title'))]).toEqual([['rename', 'does', 'delete', 'more'], ['rename', 'delete', 'more']])
    shows.mockRestore()
    // Several shapes have it as one has. Where a run is read, for a shape with a connector and in the classic UI the line holds no Look.
    expect([pressedWords('build', several('agent', 'api')).includes('look'), pressedWords(BASIC_PLACE, several('title', 'zone')).includes('look')]).toEqual([true, true])
    const others = PLACES.map((place) => place.view).filter((view) => view !== 'build')
    for (const place of [...others, ADDED]) expect(pressedWords(place, one('agent')), place).not.toContain('look')
    expect(pressedWords('build', mix(['agent'], 'in'))).not.toContain('look')
    startShell(null)
    expect(pressedWords('build', one('agent'))).toEqual([])
  })

  it('What it needs stands for pressed slots alone, after What it does and before Look, in Build and on a plain diagram, for one slot and for several; not for a shape that is no slot, not for a slot beside one that is none, not with a connector beside it, not where a run is read', () => {
    // Two shapes that take no part in a run and one that does are made slots, each by saying what it is.
    useDoc.getState().updateNodes(['title', 'zone', 'agent'], (node) => ({ factory: { ...node.factory, facts: { is: 'durable-store' } } }))
    expect([pressedWords('build', one('title')), pressedWords(BASIC_PLACE, one('title'))]).toEqual([['rename', 'needs', 'look', 'delete', 'more'], ['rename', 'needs', 'look', 'delete', 'more']])
    expect([pressedWords('build', one('agent')), pressedWords(BASIC_PLACE, one('agent'))]).toEqual([['rename', 'does', 'needs', 'look', 'delete', 'more'], ['rename', 'needs', 'look', 'delete', 'more']])
    expect([pressedWords('build', several('title', 'zone')), pressedWords(BASIC_PLACE, several('title', 'zone'))]).toEqual([['putIn', 'needs', 'look', 'delete', 'more'], ['needs', 'look', 'delete', 'more']])
    // A shape that is no slot, alone and beside a slot; a slot with a connector; a slot where a run is read.
    expect([pressedWords('build', one('api')), pressedWords('build', several('title', 'api')), pressedWords(BASIC_PLACE, several('title', 'api'))].map((words) => words.includes('needs'))).toEqual([false, false, false])
    expect(pressedWords('build', mix(['agent'], 'in'))).toEqual(['delete', 'more'])
    const others = PLACES.map((place) => place.view).filter((view) => view !== 'build')
    for (const place of [...others, ADDED]) expect(pressedWords(place, one('title')), place).toEqual(WHERE_A_RUN_IS_READ)
  })

  it('a connector pressed in Build: What it is, Look, Delete, More; on a plain diagram no What it is; in another place More alone; no Rename over a connector; the list of what a connector has is asked, and its answer is the word’s', () => {
    const doc = useDoc.getState().doc
    const others = PLACES.map((place) => place.view).filter((view) => view !== 'build')
    // A hand-off and a call alike: the folder names no kind of connector.
    for (const id of ['in', 'calls']) {
      expect([pressedWords('build', lines(id)), pressedWords(BASIC_PLACE, lines(id))], id).toEqual([THE_FOUR_OF_A_CONNECTOR, ['look', 'delete', 'more']])
      for (const place of [...others, ADDED]) expect(pressedWords(place, lines(id)), place).toEqual(['more'])
    }
    // The list is asked as the page Properties asks it: the pressed connectors alone, in the interface of the place.
    const [run, line] = [CONNECTOR_PART.run, CONNECTOR_PART.line].map((id) => vi.spyOn(CONNECTOR_PARTS.find((part) => part.id === id)!, 'shows'))
    expect(pressedWords('build', lines('calls'))).toEqual(THE_FOUR_OF_A_CONNECTOR)
    expect(line.mock.calls.at(-1)).toEqual([{ edges: [doc.edges.calls], ids: ['calls'], factory: true, together: false }, doc])
    expect(pressedWords(BASIC_PLACE, lines('in'))).toEqual(['look', 'delete', 'more'])
    expect(run.mock.calls.at(-1)).toEqual([{ edges: [doc.edges.in], ids: ['in'], factory: false, together: false }, doc])
    // The list's answer is the word's: where it has no such part the word is gone.
    run.mockReturnValue(false)
    expect(pressedWords('build', lines('in'))).toEqual(['look', 'delete', 'more'])
    line.mockReturnValue(false)
    expect([pressedWords('build', lines('in')), pressedWords(BASIC_PLACE, lines('in'))]).toEqual([['delete', 'more'], ['delete', 'more']])
    run.mockRestore()
    line.mockRestore()
    // A connector that is not of the diagram on the stage: no part of it is in sight, and no word that opens one stands.
    expect(pressedWords('build', lines('gone'))).toEqual(['delete', 'more'])
    startShell(null)
    expect(pressedWords('build', lines('in'))).toEqual([])
  })

  it('several connectors: the same words as one, in Build, on a plain diagram and where a run is read; with a shape beside them Delete and More', () => {
    const BOTH = lines('in', 'calls')
    expect([pressedWords('build', BOTH), pressedWords(BASIC_PLACE, BOTH), pressedWords('observe', BOTH)]).toEqual([THE_FOUR_OF_A_CONNECTOR, ['look', 'delete', 'more'], ['more']])
    expect(pressedWords('build', mix(['agent'], 'in', 'calls'))).toEqual(['delete', 'more'])
  })

  it('several shapes: Put in… leads in Build, then What it does where one of them at least has rows of a run, Look, Delete and More, and no Rename; on a plain diagram, where Put in… is no command, Look, Delete and More; where a run is read the word of a breakpoint and More; the list of what a shape has is asked for all of them together', () => {
    const doc = useDoc.getState().doc
    expect(pressedWords('build', several('agent', 'title'))).toEqual(['putIn', 'does', 'look', 'delete', 'more'])
    expect(pressedWords('build', several('title', 'zone'))).toEqual(['putIn', 'look', 'delete', 'more'])
    expect(pressedWords(BASIC_PLACE, several('agent', 'api', 'title'))).toEqual(['look', 'delete', 'more'])
    const others = PLACES.map((place) => place.view).filter((view) => view !== 'build')
    for (const place of [...others, ADDED]) expect(pressedWords(place, several('agent', 'api')), place).toEqual(WHERE_A_RUN_IS_READ)
    // The list is asked as the page Properties asks it: the pressed shapes alone, all of them; and its answer is the word's.
    const shows = vi.spyOn(SHAPE_PARTS.find((part) => part.id === PART.colours)!, 'shows')
    expect(pressedWords('build', several('agent', 'api'))).toEqual(['putIn', 'does', 'look', 'delete', 'more'])
    expect(shows.mock.calls.at(-1)).toEqual([{ nodes: [doc.nodes.agent, doc.nodes.api], ids: ['agent', 'api'], factory: true, together: false }, doc])
    shows.mockReturnValue(false)
    expect(pressedWords('build', several('agent', 'api'))).toEqual(['putIn', 'does', 'delete', 'more'])
    shows.mockRestore()
    startShell(null)
    expect(pressedWords('build', several('agent', 'api'))).toEqual([])
  })

  it('shapes with connectors: Put in… from two shapes on, Delete and More, and no word that opens a part; one shape with connectors: Delete and More; on a plain diagram Delete and More; where a run is read the word of a breakpoint and More', () => {
    expect(pressedWords('build', mix(['agent', 'api'], 'calls'))).toEqual(['putIn', 'delete', 'more'])
    expect(pressedWords('build', mix(['trigger', 'agent', 'api'], 'in', 'calls'))).toEqual(['putIn', 'delete', 'more'])
    expect(pressedWords('build', mix(['agent'], 'in', 'calls'))).toEqual(['delete', 'more'])
    expect([pressedWords(BASIC_PLACE, mix(['agent', 'api'], 'calls')), pressedWords(BASIC_PLACE, mix(['agent'], 'in'))]).toEqual([['delete', 'more'], ['delete', 'more']])
    const others = PLACES.map((place) => place.view).filter((view) => view !== 'build')
    for (const place of [...others, ADDED]) expect(pressedWords(place, mix(['agent', 'api'], 'calls')), place).toEqual(WHERE_A_RUN_IS_READ)
    startShell(null)
    expect(pressedWords('build', mix(['agent', 'api'], 'calls'))).toEqual([])
  })

  it('the word of a breakpoint stands directly before More in each place where a run is read and in a place that a view added: for one shape, for several, for a text and a zone, and for shapes with connectors; not in Build and not on a plain diagram; not over connectors alone; one answer says where it stands', () => {
    const others = PLACES.map((place) => place.view).filter((view) => view !== 'build')
    const SHAPES = [one('agent'), several('trigger', 'agent', 'api'), one('title'), one('zone'), mix(['agent'], 'in'), mix(['agent', 'api'], 'in', 'calls')]
    const told = (place: Place, selection: Selection) => [pressedWords(place, selection), breakpointOnLine(place, selection)]
    for (const place of [...others, ADDED]) {
      for (const selection of SHAPES) expect(told(place, selection), `${place}: ${JSON.stringify(selection)}`).toEqual([WHERE_A_RUN_IS_READ, true])
      for (const selection of [lines('in'), lines('in', 'calls')]) expect(told(place, selection), `${place}: ${JSON.stringify(selection)}`).toEqual([['more'], false])
    }
    // Where a drawing is made the line holds the words of drawing, and this is none of them.
    for (const place of ['build', BASIC_PLACE] as const) {
      for (const selection of [...SHAPES, lines('in')]) expect([pressedWords(place, selection).includes('breakpoint'), breakpointOnLine(place, selection)], `${place}: ${JSON.stringify(selection)}`).toEqual([false, false])
    }
  })

  it('inside an open diagram it stands for a shape that takes part there, and not for one that takes none: the shape is found by the open diagram’s scope, as the view finds it (a guard)', () => {
    expect(pressedWords('build', one('step'))).toEqual(OF_ANOTHER_DIAGRAM)
    expect(useDoc.getState().enterDiagram('door')).toBe(true)
    expect(kinds(['step', 'frame'], 'door/')).toEqual(['other', 'none'])
    expect([pressedWords('build', one('step')), pressedWords('build', one('frame'))]).toEqual([WITH_WHAT_IT_DOES, THE_FOUR])
    // A shape of the diagram outside is not one of the open diagram: no row of it stands in sight there.
    expect(pressedWords('build', one('agent'))).toEqual(OF_ANOTHER_DIAGRAM)
  })
})

describe('whether “More” of what is pressed holds the row that adds what goes with a shape', () => {
  /** The drawing with an agent and an LLM gateway beside its shapes, each made from its concept as the app makes one, a connector between the two, and one more such agent in the diagram inside “door”. */
  beforeEach(() => {
    const doc = drawing()
    doc.nodes.helper = createNode({ id: 'helper', layerId: doc.groundLayerId, concept: 'agent', x: 900 })
    doc.nodes.gateway = createNode({ id: 'gateway', layerId: doc.groundLayerId, concept: 'llm-gateway', x: 1300 })
    doc.edges.asks = createEdge({ id: 'asks', source: 'helper', target: 'gateway' })
    const inside = doc.diagrams![INSIDE]
    inside.nodes.inner = createNode({ id: 'inner', layerId: inside.groundLayerId, concept: 'agent', x: 400 })
    useDoc.getState().setDocument(doc)
  })
  const DRAWN = ['build', BASIC_PLACE] as const

  it('holds it in Build and on a plain diagram for one pressed shape that the table of what goes with a shape has rows for: an agent and an LLM gateway, each made from its concept; not for a text, a zone or a shape made from no concept', () => {
    for (const place of DRAWN) {
      expect(['helper', 'gateway'].map((id) => goesWithInMore(place, one(id))), place).toEqual([true, true])
      // The shapes "agent" and "api" are an agent and a system to a run and are made from no concept: the table has no row for them.
      expect(['title', 'zone', 'agent', 'api'].map((id) => goesWithInMore(place, one(id))), place).toEqual([false, false, false, false])
    }
  })

  it('holds it for one shape and nothing beside it: not for several shapes, not with a connector beside the shape, not for connectors alone and not with nothing pressed', () => {
    const others = [several('helper', 'gateway'), mix(['helper'], 'asks'), lines('asks'), { nodeIds: [], edgeIds: [] }]
    for (const place of DRAWN) expect(others.map((selection) => goesWithInMore(place, selection)), place).toEqual([false, false, false, false])
  })

  it('holds it in none of the six places where a run is read, nor in a place that a view added', () => {
    const read = [...PLACES.map((place) => place.view).filter((view) => view !== 'build'), ADDED]
    expect(read).toHaveLength(7)
    expect(read.filter((place) => goesWithInMore(place, one('helper')))).toEqual([])
  })

  it('inside an open diagram holds it for an agent of that diagram and not for an agent of the diagram outside: the shape is found in the drawing on the stage (a guard)', () => {
    expect([goesWithInMore('build', one('inner')), goesWithInMore('build', one('helper'))]).toEqual([false, true])
    expect(useDoc.getState().enterDiagram('door')).toBe(true)
    expect([goesWithInMore('build', one('inner')), goesWithInMore('build', one('helper')), goesWithInMore('build', one('step'))]).toEqual([true, false, false])
  })
})
