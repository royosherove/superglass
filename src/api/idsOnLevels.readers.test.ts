import { describe, expect, it } from 'vitest'
import { readFactory } from '../factory/engine/graph'
import { readRun } from '../factory/engine/reader'
import { simulate } from '../factory/engine/simulate'
import { traceOf } from '../factory/observe/trace'
import { agentSays, otlpOf } from '../factory/traces/fixtures'
import { placeTrace, recordOf } from '../factory/traces/index'
import { fileOf } from '../factory/traces/testkit'
import { indexItems } from '../find/items'
import { whatChanged } from '../flags/whatChanged'
import { flattenToRoot } from '../model/diagrams'
import type { Movie } from '../model/movie'
import type { ArchDocument } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { readResponse } from '../response/responseRead'
import { stopsOfTrace } from '../runDebug/stops'
import { asAlike, idOn, LEVELS_STORY, levelsDrawing } from '../testing/idsOnLevels'
import type { IdsOnLevels } from '../testing/idsOnLevels'
import { checkThreatModel } from '../threats/check'
import { checkDocument, describeFindings } from './check'
import { describeChanges } from './diff'
import { factoryReport, runScenario, scenarioList } from './factory'
import { describeFactory, describeScenario } from './factoryText'
import { designDocument } from './document'
import { moviesTold } from './movieTold'
import { describeDocument, summarize } from './outline'
import { scaffoldOf } from './scaffold'

/** The drawing with the repair of the workshop called and placed otherwise, on the innermost level alone. */
function changedInside(doc: ArchDocument, ids: IdsOnLevels): ArchDocument {
  const next = structuredClone(doc)
  const node = next.diagrams!.g2.nodes[ids === 'alike' ? 'n1' : 'c-n1']
  node.label = 'Strip down'
  node.position.x += 40
  return next
}

const run = (doc: ArchDocument) => simulate(readFactory(doc), doc.factory!.scenarios[0])

/** A trace with one span for each of three shapes that bear its name, one on each level. */
const TRACE = fileOf(
  otlpOf(
    ['Workshop', 'Repair', 'Take apart'].map((name, at) => ({ name: `invoke_agent ${name}`, from: at * 1000, to: 9000 - at * 1000, says: agentSays(name) })),
  ),
)

/** The drawing with a movie of its story, whose camera marks frame the first shape of the main diagram and the first of the workshop's. */
function withMovie(doc: ArchDocument, ids: IdsOnLevels): ArchDocument {
  const first = idOn(ids, null, 'n1')
  const movie: Movie = {
    id: 'm1',
    name: 'A flat tyre, filmed',
    plays: { story: 's1' },
    marks: [
      { id: 'm1-1', at: 'start', view: { frame: [first] }, then: 'orbit', orbit: { about: { node: first } } },
      { id: 'm1-2', at: { step: 's1-2' }, view: { frame: [idOn(ids, 'g1', 'n1')] } },
    ],
  }
  return { ...doc, factory: { ...doc.factory!, movies: [movie] } }
}

/** What each reader says of the drawing, as text. */
const READERS: Readonly<Record<string, (doc: ArchDocument, ids: IdsOnLevels) => unknown>> = {
  'the file': (doc) => JSON.parse(serializeDocument(parseDocument(serializeDocument(doc)).doc)),
  'the summary': (doc) => summarize(doc),
  'the outline': (doc) => describeDocument(doc),
  'the check': (doc) => [checkDocument(doc), describeFindings(checkDocument(doc))],
  'the factory': (doc) => [describeFactory(doc), factoryReport(doc)],
  'the story': (doc) => [describeScenario(doc, doc.factory!.scenarios[0]), scenarioList(doc)],
  'the record of a run': (doc) => run(doc),
  'the answer of a run': (doc) => runScenario(doc, { scenario: LEVELS_STORY }, '2026-01-05T09:00:00.000Z'),
  'the steps of a piece of work': (doc) => {
    const graph = readFactory(doc)
    const record = run(doc)
    const trace = traceOf(record, graph, readRun(record, graph), 1)
    return [[...trace.rows], stopsOfTrace(trace)]
  },
  'a trace laid over it': (doc) => {
    const graph = readFactory(doc)
    const placing = placeTrace(TRACE, graph)
    return [placing.rows, recordOf(TRACE, placing, graph, doc)]
  },
  'the movies': (doc, ids) => moviesTold(withMovie(doc, ids)),
  'the search': (doc) => indexItems(doc, { words: () => '', order: (content, wanted) => wanted.map((id) => content.nodes[id]) }),
  'the design document': (doc) => designDocument(doc, { made: '2026-01-05T09:00:00.000Z' }),
  'the starter': (doc) => ({ ...scaffoldOf(doc), files: scaffoldOf(doc).files.filter((file) => !file.path.endsWith('.json')) }),
  'the threat model': (doc) => checkThreatModel(doc),
  'the response': (doc) => readResponse(doc),
  'what changed, for the flags': (doc, ids) => whatChanged(doc, changedInside(doc, ids)),
  'what changed, in words': (doc, ids) => describeChanges(doc, changedInside(doc, ids)),
}

describe('a drawing whose three levels give their things the same ids', () => {
  // The basis of a run and the ids made from it are sums over the ids, so they differ and name nothing.
  const sums = (text: string): string => text.replace(/"basis": "f1-[0-9a-f]+"/g, '"basis": ""').replace(/"id": "(r_|recorded:)[0-9a-z]+"/g, '"id": ""')

  it.each(Object.entries(READERS))('reads as one whose ids are all its own: %s', (_, read) => {
    const said = (ids: IdsOnLevels): string =>
      sums(asAlike(JSON.stringify(read(levelsDrawing(ids), ids), (_key, value: unknown) => (value instanceof Map ? [...value] : value), 1)))
    expect(said('alike')).toBe(said('apart'))
  })

  it('names what a camera mark frames by the diagram of the mark', () => {
    const [{ marks }] = moviesTold(withMovie(levelsDrawing('alike'), 'alike')).movies
    expect(marks.map((mark) => mark.says)).toEqual([expect.stringContaining('"Front desk"'), expect.stringContaining('"Intake"')])
  })

  it('keeps every level of its own through the file', () => {
    const doc = levelsDrawing('alike')
    const read = flattenToRoot(parseDocument(serializeDocument(doc)).doc)
    expect([read, read.diagrams!.g1, read.diagrams!.g2].map((level) => level.nodes.n1.label)).toEqual(['Front desk', 'Intake', 'Take apart'])
  })
})
