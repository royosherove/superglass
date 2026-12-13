import { describe, expect, it } from 'vitest'
import { CLASSIC_THEME } from '../../art/registry'
import { createNode } from '../../model/defaults'
import { explanationOf } from '../../model/explanation'
import { homeLoopsOf } from '../../model/homeLoop'
import { notMeantToRun } from '../../model/notMeantToRun'
import { phasesOf } from '../../model/phases'
import type { ArchDocument, NodeItem } from '../../model/types'
import { flowShape } from '../quality'
import { themesUnderTest } from '../testThemes'
import { fromProduction } from './fromProduction'
import { paceColor } from './kit'
import { said } from './testkit'

/** The steps that build, west to east: the id of the shape, the Library's shape, the name and where its middle stands (x, z). */
const UPPER = [
  ['n_backlog', 'task-board', 'Backlog', -640, -160],
  ['n_spec', 'spec', 'Spec', -320, -160],
  ['n_agent', 'ephemeral-agent', 'Coding agent', 0, -160],
  ['n_ci', 'ci-pipeline', 'CI', 320, -160],
  ['n_deploy', 'cd-pipeline', 'Deploy', 640, -160],
] as const

/** What production shows, each straight south of the step it comes back to. */
const LOWER = [
  ['n_requests', 'customer-need', 'User requests', -640, 160],
  ['n_experiment', 'feature-flag', 'Experiment', -320, 160],
  ['n_alarm', 'alarm', 'Alarm', 0, 160],
  ['n_bug', 'production-issue', 'Bug report', 320, 160],
  ['n_health', 'monitoring', 'Rollout health', 640, 160],
] as const

const SHAPES = [...UPPER, ...LOWER]
/** The shapes that are explained, in the order of their explanations. */
const EXPLAINED = ['n_deploy', 'n_health', 'n_alarm', 'n_bug', 'n_experiment', 'n_requests'] as const
/** The line over the drawing. */
const SAYS = 'Production answers every step, within minutes or after weeks'

const doc = (theme: string = CLASSIC_THEME): ArchDocument => fromProduction(theme)
const ids = (shapes: readonly (NodeItem | readonly [string, ...unknown[]])[]): string[] => shapes.map((shape) => ('id' in shape ? shape.id : shape[0]))
const text = (node: NodeItem): unknown[] => [node.label, node.position.x, node.position.z, node.style.fontSize]

describe('"What production sends back"', () => {
  it('is two layers with no phases: "In production" on the ground with five shapes and the line of credit, and over it "From backlog to deploy" with five shapes and the line over the drawing', () => {
    const drawing = doc()
    expect(drawing.name).toBe('What production sends back')
    expect(drawing.layers.map((layer) => layer.name)).toEqual(['In production', 'From backlog to deploy'])
    expect(drawing.groundLayerId).toBe(drawing.layers[0].id)
    expect(phasesOf(drawing)).toEqual([])
    const [lower, upper] = drawing.layers.map((layer) => Object.values(drawing.nodes).filter((node) => node.layerId === layer.id))
    expect(ids(upper.filter((node) => node.kind !== 'text'))).toEqual(ids(UPPER))
    expect(ids(lower.filter((node) => node.kind !== 'text'))).toEqual(ids(LOWER))
    expect(upper.filter((node) => node.kind === 'text').map(text)).toEqual([[SAYS, 0, -300, 36]])
    expect(lower.filter((node) => node.kind === 'text').map(text)).toEqual([['Inspired by the Uber deck: eng.uber.com/slides/portcon/deck.html', 0, 300, 24]])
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

  it('joins the five steps that build in one row, each to the next by one connector that says both its sides and has no label, and draws no connector in production or between the two layers', () => {
    const drawing = doc()
    expect(Object.values(drawing.edges).map((edge) => [edge.source, edge.target, edge.label])).toEqual([
      [{ nodeId: 'n_backlog', side: 'e' }, { nodeId: 'n_spec', side: 'w' }, ''],
      [{ nodeId: 'n_spec', side: 'e' }, { nodeId: 'n_agent', side: 'w' }, ''],
      [{ nodeId: 'n_agent', side: 'e' }, { nodeId: 'n_ci', side: 'w' }, ''],
      [{ nodeId: 'n_ci', side: 'e' }, { nodeId: 'n_deploy', side: 'w' }, ''],
    ])
    const upper = drawing.layers[1].id
    for (const edge of Object.values(drawing.edges)) expect([drawing.nodes[edge.source.nodeId].layerId, drawing.nodes[edge.target.nodeId].layerId], edge.id).toEqual([upper, upper])
  })

  it('starts a change at the backlog alone and ends it at Deploy alone: what production shows starts nothing and ends nothing', () => {
    const flow = flowShape(doc())
    expect(ids(flow.sources)).toEqual(['n_backlog'])
    expect(ids(flow.sinks)).toEqual(['n_deploy'])
  })

  it('has five loops in the colour of the main line, west to east, each from a step that builds down to what production shows under it', () => {
    const drawing = doc()
    const [lower, upper] = drawing.layers.map((layer) => layer.id)
    expect(homeLoopsOf(drawing)).toEqual([
      { id: 'h_backlog_to_requests', home: 'n_backlog', end: 'n_requests', color: paceColor('main') },
      { id: 'h_spec_to_experiment', home: 'n_spec', end: 'n_experiment', color: paceColor('main') },
      { id: 'h_agent_to_alarm', home: 'n_agent', end: 'n_alarm', color: paceColor('main') },
      { id: 'h_ci_to_bug', home: 'n_ci', end: 'n_bug', color: paceColor('main') },
      { id: 'h_deploy_to_health', home: 'n_deploy', end: 'n_health', color: paceColor('main') },
    ])
    for (const loop of homeLoopsOf(drawing)) expect([drawing.nodes[loop.home].layerId, drawing.nodes[loop.end].layerId], loop.id).toEqual([upper, lower])
  })

  it('keeps one saved view, "Overview"', () => {
    expect(doc().views.map((view) => view.name)).toEqual(['Overview'])
  })

  it('is the same loops and the same explanations at every load', () => {
    const [one, other] = [doc(), doc()]
    expect(homeLoopsOf(one)).toEqual(homeLoopsOf(other))
    expect(one.explanations).toEqual(other.explanations)
    expect(Object.keys(one.explanations ?? {})).toEqual(['x_deploy', 'x_health', 'x_alarm', 'x_bug', 'x_experiment', 'x_requests', 'x_credit'])
  })

  it('says at Deploy that five loops come back up from production, and lists them from the fastest to the slowest', () => {
    expect(said(doc(), 'n_deploy')).toEqual([
      'Deploy puts a change into production, the layer under this one. Five loops come back up from there, one to each shape of this row. The colour of a loop says who answers.',
      'The orange loops, fastest first',
      ['Rollout health, within minutes', 'An alarm, which can take hours', 'A bug report, which can take days', 'An experiment, which can take weeks', 'User requests, which can take weeks'],
    ])
  })

  it('says at the end of each loop what comes back through it, to which step and how soon, and nothing at the backlog, the spec, the coding agent, CI and the line over the drawing', () => {
    const drawing = doc()
    expect(said(drawing, 'n_health')).toEqual(['This shows how production runs with the new change. A bad sign comes back to Deploy within minutes, and Deploy takes the change out again.'])
    expect(said(drawing, 'n_alarm')).toEqual(['An alarm goes off when something breaks in production. It comes back to the coding agent, which finds the cause and writes a fix. This answer can take hours.'])
    expect(said(drawing, 'n_bug')).toEqual(['The people who use the product find a bug that CI let through. It comes back to CI as a new test, so the same bug fails the next run. This answer can take days.'])
    expect(said(drawing, 'n_experiment')).toEqual(['A change goes to some of the users first, as an experiment. What they did with it comes back to the spec, which keeps what worked. This answer can take weeks.'])
    expect(said(drawing, 'n_requests')).toEqual(['The people who use the product say what they miss. Their requests come back to the backlog and become the next work, the slowest answer of the five.'])
    for (const shape of ['n_backlog', 'n_spec', 'n_agent', 'n_ci', 'n_says']) expect(drawing.nodes[shape].explainedBy, shape).toBeUndefined()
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

  it('is marked as a picture: nothing hands work to the backlog, and CI says no way on for a failed change, so it is no factory to run', () => {
    expect(notMeantToRun(doc())).toBe(true)
  })
})
