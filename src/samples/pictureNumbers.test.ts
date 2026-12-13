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
 * their numbers. An example marked as not meant to run as a factory says a line only under a shape that stores
 * a number of it; every other example says under each shape what the words of a line say of it.
 */

const example = (id: string) => loadSample(id) as ArchDocument
const MARKED = SAMPLES.map((sample) => sample.id).filter((id) => notMeantToRun(example(id)))
const NOT_MARKED = SAMPLES.map((sample) => sample.id).filter((id) => !MARKED.includes(id))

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

describe('the numbers under the shapes of an example marked as not meant to run as a factory', () => {
  it('are walked over more than no example, and over more than none that is not marked', () => {
    expect(MARKED.length).toBeGreaterThan(0)
    expect(NOT_MARKED.length).toBeGreaterThan(0)
  })

  it.each(MARKED)('%s: a shape says a line only where it stores a number of that line', (id) => {
    const doc = shown(id)
    for (const shape of Object.keys(doc.nodes)) {
      const badge = stationLook(shape).badge
      if (badge) expect(badge.set, `${shape} says "${badge.text}"`).toBe(true)
    }
  })

  it('"What production sends back" says nothing under Backlog, Coding agent, CI and Deploy', () => {
    const said = saidUnder(shown('from-production'))
    for (const shape of ['n_backlog', 'n_agent', 'n_ci', 'n_deploy']) expect(said[shape], shape).toBeUndefined()
  })

  it('"Which changes wait for a person" says nothing under the question of risk, and the help desk’s ticket line nothing under any shape', () => {
    expect(saidUnder(shown('review-by-risk')).n_risk).toBeUndefined()
    expect(saidUnder(shown('open-factory-ticket-line'))).toEqual({})
  })
})

describe('the numbers under the shapes of an example that is not marked', () => {
  it.each(NOT_MARKED)('%s: every shape says what the words of its line say, its usual numbers too', (id) => {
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
})
