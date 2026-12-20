import { beforeEach, describe, expect, it } from 'vitest'
import { readFactory } from '../factory/engine'
import { stationLook } from '../factory/stage'
import { setupLine } from '../factory/words'
import { notMeantToRun } from '../model/notMeantToRun'
import type { ArchDocument, ID } from '../model/types'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { loadSample, SAMPLES } from './index'

/**
 * The line of numbers under a shape, over every example that ships, as the stage says it when the shapes show
 * their numbers. An example in which nothing says how work runs says no line under any shape; every other
 * example says under each shape what the words of a line say of it, its usual numbers too.
 */

const example = (id: string) => loadSample(id) as ArchDocument
const QUIET = SAMPLES.map((sample) => sample.id).filter((id) => notMeantToRun(example(id)))
const SAYS_WORK = SAMPLES.map((sample) => sample.id).filter((id) => !QUIET.includes(id))

/** The example on the stage with its shapes showing their numbers. */
function shown(id: string): ArchDocument {
  useDoc.getState().setDocument(example(id))
  return useDoc.getState().doc
}

/** What each shape of the open drawing says under its name, by its id; a shape that says nothing is left out. */
function saidUnder(doc: ArchDocument): Record<ID, string> {
  const said: Record<ID, string> = {}
  for (const id of Object.keys(doc.nodes)) {
    const badge = stationLook(id).badge
    if (badge) said[id] = badge.text
  }
  return said
}

beforeEach(() => {
  useUI.setState({ appMode: 'factory', factoryView: 'build', presenting: false, exporting: false })
  useUI.getState().setLens('setup')
})

describe('the numbers under the shapes of an example in which nothing says how work runs', () => {
  it('are walked over the help desk’s ticket line and a drawing of plain boxes, and not over an example drawn with agents', () => {
    expect(QUIET).toEqual(expect.arrayContaining(['open-factory-ticket-line', 'tiny']))
    expect(SAYS_WORK).toEqual(expect.arrayContaining(['from-production', 'review-by-risk', 'agent-platform-2027']))
  })

  it.each(QUIET)('%s: no shape says a line of numbers', (id) => {
    expect(saidUnder(shown(id))).toEqual({})
  })
})

describe('the numbers under the shapes of an example that says how work runs', () => {
  it.each(SAYS_WORK)('%s: every shape says what the words of its line say, its usual numbers too', (id) => {
    const doc = shown(id)
    const graph = readFactory(doc)
    const words: Record<ID, string> = {}
    for (const shape of Object.keys(doc.nodes)) {
      const station = graph.stations.get(shape)
      const line = station ? setupLine(station, graph) : null
      if (line && line.text !== '') words[shape] = line.text
    }
    expect(saidUnder(doc)).toEqual(words)
  })

  it('"What production sends back", drawn with a coding agent, says the usual numbers under Backlog', () => {
    expect(saidUnder(shown('from-production')).n_backlog).toBe('starts every 10 min')
  })
})
