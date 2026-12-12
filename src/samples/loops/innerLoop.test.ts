import { describe, expect, it } from 'vitest'
import { CLASSIC_THEME } from '../../art/registry'
import { createNode } from '../../model/defaults'
import { explanationOf } from '../../model/explanation'
import { homeLoopsOf } from '../../model/homeLoop'
import { notMeantToRun } from '../../model/notMeantToRun'
import type { ArchDocument, NodeItem } from '../../model/types'
import { themesUnderTest } from '../testThemes'
import { innerLoop } from './innerLoop'
import { paceColor } from './kit'
import { said } from './testkit'

/** The shapes of the Library: the id of the shape, the Library's shape, the name and where its middle stands (x, z). */
const SHAPES = [
  ['n_ticket', 'new-ticket', 'Ticket', -480, 0],
  ['n_agent', 'ephemeral-agent', 'Coding agent', 0, 0],
  ['n_pr', 'pull-request', 'Pull request', 480, 0],
  ['n_ci', 'ci-pipeline', 'CI', 960, 0],
  ['n_lint', 'lint', 'Lint', -160, -340],
  ['n_tests', 'unit-tests', 'Unit tests', 160, -340],
  ['n_build', 'build', 'Build', -160, 340],
  ['n_scan', 'security-scan', 'Secret scan', 160, 340],
  ['n_person', 'human-in-the-loop', 'Person', -960, 0],
] as const

/** What stands in the box: the agent and the four checks it runs itself. */
const IN_THE_BOX = ['n_agent', 'n_lint', 'n_tests', 'n_build', 'n_scan']

const doc = (theme: string = CLASSIC_THEME): ArchDocument => innerLoop(theme)
const texts = (drawing: ArchDocument): NodeItem[] => Object.values(drawing.nodes).filter((node) => node.kind === 'text')
/** Whether the footprint of a shape lies whole inside that of the box. */
const holds = (box: NodeItem, shape: NodeItem): boolean =>
  Math.abs(shape.position.x - box.position.x) + shape.size.width / 2 < box.size.width / 2 && Math.abs(shape.position.z - box.position.z) + shape.size.depth / 2 < box.size.depth / 2

describe('"The inner loop"', () => {
  it('is one layer, "Before and after the push", with nine shapes, one box and two lines of text', () => {
    const drawing = doc()
    expect(drawing.name).toBe('The inner loop')
    expect(drawing.layers.map((layer) => layer.name)).toEqual(['Before and after the push'])
    expect(Object.keys(drawing.nodes)).toHaveLength(12)
    expect(texts(drawing).map((node) => [node.label, node.position.x, node.position.z, node.style.fontSize])).toEqual([
      ['A check in the session answers within seconds', 0, -540, 36],
      ['Inspired by the Uber deck: eng.uber.com/slides/portcon/deck.html', 0, 540, 24],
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

  it.each(themesUnderTest())('draws the session of the agent as a box round the agent and its four checks and round nothing else, in the %s theme', (theme) => {
    const drawing = doc(theme)
    const box = drawing.nodes.n_session
    expect(box).toMatchObject({ concept: 'sandbox', kind: 'zone', label: "The agent's session", position: { x: 0, z: 0 }, size: { width: 560, depth: 920 } })
    const inside = Object.values(drawing.nodes).filter((node) => node !== box && holds(box, node))
    expect(inside.map((node) => node.id).toSorted()).toEqual(IN_THE_BOX.toSorted())
  })

  it('joins the ticket, the coding agent, the pull request and CI in one row, each to the next by one connector that says both its sides and has no label', () => {
    expect(Object.values(doc().edges).map((edge) => [edge.source, edge.target, edge.label])).toEqual([
      [{ nodeId: 'n_ticket', side: 'e' }, { nodeId: 'n_agent', side: 'w' }, ''],
      [{ nodeId: 'n_agent', side: 'e' }, { nodeId: 'n_pr', side: 'w' }, ''],
      [{ nodeId: 'n_pr', side: 'e' }, { nodeId: 'n_ci', side: 'w' }, ''],
    ])
  })

  it('has six loops, all from the coding agent, in the order and the colours of their paces: to lint, the unit tests, the build and the secret scan, then to CI, then to a person', () => {
    expect(homeLoopsOf(doc())).toEqual([
      { id: 'h_agent_to_lint', home: 'n_agent', end: 'n_lint', color: paceColor('session') },
      { id: 'h_agent_to_tests', home: 'n_agent', end: 'n_tests', color: paceColor('session') },
      { id: 'h_agent_to_build', home: 'n_agent', end: 'n_build', color: paceColor('session') },
      { id: 'h_agent_to_scan', home: 'n_agent', end: 'n_scan', color: paceColor('session') },
      { id: 'h_agent_to_ci', home: 'n_agent', end: 'n_ci', color: paceColor('ci') },
      { id: 'h_agent_to_person', home: 'n_agent', end: 'n_person', color: paceColor('person') },
    ])
  })

  it('is the same loops and the same explanations at every load', () => {
    const [one, other] = [doc(), doc()]
    expect(homeLoopsOf(one)).toEqual(homeLoopsOf(other))
    expect(one.explanations).toEqual(other.explanations)
    expect(Object.keys(one.explanations ?? {})).toEqual(['x_agent', 'x_lint', 'x_tests', 'x_build', 'x_scan', 'x_ci', 'x_person', 'x_session', 'x_credit'])
  })

  it('says at the coding agent that six loops start there, which stay in the session, and which colour answers how soon', () => {
    expect(said(doc(), 'n_agent')).toEqual([
      "Six loops start here and come back here. The four small ones are the inner loop: quick checks that stay inside the agent's session. The two wide ones leave it.",
      'The loops, fastest first',
      ['Light blue: a check the agent runs itself, within seconds', 'Green: CI, within minutes', 'Pink: a person, which can take hours'],
    ])
  })

  it('says at the end of each loop what comes back through it and how soon, at the box that all of it happens before the push, and nothing at the ticket, at the pull request and at the line over the box', () => {
    const drawing = doc()
    expect(said(drawing, 'n_lint')).toEqual(['The agent runs the linter on the files it changed. What the linter flags comes back within seconds, and the agent fixes it on the spot.'])
    expect(said(drawing, 'n_tests')).toEqual(['The agent runs the tests of the code it changed. A failed test comes back within seconds, and the agent fixes the code and runs the tests again.'])
    expect(said(drawing, 'n_build')).toEqual(['The agent builds the change before it pushes. A failed build comes back within seconds, with the line that broke it.'])
    expect(said(drawing, 'n_scan')).toEqual(['The agent scans its change for passwords and keys. A finding comes back within seconds, so no secret leaves the session.'])
    expect(said(drawing, 'n_ci')).toEqual(['After the push, CI builds the change and runs every test. A failed run comes back to the agent within minutes. The more the session catches, the less often that happens.'])
    expect(said(drawing, 'n_person')).toEqual(['When the agent cannot get its checks to pass, it stops and asks a person, and says what it tried. This answer can take hours.'])
    expect(said(drawing, 'n_session')).toEqual(['The session is where the agent works on the change. The session is where the agent works on the change. Everything in this box happens before the push. Nobody else has seen the change yet.'])
    for (const shape of ['n_ticket', 'n_pr', 'n_says']) expect(drawing.nodes[shape].explainedBy, shape).toBeUndefined()
    for (const loop of homeLoopsOf(drawing)) expect(said(drawing, loop.end).length, loop.id).toBeGreaterThan(0)
  })

  it('credits the deck in its last line of text, whose explanation holds the address as a link', () => {
    const runs = explanationOf(doc(), 'x_credit')?.blocks.flatMap((block) => (block.block === 'text' ? block.runs : []))
    expect(runs?.filter((run) => run.link).map((run) => run.link)).toEqual(['https://eng.uber.com/slides/portcon/deck.html'])
  })

  it('is marked as a picture: CI says no way back for a failed run but the loop, so it is no factory to run', () => {
    expect(notMeantToRun(doc())).toBe(true)
  })
})
