import { describe, expect, it } from 'vitest'
import { CLASSIC_THEME } from '../../art/registry'
import { createNode, resolveEdgeFlow } from '../../model/defaults'
import { explanationOf } from '../../model/explanation'
import { homeLoopsOf } from '../../model/homeLoop'
import { notMeantToRun } from '../../model/notMeantToRun'
import { phasesOf, thereIn } from '../../model/phases'
import type { ArchDocument, NodeItem } from '../../model/types'
import { themesUnderTest } from '../testThemes'
import { failedRun } from './failedRun'
import { paceColor } from './kit'
import { said } from './testkit'

/** The shapes of the Library: the id of the shape, the Library's shape, the name and where its middle stands (x, z). */
const SHAPES = [
  ['n_push', 'code-push', 'Push', -800, 0],
  ['n_pr', 'pull-request', 'Pull request', -400, 0],
  ['n_ci', 'ci-pipeline', 'CI', 0, 0],
  ['n_reviewer', 'reviewer', 'Reviewer', 400, 0],
  ['n_queue', 'merge-queue', 'Merge queue', 800, 0],
  ['n_author', 'developer', 'Author', 0, 320],
  ['n_runbook', 'skill', 'Runbook', -360, -320],
  ['n_fixer', 'ci-fixer-agent', 'Fixer agent', 0, -320],
  ['n_checker', 'verifier-agent', 'Checker agent', 360, -320],
] as const

/** What comes in with the second phase: three shapes and the connector between two of them. */
const WITH_FIXER = { shapes: ['n_runbook', 'n_fixer', 'n_checker'], connector: 'e_runbook_to_fixer' }

const doc = (theme: string = CLASSIC_THEME): ArchDocument => failedRun(theme)
const texts = (drawing: ArchDocument): NodeItem[] => Object.values(drawing.nodes).filter((node) => node.kind === 'text')
/** The loops that a phase draws: those whose two shapes it shows. */
function loopsIn(drawing: ArchDocument, phase: string): string[] {
  const shown = new Set(thereIn(drawing, phase, null).shapes)
  return homeLoopsOf(drawing).flatMap((loop) => (shown.has(loop.home) && shown.has(loop.end) ? [loop.id] : []))
}

describe('"Who fixes a failed run"', () => {
  it('is one layer, "From push to merge", in two phases, "By hand" and "By an agent", with nine shapes and two lines of text', () => {
    const drawing = doc()
    expect(drawing.name).toBe('Who fixes a failed run')
    expect(drawing.layers.map((layer) => layer.name)).toEqual(['From push to merge'])
    expect(phasesOf(drawing)).toEqual([
      { id: 'p_by_hand', name: 'By hand', about: 'A failed run waits for the author of the change.' },
      { id: 'p_with_fixer', name: 'By an agent', about: 'A fixer agent takes the failed run first, and the author is asked only when the agent is stuck.' },
    ])
    expect(Object.keys(drawing.nodes)).toHaveLength(11)
    expect(texts(drawing).map((node) => [node.label, node.position.x, node.position.z, node.style.fontSize])).toEqual([
      ['A failed run waits hours for the author and minutes for a fixer agent', 0, -460, 36],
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

  it('brings the runbook, the fixer agent, the checker agent and the connector from the runbook in with the second phase, and takes nothing away', () => {
    const drawing = doc()
    const [byHand, withFixer] = phasesOf(drawing).map((phase) => thereIn(drawing, phase.id, null))
    expect(byHand.shapes).toHaveLength(8)
    expect(withFixer.shapes).toEqual(Object.keys(drawing.nodes))
    expect(withFixer.shapes.filter((id) => !byHand.shapes.includes(id))).toEqual(WITH_FIXER.shapes)
    expect(withFixer.connectors.filter((id) => !byHand.connectors.includes(id))).toEqual([WITH_FIXER.connector])
    expect([...byHand.gone, ...withFixer.gone]).toEqual([])
    for (const item of [...Object.values(drawing.nodes), ...Object.values(drawing.edges)]) expect(item.until, item.id).toBeUndefined()
  })

  it('joins the push, the pull request, CI, the reviewer and the merge queue in one row, each to the next by one connector that says both its sides and has no label', () => {
    const row = Object.values(doc().edges).filter((edge) => edge.id !== WITH_FIXER.connector)
    expect(row.map((edge) => [edge.source, edge.target, edge.label])).toEqual([
      [{ nodeId: 'n_push', side: 'e' }, { nodeId: 'n_pr', side: 'w' }, ''],
      [{ nodeId: 'n_pr', side: 'e' }, { nodeId: 'n_ci', side: 'w' }, ''],
      [{ nodeId: 'n_ci', side: 'e' }, { nodeId: 'n_reviewer', side: 'w' }, ''],
      [{ nodeId: 'n_reviewer', side: 'e' }, { nodeId: 'n_queue', side: 'w' }, ''],
    ])
  })

  it('leads from the runbook to the fixer agent by a dotted connector with no label that carries nothing in a run', () => {
    const reads = doc().edges[WITH_FIXER.connector]
    expect([reads.source, reads.target, reads.label, reads.style.dash]).toEqual([{ nodeId: 'n_runbook', side: 'e' }, { nodeId: 'n_fixer', side: 'w' }, '', 'dotted'])
    expect(resolveEdgeFlow(reads).enabled).toBe(false)
  })

  it('has three loops in the order and the colours of their paces: from CI to the author, from CI to the fixer agent, and from the fixer agent to the checker agent', () => {
    expect(homeLoopsOf(doc())).toEqual([
      { id: 'h_ci_to_author', home: 'n_ci', end: 'n_author', color: paceColor('person') },
      { id: 'h_ci_to_fixer', home: 'n_ci', end: 'n_fixer', color: paceColor('ci') },
      { id: 'h_fixer_to_checker', home: 'n_fixer', end: 'n_checker', color: paceColor('review') },
    ])
  })

  it('draws the loop to the author alone in the first phase and all three loops in the second', () => {
    const drawing = doc()
    expect(loopsIn(drawing, 'p_by_hand')).toEqual(['h_ci_to_author'])
    expect(loopsIn(drawing, 'p_with_fixer')).toEqual(['h_ci_to_author', 'h_ci_to_fixer', 'h_fixer_to_checker'])
  })

  it('is the same loops and the same explanations at every load', () => {
    const [one, other] = [doc(), doc()]
    expect(homeLoopsOf(one)).toEqual(homeLoopsOf(other))
    expect(one.explanations).toEqual(other.explanations)
    expect(Object.keys(one.explanations ?? {})).toEqual(['x_ci', 'x_author', 'x_fixer', 'x_checker', 'x_runbook', 'x_reviewer', 'x_credit'])
  })

  it('says at CI that a failed run leaves on a loop and the fix comes back on it, how many loops each phase has, and which colour answers how soon', () => {
    expect(said(doc(), 'n_ci')).toEqual([
      'A failed run goes out from CI on a loop, and the fix comes back to CI on the same loop. The first phase has one loop, out to the author. The second adds two: one out to the fixer agent, and one between the fixer agent and the checker agent. The colour of a loop says who answers.',
      'The loops, fastest first',
      ['Green: a fixer agent, within minutes', 'Violet: a checker agent, within minutes', 'Pink: the author, which can take hours'],
    ])
  })

  it('says at the end of each loop what comes back through it and how soon, at the runbook what the fixer agent reads there, at the reviewer that they wait, and nothing at the push, at the pull request, at the merge queue and at the line over the drawing', () => {
    const drawing = doc()
    expect(said(drawing, 'n_author')).toEqual(['By hand, a failed run waits until the author of the change has time for it. This answer can take hours. With a fixer agent, only a run that the agent could not fix comes to the author.'])
    expect(said(drawing, 'n_fixer')).toEqual(['The fixer agent takes a failed run the moment CI reports it, finds the cause and writes a fix. The fix comes back to CI within minutes. CI runs again, and the change moves on only when that run passes.'])
    expect(said(drawing, 'n_checker')).toEqual(['Another agent reads the fix before it goes back to CI. Its comments come back to the fixer agent within minutes.'])
    expect(said(drawing, 'n_runbook')).toEqual(['The team writes down how it fixed the failures it has seen before. The fixer agent reads this first, so a known failure is fixed the known way.'])
    expect(said(drawing, 'n_reviewer')).toEqual(['A person reviews the change once its run has passed. Until then the change waits, as long as the fix takes.'])
    for (const shape of ['n_push', 'n_pr', 'n_queue', 'n_says']) expect(drawing.nodes[shape].explainedBy, shape).toBeUndefined()
    for (const loop of homeLoopsOf(drawing)) expect(said(drawing, loop.end).length, loop.id).toBeGreaterThan(0)
  })

  it('credits the deck in its last line of text, whose explanation holds the address as a link', () => {
    const runs = explanationOf(doc(), 'x_credit')?.blocks.flatMap((block) => (block.block === 'text' ? block.runs : []))
    expect(runs?.filter((run) => run.link).map((run) => run.link)).toEqual(['https://eng.uber.com/slides/portcon/deck.html'])
  })

  it('is marked as a picture: CI and the merge queue say no way on for a failed run but the loops, so it is no factory to run', () => {
    expect(notMeantToRun(doc())).toBe(true)
  })
})
