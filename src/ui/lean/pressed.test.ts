// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { factoryGraph } from '../../factory'
import { runKind } from '../../factory/build/usual'
import { factoryDoc } from '../../factory/engine/testkit'
import { createNode } from '../../model/defaults'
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
import { pressedWords } from './pressed'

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
  it('with one shape pressed that has no rows of a run the words are Rename, Look, Delete and More in Build and on a plain diagram, in that order, More last; in each of the six other places More alone', () => {
    const TITLE = one('title')
    expect([pressedWords('build', TITLE), pressedWords(BASIC_PLACE, TITLE)]).toEqual([THE_FOUR, THE_FOUR])
    const others = PLACES.map((place) => place.view).filter((view) => view !== 'build')
    expect(others).toHaveLength(6)
    for (const place of [...others, ADDED]) expect(pressedWords(place, TITLE), place).toEqual(['more'])
    // Nothing where the line does not hold the words: two shapes, a shape with a connector, nothing pressed; and the classic UI.
    for (const selection of [{ nodeIds: ['title', 'zone'], edgeIds: [] }, { nodeIds: ['title'], edgeIds: ['in'] }, { nodeIds: [], edgeIds: [] }]) expect(pressedWords('build', selection), JSON.stringify(selection)).toEqual([])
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
    for (const place of [...others, ADDED]) expect(pressedWords(place, AGENT), place).toEqual(['more'])
    // A connector alone has words of its own, and this is none of them; beside a shape that has rows it keeps the bar, and the line holds no word.
    expect(pressedWords('build', { nodeIds: [], edgeIds: ['in'] })).not.toContain('does')
    expect(pressedWords('build', { nodeIds: ['agent'], edgeIds: ['in'] })).toEqual([])
  })

  it('Look stands wherever the list of what a shape has shows the part of the shape’s colours: in Build and on a plain diagram, for one pressed shape of any kind, after What it does and before Delete; where the list does not show that part the word is gone; not where a run is read, not for several shapes, not for a shape with a connector, not in the classic UI (a guard)', () => {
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
    // Where a run is read, for several shapes, for a shape with a connector and in the classic UI the line holds no Look.
    const others = PLACES.map((place) => place.view).filter((view) => view !== 'build')
    for (const place of [...others, ADDED]) expect(pressedWords(place, one('agent')), place).not.toContain('look')
    for (const selection of [{ nodeIds: ['agent', 'api'], edgeIds: [] }, { nodeIds: ['agent'], edgeIds: ['in'] }]) expect(pressedWords('build', selection), JSON.stringify(selection)).toEqual([])
    startShell(null)
    expect(pressedWords('build', one('agent'))).toEqual([])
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

  it('several connectors: the same words as one, in Build, on a plain diagram and where a run is read; with a shape beside them none', () => {
    const BOTH = lines('in', 'calls')
    expect([pressedWords('build', BOTH), pressedWords(BASIC_PLACE, BOTH), pressedWords('observe', BOTH)]).toEqual([THE_FOUR_OF_A_CONNECTOR, ['look', 'delete', 'more'], ['more']])
    expect(pressedWords('build', { nodeIds: ['agent'], edgeIds: ['in', 'calls'] })).toEqual([])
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
