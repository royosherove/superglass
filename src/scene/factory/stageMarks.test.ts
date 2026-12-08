// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { factoryGraph, useRun } from '../../factory'
import { readRun, simulate } from '../../factory/engine'
import type { RunReader } from '../../factory/engine'
import { scenariosOf } from '../../model/factory'
import type { ArchDocument, Color, ID } from '../../model/types'
import { loadSample } from '../../samples'
import { useDoc } from '../../store/docStore'
import { carriedMarks } from '../../workMark/carried'
import { plateMarks, stageMarkOf, stageMarks } from './stageMarks'

vi.mock('../../workMark/carried', async (original) => {
  const actual = await original<typeof import('../../workMark/carried')>()
  return { ...actual, carriedMarks: vi.fn(actual.carriedMarks) }
})

/**
 * The marks of the run on the stage, on "Review becomes the bottleneck": its lead is one piece of work that
 * leaves New ticket, is worked on by Coding agents and then, in ONE instant, hops to Pull request (which takes
 * no time) and on to CI.
 */

const ORANGE = '#e69f00'
const BLUE = '#0072b2'
/** How many times the marks carried were worked out from a record. */
const readings = () => vi.mocked(carriedMarks).mock.calls.length

let docBefore: ArchDocument

/** The example with these shapes marked, as an edit leaves a document: another object, the shapes it changed too. */
function marked(marks: Record<ID, Color>, from: ArchDocument = loadSample('review-bottleneck')!): ArchDocument {
  const nodes = { ...from.nodes }
  for (const [id, color] of Object.entries(marks)) nodes[id] = { ...nodes[id], mark: { color } }
  return { ...from, nodes }
}

/** Puts the document on the stage with the run of its lead, and returns the reader of that run. */
function onStage(doc: ArchDocument): RunReader {
  useDoc.setState({ doc })
  const graph = factoryGraph()
  const run = simulate(graph, scenariosOf(doc)[0], { part: 'lead' })
  useRun.setState({ run, status: 'ready' })
  return readRun(run, graph)
}

/** Every piece in the pictures of every step of the story, half way and at its end: where it is drawn, and in which mark's colour. */
function stepped(reader: RunReader): string[] {
  const markOf = stageMarkOf()
  return reader.beats().flatMap((beat) =>
    [0.5, 1].flatMap((progress) => {
      const frame = reader.frameAt({ at: 'beat', beat, progress }, { scope: '' })
      const says = (piece: (typeof frame.moving)[number] | (typeof frame.resting)[number]) => markOf?.(piece, frame.time)?.color ?? 'its kind'
      return [...frame.moving.map((piece) => `on ${piece.edgeId}: ${says(piece)}`), ...frame.resting.map((piece) => `at ${piece.nodeId}: ${says(piece)}`)]
    }),
  )
}

beforeEach(() => {
  docBefore = useDoc.getState().doc
  vi.mocked(carriedMarks).mockClear()
})

afterEach(() => {
  useDoc.setState({ doc: docBefore })
  useRun.setState({ run: null, status: 'none' })
})

describe('the marks of the run on the stage', () => {
  it('reads nothing of the record where no shape is marked, and nothing where no run is on the stage', () => {
    onStage(marked({}))
    expect(stageMarkOf()).toBeNull()
    expect(stageMarks()).toEqual([])
    expect(plateMarks()).toEqual([])
    useRun.setState({ run: null, status: 'none' })
    useDoc.setState({ doc: marked({ n_pull_request: ORANGE }) })
    expect(stageMarkOf()).toBeNull()
    expect(stageMarks()).toEqual([])
    expect(readings()).toBe(0)
  })

  it('draws a piece of a stepped story in its kind’s colour all the way into a marked shape that takes no time, and in the mark’s once it has left', () => {
    const seen = stepped(onStage(marked({ n_pull_request: ORANGE })))
    expect(seen.slice(0, 6)).toEqual([
      'on e_new_ticket_to_agents: its kind',
      'at n_agents: its kind',
      'on e_agents_to_pull_request: its kind',
      'at n_pull_request: its kind',
      `on e_pull_request_to_ci: ${ORANGE}`,
      `at n_ci: ${ORANGE}`,
    ])
    expect(new Set(seen.slice(4).map((line) => line.split(': ')[1]))).toEqual(new Set([ORANGE]))
  })

  it('past a second marked shape keeps the first one’s colour, in every picture of every step to the end', () => {
    const seen = stepped(onStage(marked({ n_new_ticket: BLUE, n_pull_request: ORANGE })))
    expect(seen.slice(0, 5)).toEqual([
      `on e_new_ticket_to_agents: ${BLUE}`,
      `at n_agents: ${BLUE}`,
      `on e_agents_to_pull_request: ${BLUE}`,
      `at n_pull_request: ${BLUE}`,
      `on e_pull_request_to_ci: ${BLUE}`,
    ])
    expect(new Set(seen.map((line) => line.split(': ')[1]))).toEqual(new Set([BLUE]))
  })

  it('by the clock draws it where every hop of the moment has brought it: in the mark of a shape it left in that instant', () => {
    const reader = onStage(marked({ n_pull_request: ORANGE }))
    const markOf = stageMarkOf()!
    const instant = reader.frameAt({ at: 'time', time: 3000, glide: 0 }, { scope: '' })
    expect(instant.resting.map((piece) => `at ${piece.nodeId}: ${markOf(piece, instant.time)?.color}`)).toEqual([`at n_ci: ${ORANGE}`])
    const before = reader.frameAt({ at: 'time', time: 1500, glide: 0 }, { scope: '' })
    expect(before.resting.map((piece) => `at ${piece.nodeId}: ${markOf(piece, before.time)?.color}`)).toEqual(['at n_agents: undefined'])
  })

  it('hands the stage the whole mark: its glyph and its form go with its colour, to the tile, the legend and the plate', () => {
    const doc = marked({ n_new_ticket: BLUE })
    const reader = onStage({ ...doc, nodes: { ...doc.nodes, n_new_ticket: { ...doc.nodes.n_new_ticket, mark: { color: BLUE, glyph: 'rocket', form: 'diamond' } } } })
    const later = reader.frameAt({ at: 'time', time: 1500, glide: 0 }, { scope: '' })
    expect(later.resting.map((piece) => stageMarkOf()!(piece, later.time))).toEqual([{ color: BLUE, glyph: 'rocket', form: 'diamond' }])
    expect(stageMarks()).toEqual([{ id: 'n_new_ticket', name: 'New ticket', color: BLUE, glyph: 'rocket', form: 'diamond' }])
    expect(plateMarks()).toEqual([{ name: 'from New ticket', color: BLUE, glyph: 'rocket', form: 'diamond' }])
  })

  it('lists the marks that work wears, each with its shape’s name, and no marked shape that marked work only passed; the plate says "from" and the name beside a plain dot', () => {
    onStage(marked({ n_pull_request: ORANGE, n_new_ticket: BLUE, n_main: '#009e73' }))
    expect(stageMarks()).toEqual([{ id: 'n_new_ticket', name: 'New ticket', color: BLUE }])
    expect(plateMarks()).toEqual([{ name: 'from New ticket', color: BLUE, glyph: 'run:dot' }])
    // With the shape where the work starts unmarked, the work takes the mark of the first marked shape it leaves.
    onStage(marked({ n_pull_request: ORANGE, n_main: '#009e73' }))
    expect(plateMarks()).toEqual([{ name: 'from Pull request', color: ORANGE, glyph: 'run:dot' }])
  })

  it('keeps the marks carried when a colour changes, and reads them anew for another marked shape and for another record', () => {
    const doc = marked({ n_pull_request: ORANGE })
    onStage(doc)
    stageMarks()
    stageMarkOf()
    expect(readings()).toBe(1)

    const recoloured = marked({ n_pull_request: BLUE }, doc)
    useDoc.setState({ doc: recoloured })
    expect(stageMarks()).toEqual([{ id: 'n_pull_request', name: 'Pull request', color: BLUE }])
    expect(readings()).toBe(1)

    useDoc.setState({ doc: marked({ n_new_ticket: ORANGE }, recoloured) })
    expect(stageMarks().map((mark) => mark.id)).toEqual(['n_new_ticket'])
    expect(readings()).toBe(2)

    useRun.setState({ run: simulate(factoryGraph(), scenariosOf(doc)[0], { part: 'lead' }) })
    expect(stageMarks().map((mark) => mark.id)).toEqual(['n_new_ticket'])
    expect(readings()).toBe(3)
  })
})
