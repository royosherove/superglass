import { beforeEach, describe, expect, it } from 'vitest'
import type { ArchDocument, ID, NodeFactory } from '../model/types'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { factoryDoc } from './engine/testkit'
import { stationLook } from './stage'

/**
 * The line of numbers under a shape on a drawing that is marked as not meant to run as a factory: only a shape
 * that stores a number of its line says it; the usual numbers of a kind of shape stay off the drawing. With the
 * mark off every line is back.
 */

/** The shapes that store no number of their own, the one that stores how long it takes alone, and the one that work goes inside. */
const NOTHING_SET: readonly ID[] = ['start', 'agent']
const TIME_SET = 'review'
const OPENS = 'team'

/** Backlog → Coding agent → Review → Team (a diagram inside): shapes of the Library, with only what each is said to store. */
function drawing(): ArchDocument {
  const doc = factoryDoc(
    [{ id: 'start' }, { id: 'agent' }, { id: TIME_SET }, { id: OPENS, inside: 'inner' }],
    [
      { id: 'toAgent', from: 'start', to: 'agent' },
      { id: 'toReview', from: 'agent', to: TIME_SET },
      { id: 'toTeam', from: TIME_SET, to: OPENS },
    ],
    { inner: { shapes: [{ id: 'in', role: 'source' }, { id: 'step', takes: 5 }], connectors: [{ id: 'inside', from: 'in', to: 'step' }] } },
  )
  const made = (id: ID, concept: string, stored?: Partial<NodeFactory>) => Object.assign(doc.nodes[id], { concept, factory: stored })
  made('start', 'task-board')
  made('agent', 'ephemeral-agent')
  // One of the two numbers of its line: how many at once is the usual one of a coding agent.
  made(TIME_SET, 'ephemeral-agent', { takes: 1200 })
  doc.nodes[OPENS].factory = {}
  return doc
}

const mark = (marked: boolean) => useDoc.getState().updateFactory({ picture: marked })
const under = (id: ID) => stationLook(id).badge
const all = () => Object.fromEntries([...NOTHING_SET, TIME_SET, OPENS].map((id) => [id, under(id)]))

beforeEach(() => {
  useUI.setState({ appMode: 'factory', factoryView: 'build', presenting: false, exporting: false, hoveredNodeId: null, selection: { nodeIds: [], edgeIds: [] } })
  useUI.getState().setLens('setup')
  useDoc.getState().setDocument(drawing())
})

describe('the line under a shape of a drawing marked as not meant to run as a factory', () => {
  it('is said by every shape while the drawing is not marked: the usual numbers too, and "work goes inside"', () => {
    for (const id of NOTHING_SET) expect(under(id)?.text, id).toMatch(/\d/)
    for (const id of NOTHING_SET) expect(under(id)?.set, id).toBeUndefined()
    expect(under(OPENS)).toEqual({ text: 'work goes inside', tone: 'plain', fill: null })
  })

  it('is not said by a shape that stores no number of it: no usual number, and not "work goes inside"', () => {
    mark(true)
    for (const id of [...NOTHING_SET, OPENS]) expect(under(id), id).toBeNull()
  })

  it('is said whole, as the person’s own, by a shape that stores one of its two numbers', () => {
    const notMarked = under(TIME_SET)
    expect(notMarked).toEqual({ text: expect.stringMatching(/^\d+ at once, 20 min$/), tone: 'plain', fill: null, set: true })
    mark(true)
    expect(under(TIME_SET)).toEqual(notMarked)
  })

  it('goes with the mark and comes back with it taken off: the stage forgets its lines when the document changes, and the mark is of the document', () => {
    const notMarked = all()
    mark(true)
    expect(all()).toEqual({ start: null, agent: null, [TIME_SET]: notMarked[TIME_SET], [OPENS]: null })
    mark(false)
    expect(all()).toEqual(notMarked)
    mark(true)
    expect(all()).toEqual({ start: null, agent: null, [TIME_SET]: notMarked[TIME_SET], [OPENS]: null })
  })

  it('with nothing chosen for the shapes to show, the pointer on a shape and a selected shape bring no usual number in Build', () => {
    useUI.getState().setLens('none')
    useUI.setState({ hoveredNodeId: 'agent', selection: { nodeIds: ['start'], edgeIds: [] } })
    expect(under('agent')?.text).toMatch(/\d/)
    expect(under('start')?.text).toMatch(/\d/)
    mark(true)
    expect(under('agent')).toBeNull()
    expect(under('start')).toBeNull()
    // A number of the person's own shows with nothing chosen, pointed at or not, as on every drawing.
    expect(under(TIME_SET)?.set).toBe(true)
  })
})
