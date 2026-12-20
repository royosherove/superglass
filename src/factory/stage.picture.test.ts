import { beforeEach, describe, expect, it } from 'vitest'
import type { ArchDocument, ID, NodeFactory } from '../model/types'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { factoryDoc } from './engine/testkit'
import { stationLook } from './stage'

/**
 * The line of numbers under a shape: on a drawing in which nothing says how work runs no shape says one, and the
 * usual numbers of a kind of shape stay off the drawing. Once a shape stores a number the drawing says how work
 * runs, and every line is said.
 */

/** The shapes that store no number of their own, the one a number is set on, and the one that work goes inside. */
const NOTHING_SET: readonly ID[] = ['start', 'step']
const TIME_SET = 'review'
const OPENS = 'team'

/** Start → Step → Review → Team (a diagram inside): plain shapes that store nothing of a run, as a drawing of a system has them. */
function drawing(): ArchDocument {
  const doc = factoryDoc(
    [{ id: 'start' }, { id: 'step' }, { id: TIME_SET }, { id: OPENS, inside: 'inner' }],
    [
      { id: 'toStep', from: 'start', to: 'step' },
      { id: 'toReview', from: 'step', to: TIME_SET },
      { id: 'toTeam', from: TIME_SET, to: OPENS },
    ],
    { inner: { shapes: [{ id: 'in' }, { id: 'last' }], connectors: [{ id: 'inside', from: 'in', to: 'last' }] } },
  )
  // The fixture stores every property of a run on each shape and connector: these store none.
  for (const content of [doc, ...Object.values(doc.diagrams ?? {})]) {
    for (const item of [...Object.values(content.nodes), ...Object.values(content.edges)]) delete item.factory
  }
  return doc
}

/** Sets how long the review takes, or takes every stored property of a run off it again. */
const setTime = (stored: Partial<NodeFactory> | undefined) =>
  useDoc.getState().apply((doc) => {
    if (stored) doc.nodes[TIME_SET].factory = stored
    else delete doc.nodes[TIME_SET].factory
  })
const under = (id: ID) => stationLook(id).badge
const all = () => Object.fromEntries([...NOTHING_SET, TIME_SET, OPENS].map((id) => [id, under(id)]))
const NONE = { start: null, step: null, [TIME_SET]: null, [OPENS]: null }

beforeEach(() => {
  useUI.setState({ appMode: 'factory', factoryView: 'build', presenting: false, exporting: false, hoveredNodeId: null, selection: { nodeIds: [], edgeIds: [] } })
  useUI.getState().setLens('setup')
  useDoc.getState().setDocument(drawing())
})

describe('the line under a shape of a drawing in which nothing says how work runs', () => {
  it('is said by no shape: no usual number, and not "work goes inside"', () => {
    expect(all()).toEqual(NONE)
  })

  it('is said by every shape once one shape stores a number: the usual numbers of the others too, and "work goes inside"', () => {
    setTime({ takes: 1200 })
    for (const id of NOTHING_SET) expect(under(id)?.text, id).toMatch(/\d/)
    for (const id of NOTHING_SET) expect(under(id)?.set, id).toBeUndefined()
    expect(under(TIME_SET)).toEqual({ text: '20 min', tone: 'plain', fill: null, set: true })
    expect(under(OPENS)).toEqual({ text: 'work goes inside', tone: 'plain', fill: null })
  })

  it('goes again with the number: the stage forgets its lines when the document changes, and the answer is of the document', () => {
    setTime({ takes: 1200 })
    const said = all()
    setTime(undefined)
    expect(all()).toEqual(NONE)
    setTime({ takes: 1200 })
    expect(all()).toEqual(said)
  })

  it('with nothing chosen for the shapes to show, the pointer on a shape and a selected shape bring no usual number in Build', () => {
    useUI.getState().setLens('none')
    useUI.setState({ hoveredNodeId: 'step', selection: { nodeIds: ['start'], edgeIds: [] } })
    expect(under('step')).toBeNull()
    expect(under('start')).toBeNull()
    setTime({ takes: 1200 })
    expect(under('step')?.text).toMatch(/\d/)
    expect(under('start')?.text).toMatch(/\d/)
    // A number of the person's own shows with nothing chosen, pointed at or not, as on every drawing.
    expect(under(TIME_SET)?.set).toBe(true)
  })
})
