// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ui } from '../../commands/defs/testkit'
import { trailOf } from '../../model/diagrams'
import { serializeDocument } from '../../model/validate'
import { openDiagramOf } from '../../scene/diagramTransition'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { press } from '../visited/go'
import { atRest, freshPage, visitByHand } from '../visited/testkit'
import { goElsewhere } from './goElsewhere'

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

/** The shapes the camera was sent to with their surroundings: the finder's own frame, which needs a stage. */
const framed = vi.hoisted(() => [] as string[])
vi.mock('./surroundings', () => ({ surroundingsOf: (id: string) => ({ asks: 'framed', send: () => framed.push(id) }) }))

/**
 * Going to a shape of another drawing of the document, on the places' small document: a, b and c in a row, with
 * ONE diagram inside, “Inside Client”, which `a` and `c` both open and which holds x and y (../visited/testkit.ts).
 */

const INSIDE = { diagram: 'g', name: 'Inside Client', way: ['a'] }
const TOP = { diagram: null, name: 'The top drawing', way: [] }

const doc = () => useDoc.getState().doc
const way = () => trailOf(doc()).map((frame) => frame.viaNodeId)
const selected = () => ui().selection.nodeIds
/** What a going must leave as it was: the document as a file holds it, to the byte; the length of Undo's list; the keeping mark. */
const written = () => ({ drawing: serializeDocument(doc()), undo: useDoc.getState().past.length, dirty: useDoc.getState().dirty })

beforeEach(() => {
  freshPage()
  framed.length = 0
})

describe('going to a shape of another drawing of the document', () => {
  it('opens the diagram inside through the shapes of the way, lights the shape alone and frames it with its surroundings', async () => {
    goElsewhere('x', INSIDE)
    await atRest()
    expect([way(), selected(), framed]).toEqual([['a'], ['x'], ['x']])
  })

  it('writes nothing: the document is the same to the byte, no step can be undone and nothing is marked to keep', async () => {
    const before = written()
    goElsewhere('x', INSIDE)
    await atRest()
    expect(way()).toEqual(['a'])
    expect(written()).toEqual(before)
  })

  it('enters through the selected shape where that one opens the diagram, and else by the way it was given', async () => {
    await visitByHand(['c'])
    goElsewhere('y', INSIDE)
    await atRest()
    expect([way(), selected()]).toEqual([['c'], ['y']])
    await openDiagramOf('c', { create: false }).then(atRest)
    goElsewhere('b', TOP)
    await atRest()
    goElsewhere('x', INSIDE)
    await atRest()
    expect([way(), selected()]).toEqual([['a'], ['x']])
  })

  it('goes back up, from inside, to a shape of the drawing above', async () => {
    await openDiagramOf('c', { create: false })
    await atRest()
    goElsewhere('b', TOP)
    await atRest()
    expect([way(), selected(), framed]).toEqual([[], ['b'], ['b']])
  })

  it('is one place visited: “Go back” returns to where the person was', async () => {
    await visitByHand(['b'])
    goElsewhere('x', INSIDE)
    await atRest()
    press('back')
    await atRest()
    expect([way(), selected()]).toEqual([[], ['b']])
  })

  it('does nothing in front of a room, where nothing is highlighted', async () => {
    useUI.setState({ presenting: true })
    goElsewhere('x', INSIDE)
    await atRest()
    expect([way(), selected(), framed]).toEqual([[], [], []])
  })
})
