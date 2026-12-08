import { describe, expect, it } from 'vitest'
import { CLASSIC_THEME } from '../../art/registry'
import { BUILT_IN_SCENARIOS } from '../../model/factory'
import type { ArchDocument } from '../../model/types'
import { parseDocument, serializeDocument } from '../../model/validate'
import { loadSample } from '../../samples/index'
import { readFactory, simulate } from '../engine'
import { adviseFactory, countFindings, fixesFor } from './advice'
import { drawingLines } from './read'
import { RULES } from './rules'
import { lineToFinishDoc } from './testkit'
import type { Finding } from './types'

/**
 * "A line to finish" gives exactly what docs/design/ai-factory-spec.md says of it (7.4, H; 8.2; checks 7, 24
 * and 29 of section 16): three rows in the order of 8.2 with H's sentences and first fixes; after the first
 * fix a fourth, first in the list; the first fix of the first row, again and again, empties the list with
 * nothing new under "Will not run"; and the lead then ends as done at Production.
 *
 * On the document of the test kit, and on the example as it ships.
 */

const LOOP = 'Work can go round Coding agent, Pull request, CI pipeline and Reviewer for ever.'
const FAILED = 'CI pipeline can end as failed, and failed work has no way on: it would end there, failed.'
const NO_WAY_IN = 'No work can get to Staging and Production.'
const GAVE_UP = 'Coding agent can give up, and what it gave up on has no way on.'

function advise(doc: ArchDocument): Finding[] {
  return adviseFactory(doc, readFactory(doc))
}

/** Applies a fix as the store does: to a copy, which becomes the document. */
function applyFirst(doc: ArchDocument, finding: Finding): { doc: ArchDocument; changed: { nodes: string[]; edges: string[] } } {
  const draft = structuredClone(doc)
  const changed = finding.fixes[0].apply(draft)
  return { doc: draft, changed }
}

function sampleDoc(): ArchDocument {
  const doc = loadSample('line-to-finish', CLASSIC_THEME)
  if (!doc) throw new Error('The example "line-to-finish" did not load')
  return doc
}

const DOCS: ReadonlyArray<readonly [name: string, make: () => ArchDocument]> = [
  ['lineToFinishDoc()', lineToFinishDoc],
  ["loadSample('line-to-finish')", sampleDoc],
]

describe.each(DOCS)('A line to finish: %s', (_name, make) => {
  it('has three rows, in the order of 8.2, with the sentences, titles and first fixes of 7.4 H', () => {
    const list = advise(make())
    expect(list.map((one) => [one.level, one.code, one.title, one.say, one.fixes[0].label])).toEqual([
      ['warning', 'loopWithoutLimit', 'Goes round for ever', LOOP, 'Give up after 3 laps at Coding agent'],
      ['warning', 'badEndsHere', 'No way on', FAILED, 'Send failed work back to Coding agent'],
      ['warning', 'unreached', 'No way in', NO_WAY_IN, 'Hand work to Staging from Main branch'],
    ])
    expect(countFindings(list)).toEqual({ toFix: 3, ideas: 0 })
  })

  it('offers the fixes of the table of 8.5 on each row, "That is intended" last', () => {
    const list = advise(make())
    expect(list.map((one) => one.fixes.map((fix) => fix.label))).toEqual([
      ['Give up after 3 laps at Coding agent', 'After 2', 'After 5', 'That is intended'],
      ['Send failed work back to Coding agent', 'Send it to a person: Reviewer', 'Add a CI fixer, 3 laps', 'Let it end there'],
      ['Hand work to Staging from Main branch', 'Leave them out of runs', 'That is intended'],
    ])
    for (const one of list) expect(one.fixes[one.fixes.length - 1].id, one.id).toBe('intended')
  })

  it('names the outcome in the id of a row about one outcome, lights the loop, and names the chain', () => {
    const [loop, failed, chain] = advise(make())
    expect(loop.id).toBe('loopWithoutLimit:n_agent')
    expect(loop.involves.nodes).toEqual(['n_agent', 'n_pull_request', 'n_ci', 'n_reviewer'])
    expect(loop.involves.edges).toEqual(['e_agent_to_pull_request', 'e_pull_request_to_ci', 'e_ci_to_reviewer', 'e_reviewer_to_agent'])
    expect(failed.id).toBe('badEndsHere:n_ci:failed')
    expect(failed.outcome).toBe('failed')
    expect(failed.intendedAt).toEqual({ node: 'n_ci' })
    expect(chain.id).toBe('unreached:n_staging')
    expect(chain.all).toEqual([{ node: 'n_staging' }, { node: 'n_production' }])
    expect(chain.involves.nodes).toEqual(['n_staging', 'n_production'])
  })

  it('reads the drawing as 8.2 has it: work ends at Main branch, not at Production', () => {
    const doc = make()
    expect(drawingLines(doc, readFactory(doc))).toEqual([
      'This drawing runs as 11 shapes that take part, 7 hand-offs, 2 calls and 1 use.',
      'Work starts at New ticket and ends at Main branch.',
    ])
  })

  it('gains a fourth row after the first fix, first in the list: what the agent gives up on has no way on', () => {
    const doc = make()
    const first = advise(doc)[0]
    expect(first.fixes[0].say).toBe('Coding agent gives up after 3 laps.')
    const after = applyFirst(doc, first)
    // The laps, and nothing drawn: no hand-off for what gave up.
    expect(after.changed).toEqual({ nodes: ['n_agent'], edges: [] })
    expect(after.doc.nodes.n_agent.factory).toEqual({ laps: 3 })
    expect(Object.keys(after.doc.edges)).toEqual(Object.keys(doc.edges))
    const list = advise(after.doc)
    expect(list.map((one) => [one.id, one.say, one.fixes[0].label])).toEqual([
      ['badEndsHere:n_agent:gaveUp', GAVE_UP, 'Send it to a person: Reviewer'],
      ['badEndsHere:n_ci:failed', FAILED, 'Send failed work back to Coding agent'],
      ['unreached:n_staging', NO_WAY_IN, 'Hand work to Staging from Main branch'],
    ])
    expect(list[0].fixes.map((fix) => fix.label)).toEqual(['Send it to a person: Reviewer', 'Let it end there'])
  })

  it('is emptied by the first fix of the first row, four times, with nothing new under "Will not run", and then the lead ends as done at Production', () => {
    let doc = make()
    const said: string[] = []
    for (let press = 0; press < 4; press++) {
      const list = advise(doc)
      expect(list.length, `before fix ${press + 1}`).toBeGreaterThan(0)
      said.push(list[0].fixes[0].say)
      const before = list[0].id
      doc = applyFirst(doc, list[0]).doc
      const now = advise(doc)
      expect(now.some((one) => one.id === before), `${before} is gone`).toBe(false)
      expect(now.filter((one) => one.level === 'error'), `after fix ${press + 1}`).toEqual([])
    }
    expect(said).toEqual([
      'Coding agent gives up after 3 laps.',
      'Work that gave up at Coding agent goes to Reviewer now.',
      'Failed work at CI pipeline goes back to Coding agent, which gives up after 3 laps.',
      'Main branch hands work on to Staging now.',
    ])
    expect(advise(doc)).toEqual([])
    const graph = readFactory(doc)
    expect(drawingLines(doc, graph)[1]).toBe('Work starts at New ticket and ends at Production.')
    const run = simulate(graph, BUILT_IN_SCENARIOS[0], { part: 'lead' })
    const ended = run.spans.filter((span) => span.kind === 'work')
    const last = ended[ended.length - 1]
    expect(graph.stations.get(last.at)?.label).toBe('Production')
    expect(run.totals.done).toBe(1)
    expect(run.totals.failed).toBe(0)
  })

  it('draws what a fix draws with the look and the data flow a connector gets when it is made in AI factory', () => {
    let doc = make()
    for (let press = 0; press < 4; press++) doc = applyFirst(doc, advise(doc)[0]).doc
    const drawn = Object.values(doc.edges).filter((edge) => !Object.hasOwn(make().edges, edge.id))
    expect(drawn.map((edge) => [doc.nodes[edge.source.nodeId].label, doc.nodes[edge.target.nodeId].label, edge.factory, edge.label])).toEqual([
      ['Coding agent', 'Reviewer', { role: 'flow', on: 'gaveUp' }, 'gave up'],
      ['CI pipeline', 'Coding agent', { role: 'flow', on: 'failed' }, 'failed'],
      ['Main branch', 'Staging', { role: 'flow', on: '' }, ''],
    ])
    const line = make().edges.e_new_ticket_to_agent
    for (const edge of drawn) {
      expect({ dash: edge.style.dash, width: edge.style.width, arrowEnd: edge.style.arrowEnd }, edge.id).toEqual({ dash: line.style.dash, width: line.style.width, arrowEnd: line.style.arrowEnd })
      expect(edge.flow?.enabled, edge.id).not.toBe(false)
    }
  })

  it("has no row of Build's own rules in any state of the walk", () => {
    let doc = make()
    const own = new Set<string>(RULES.map((rule) => rule.code))
    for (let press = 0; press <= 4; press++) {
      const list = advise(doc)
      expect(list.filter((one) => own.has(one.code)).map((one) => one.id), `after ${press} fixes`).toEqual([])
      expect(list.filter((one) => one.level === 'hint'), `after ${press} fixes`).toEqual([])
      if (list.length > 0) doc = applyFirst(doc, list[0]).doc
    }
  })

  it('gives a run the fix of the drawing: "Send failed work back to Coding agent" at CI pipeline (check 24)', () => {
    const doc = make()
    const graph = readFactory(doc)
    const fixes = fixesFor('badEndsHere', { node: 'n_ci' }, doc, graph)
    expect(fixes[0].label).toBe('Send failed work back to Coding agent')
    // Worked out once for a graph: the same fixes at every call.
    expect(fixesFor('badEndsHere', { node: 'n_ci' }, doc, graph)).toBe(fixes)
    // A row is found by any shape it names; a place no row names has no fix.
    expect(fixesFor('unreached', { node: 'n_production' }, doc, graph)[0].label).toBe('Hand work to Staging from Main branch')
    expect(fixesFor('badEndsHere', { node: 'n_reviewer' }, doc, graph)).toEqual([])
    expect(fixesFor('badEndsHere', { edge: 'e_ci_to_reviewer' }, doc, graph)).toEqual([])
    const draft = structuredClone(doc)
    fixes[0].apply(draft)
    expect(advise(draft).some((one) => one.code === 'badEndsHere' && one.outcome === 'failed')).toBe(false)
  })

  it('is left out once it is marked as intended, over a reload', () => {
    const doc = make()
    const failed = advise(doc)[1]
    const fix = failed.fixes[failed.fixes.length - 1]
    expect([fix.id, fix.label, fix.say]).toEqual(['intended', 'Let it end there', 'Marked as intended: failed work ends at CI pipeline.'])
    const draft = structuredClone(doc)
    expect(fix.apply(draft)).toEqual({ nodes: ['n_ci'], edges: [] })
    expect(draft.nodes.n_ci.factory?.facts?.['intended.badEndsHere']).toBe('yes')
    // Saved and read again, as a reload does it: through the file's own writer and its validator.
    const reloaded = parseDocument(JSON.parse(serializeDocument(draft)))
    expect(reloaded.warnings).toEqual([])
    expect(advise(reloaded.doc).map((one) => one.code)).toEqual(['loopWithoutLimit', 'unreached'])
  })

  it('can be marked as intended on every row, and each mark holds over a reload', () => {
    const doc = make()
    const list = advise(doc)
    for (const one of list) {
      const draft = structuredClone(doc)
      const fix = one.fixes[one.fixes.length - 1]
      expect(fix.id, one.id).toBe('intended')
      fix.apply(draft)
      const after = advise(parseDocument(JSON.parse(serializeDocument(draft))).doc)
      expect(after.map((other) => other.id), one.id).toEqual(list.filter((other) => other !== one).map((other) => other.id))
    }
  })
})

describe('A line to finish: the sentences', () => {
  it('are the ones of 7.4 H, as a snapshot', () => {
    let doc = lineToFinishDoc()
    const told: Array<{ say: string; title: string; fixes: string[]; toasts: string[] }> = []
    for (let press = 0; press <= 4; press++) {
      const list = advise(doc)
      for (const one of list) {
        if (told.some((known) => known.say === one.say)) continue
        told.push({ say: one.say, title: one.title, fixes: one.fixes.map((fix) => fix.label), toasts: one.fixes.map((fix) => fix.say) })
      }
      if (list.length > 0) doc = applyFirst(doc, list[0]).doc
    }
    expect(told).toMatchSnapshot()
  })
})
