import { describe, expect, it } from 'vitest'
import { CLASSIC_THEME } from '../../art/registry'
import { readFactory } from '../../factory/engine'
import { setupLine } from '../../factory/words/setup'
import { createNode, resolveEdgeFlow } from '../../model/defaults'
import { explanationOf } from '../../model/explanation'
import { homeLoopsOf } from '../../model/homeLoop'
import { notMeantToRun } from '../../model/notMeantToRun'
import { phasesOf } from '../../model/phases'
import type { ArchDocument, NodeItem } from '../../model/types'
import { flowShape } from '../quality'
import { themesUnderTest } from '../testThemes'
import { paceColor } from './kit'
import { reviewByRisk } from './reviewByRisk'
import { said } from './testkit'

/** The shapes of the Library: the id of the shape, the Library's shape, the name and where its middle stands (x, z). */
const SHAPES = [
  ['n_agent', 'ephemeral-agent', 'Coding agent', -600, 0],
  ['n_pr', 'pull-request', 'Pull request', -200, 0],
  ['n_risk', 'risk-router', 'Low risk?', 200, 0],
  ['n_queue', 'merge-queue', 'Merge queue', 600, 0],
  ['n_rules', 'skill', 'Review rules', -560, -320],
  ['n_reviewer', 'reviewer-agent', 'Reviewer agent', -200, -320],
  ['n_person', 'reviewer', 'Person', 200, 320],
] as const

/** The connector from the review rules to the reviewer agent. */
const READS = 'e_rules_to_reviewer'
/** The shapes that are explained, in the order of their explanations. */
const EXPLAINED = ['n_pr', 'n_reviewer', 'n_rules', 'n_risk', 'n_person'] as const
/** The line over the drawing. */
const SAYS = 'Only a change that is not low in risk waits hours for a person'

const doc = (theme: string = CLASSIC_THEME): ArchDocument => reviewByRisk(theme)
const texts = (drawing: ArchDocument): NodeItem[] => Object.values(drawing.nodes).filter((node) => node.kind === 'text')
const ids = (shapes: readonly NodeItem[]): string[] => shapes.map((shape) => shape.id)

describe('"Which changes wait for a person"', () => {
  it('is one layer, "From pull request to merge", with no phases, seven shapes and two lines of text', () => {
    const drawing = doc()
    expect(drawing.name).toBe('Which changes wait for a person')
    expect(drawing.layers.map((layer) => layer.name)).toEqual(['From pull request to merge'])
    expect(phasesOf(drawing)).toEqual([])
    expect(Object.keys(drawing.nodes)).toHaveLength(9)
    expect(texts(drawing).map((node) => [node.label, node.position.x, node.position.z, node.style.fontSize])).toEqual([
      [SAYS, 0, -460, 36],
      ['Inspired by the Uber deck: eng.uber.com/slides/portcon/deck.html', 0, 460, 24],
    ])
  })

  it.each(themesUnderTest())('puts each shape at its place, as the Library makes it, in the %s theme', (theme) => {
    const drawing = doc(theme)
    const shapes = SHAPES.map(([id]) => drawing.nodes[id])
    expect(shapes.map((node) => [node.id, node.concept, node.label, node.position.x, node.position.z])).toEqual(SHAPES.map((shape) => [...shape]))
    for (const node of shapes) {
      const own = createNode({ concept: node.concept, theme, layerId: node.layerId })
      expect({ kind: node.kind, art: node.art, size: node.size, style: node.style }, node.label).toEqual({ kind: own.kind, art: own.art, size: own.size, style: own.style })
    }
  })

  it('joins the coding agent, the pull request, the question of risk and the merge queue in one row, each to the next by one connector that says both its sides and has no label', () => {
    const row = Object.values(doc().edges).filter((edge) => edge.id !== READS)
    expect(row.map((edge) => [edge.source, edge.target, edge.label])).toEqual([
      [{ nodeId: 'n_agent', side: 'e' }, { nodeId: 'n_pr', side: 'w' }, ''],
      [{ nodeId: 'n_pr', side: 'e' }, { nodeId: 'n_risk', side: 'w' }, ''],
      [{ nodeId: 'n_risk', side: 'e' }, { nodeId: 'n_queue', side: 'w' }, ''],
    ])
  })

  it('leads from the review rules to the reviewer agent by a dotted connector with no label that carries nothing in a run', () => {
    const reads = doc().edges[READS]
    expect([reads.source, reads.target, reads.label, reads.style.dash]).toEqual([{ nodeId: 'n_rules', side: 'e' }, { nodeId: 'n_reviewer', side: 'w' }, '', 'dotted'])
    expect(resolveEdgeFlow(reads).enabled).toBe(false)
  })

  it('starts a change at the coding agent and ends it at the merge queue: the reviewer agent, the review rules and the person start nothing and end nothing', () => {
    const flow = flowShape(doc())
    expect(ids(flow.sources)).toEqual(['n_agent'])
    expect(ids(flow.sinks)).toEqual(['n_queue'])
  })

  it('has two loops in the order and the colours of their paces: from the pull request to the reviewer agent, and from the question of risk to the person', () => {
    expect(homeLoopsOf(doc())).toEqual([
      { id: 'h_pr_to_reviewer', home: 'n_pr', end: 'n_reviewer', color: paceColor('review') },
      { id: 'h_risk_to_person', home: 'n_risk', end: 'n_person', color: paceColor('person') },
    ])
  })

  it('is the same loops and the same explanations at every load', () => {
    const [one, other] = [doc(), doc()]
    expect(homeLoopsOf(one)).toEqual(homeLoopsOf(other))
    expect(one.explanations).toEqual(other.explanations)
    expect(Object.keys(one.explanations ?? {})).toEqual(['x_pr', 'x_reviewer', 'x_rules', 'x_risk', 'x_person', 'x_credit'])
  })

  it('says at the pull request that every pull request goes out on a loop and the comments come back on it, and which colour answers how soon', () => {
    expect(said(doc(), 'n_pr')).toEqual([
      'Every pull request goes out to the reviewer agent on a loop, and the comments come back on the same loop. The coding agent answers them here. The colour of a loop says who answers.',
      'The loops, fastest first',
      ['Violet: a reviewer agent, within minutes', 'Pink: a person, which can take hours'],
    ])
  })

  it('says at the end of each loop what comes back through it and how soon, at the review rules what the reviewer agent reads there, at the question of risk which changes go straight on, and nothing at the coding agent, at the merge queue and at the line over the drawing', () => {
    const drawing = doc()
    expect(said(drawing, 'n_reviewer')).toEqual(['Another agent reads every change. Its comments come back to the pull request within minutes.'])
    expect(said(drawing, 'n_rules')).toEqual(['The team writes down what a review must look for. The reviewer agent reads this before it reads a pull request.'])
    expect(said(drawing, 'n_risk')).toEqual(['Once the reviewer agent has no comment left, this step sorts the change by its risk. A low-risk change goes straight on to the merge queue. Any other change goes out to a person on a loop.'])
    expect(said(drawing, 'n_person')).toEqual(['A person reads only the changes that are not low in risk. Once they approve a change, it goes on to the merge queue. This answer can take hours.'])
    for (const shape of ['n_agent', 'n_queue', 'n_says']) expect(drawing.nodes[shape].explainedBy, shape).toBeUndefined()
    for (const loop of homeLoopsOf(drawing)) expect(said(drawing, loop.end).length, loop.id).toBeGreaterThan(0)
  })

  it('says no sentence twice: not in two explanations, and not in an explanation and the line over the drawing', () => {
    const drawing = doc()
    const sentences = [SAYS, ...EXPLAINED.flatMap((shape) => said(drawing, shape).flat())].flatMap((words) => words.split(/(?<=[.?!]) /))
    expect(sentences.length).toBeGreaterThan(EXPLAINED.length)
    expect(sentences.filter((sentence, at) => sentences.indexOf(sentence) !== at)).toEqual([])
  })

  it('credits the deck in its last line of text, whose explanation holds the address as a link', () => {
    const runs = explanationOf(doc(), 'x_credit')?.blocks.flatMap((block) => (block.block === 'text' ? block.runs : []))
    expect(runs?.filter((run) => run.link).map((run) => run.link)).toEqual(['https://eng.uber.com/slides/portcon/deck.html'])
  })

  it('shows no share under the question of risk: the example says no number of its own', () => {
    const graph = readFactory(doc())
    expect(setupLine(graph.stations.get('n_risk')!, graph)).toBeNull()
  })

  it('is marked as a picture: nothing hands work to the coding agent, and the merge queue says no way on for a failed change, so it is no factory to run', () => {
    expect(notMeantToRun(doc())).toBe(true)
  })
})
