import { describe, expect, it } from 'vitest'
import { CLASSIC_THEME } from '../../art/registry'
import { createNode } from '../../model/defaults'
import { explanationOf } from '../../model/explanation'
import { homeLoopsOf } from '../../model/homeLoop'
import { notMeantToRun } from '../../model/notMeantToRun'
import type { ArchDocument, ExplanationBlock, NodeItem } from '../../model/types'
import { themesUnderTest } from '../testThemes'
import { fiveLoops } from './fiveLoops'
import { paceColor } from './kit'

/** The steps of the change, west to east: the id of the shape, the Library's shape and the name. */
const ROW = [
  ['n_ticket', 'new-ticket', 'Ticket'],
  ['n_agent', 'ephemeral-agent', 'Coding agent'],
  ['n_checks', 'unit-tests', 'Quick checks'],
  ['n_ci', 'ci-pipeline', 'CI'],
  ['n_review', 'reviewer-agent', 'Reviewer agent'],
  ['n_approval', 'approval-gate', 'Approval'],
  ['n_merge', 'merge-queue', 'Merge queue'],
  ['n_production', 'production', 'Production'],
] as const

const doc = (theme: string = CLASSIC_THEME): ArchDocument => fiveLoops(theme)
const texts = (drawing: ArchDocument): NodeItem[] => Object.values(drawing.nodes).filter((node) => node.kind === 'text')

/** What a shape's explanation says: a paragraph or a heading as its words, a list as its points. */
function said(drawing: ArchDocument, shape: string): Array<string | string[]> {
  const words = (block: ExplanationBlock): string | string[] =>
    block.block === 'list' ? block.items.map((item) => item.map((run) => run.text).join('')) : block.block === 'picture' ? '' : block.runs.map((run) => run.text).join('')
  return (explanationOf(drawing, drawing.nodes[shape].explainedBy)?.blocks ?? []).map(words)
}

describe('"One change, five loops"', () => {
  it('is one layer, "One change", with eight shapes and two lines of text', () => {
    const drawing = doc()
    expect(drawing.name).toBe('One change, five loops')
    expect(drawing.layers.map((layer) => layer.name)).toEqual(['One change'])
    expect(Object.keys(drawing.nodes)).toHaveLength(10)
    expect(texts(drawing).map((node) => node.label)).toEqual(['The smaller the loop, the sooner the answer', 'Inspired by the Uber deck: eng.uber.com/slides/portcon/deck.html'])
  })

  it.each(themesUnderTest())('stands on one row from the ticket in the west to production in the east, each step as the Library makes its shape, in the %s theme', (theme) => {
    const drawing = doc(theme)
    const row = ROW.map(([id]) => drawing.nodes[id])
    expect(row.map((node) => [node.id, node.concept, node.label])).toEqual(ROW.map((step) => [...step]))
    expect(new Set(row.map((node) => node.position.z))).toEqual(new Set([0]))
    expect(row.map((node) => node.position.x)).toEqual(row.map((node) => node.position.x).toSorted((a, b) => a - b))
    for (const node of row) {
      const own = createNode({ concept: node.concept, theme, layerId: node.layerId })
      expect({ kind: node.kind, art: node.art, size: node.size, style: node.style }, node.label).toEqual({ kind: own.kind, art: own.art, size: own.size, style: own.style })
    }
  })

  it('joins each step to the next by one connector that says both its sides and has no label', () => {
    const edges = Object.values(doc().edges)
    expect(edges.map((edge) => [edge.source, edge.target, edge.label])).toEqual(
      ROW.slice(1).map(([id], before) => [{ nodeId: ROW[before][0], side: 'e' }, { nodeId: id, side: 'w' }, '']),
    )
  })

  it('has five loops, all from the coding agent, in the order and the colours of their paces: to the quick checks, CI, the reviewer agent, the approval and the merge queue', () => {
    expect(homeLoopsOf(doc())).toEqual([
      { id: 'h_agent_to_checks', home: 'n_agent', end: 'n_checks', color: paceColor('session') },
      { id: 'h_agent_to_ci', home: 'n_agent', end: 'n_ci', color: paceColor('ci') },
      { id: 'h_agent_to_review', home: 'n_agent', end: 'n_review', color: paceColor('review') },
      { id: 'h_agent_to_approval', home: 'n_agent', end: 'n_approval', color: paceColor('person') },
      { id: 'h_agent_to_merge', home: 'n_agent', end: 'n_merge', color: paceColor('main') },
    ])
  })

  it('is the same loops and the same explanations at every load', () => {
    const [one, other] = [doc(), doc()]
    expect(homeLoopsOf(one)).toEqual(homeLoopsOf(other))
    expect(one.explanations).toEqual(other.explanations)
    expect(Object.keys(one.explanations ?? {})).toEqual(['x_agent', 'x_checks', 'x_ci', 'x_review', 'x_approval', 'x_merge', 'x_credit'])
  })

  it('says at the coding agent that all five loops start there, and which colour is whose', () => {
    expect(said(doc(), 'n_agent')).toEqual([
      'All five loops start here and come back here. The colour of a loop says who answers.',
      'The loops, fastest first',
      ['Light blue: the quick checks of the agent itself', 'Green: CI', 'Violet: a reviewer agent', 'Pink: a person', 'Orange: the merge queue'],
    ])
  })

  it('says at the end of each loop what comes back through it, and nothing at the ticket, at production and at the line over the row', () => {
    const drawing = doc()
    expect(said(drawing, 'n_checks')).toEqual(['The coding agent runs these itself while it works. A failed check comes back within seconds, and the agent fixes it before anyone else sees the change.'])
    expect(said(drawing, 'n_ci')).toEqual(['Once the change is pushed, CI builds it and runs every test. A failed run comes back to the agent within minutes.'])
    expect(said(drawing, 'n_review')).toEqual(['Another agent reads the change. Its comments come back to the coding agent, which answers them and asks for another review.'])
    expect(said(drawing, 'n_approval')).toEqual(['A person approves the change, or sends it back with comments. This answer can take hours.'])
    expect(said(drawing, 'n_merge')).toEqual(['The queue tests the change together with everything merged since it was written. If that fails, the change comes back to the agent.'])
    for (const shape of ['n_ticket', 'n_production', 'n_says']) expect(drawing.nodes[shape].explainedBy, shape).toBeUndefined()
    for (const loop of homeLoopsOf(drawing)) expect(said(drawing, loop.end).length, loop.id).toBeGreaterThan(0)
  })

  it('credits the deck in its last line of text, whose explanation holds the address as a link', () => {
    const runs = explanationOf(doc(), 'x_credit')?.blocks.flatMap((block) => (block.block === 'text' ? block.runs : []))
    expect(runs?.filter((run) => run.link).map((run) => run.link)).toEqual(['https://eng.uber.com/slides/portcon/deck.html'])
  })

  it('is marked as a picture: its steps say no way back for what fails, so it is no factory to run', () => {
    expect(notMeantToRun(doc())).toBe(true)
  })
})
