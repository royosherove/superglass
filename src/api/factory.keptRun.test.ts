import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import type { ArchDocument, FactoryDoc, RunSummary } from '../model/types'
import { FACTORY_DOC_KEYS, parseDocument, serializeDocument } from '../model/validate'
import { withKeptRun, withKeptRunsOf } from './factory'
import { runScenario } from '../testing/workedRun'
import { applyOps } from './ops'

/**
 * Keeping a run lays the run among the drawing's kept runs and writes nothing else: every field of the
 * drawing's factory part is there afterwards as it was. The fields are walked by the model's own list of what
 * a file keeps of that part, so that a field that is added to the model later is held here as well.
 */

const NOW = '2026-11-23T10:00:00.000Z'

/** A drawing whose factory part holds every field of the model's list, as its file is read: a run is kept in it already. */
function whole(): ArchDocument {
  const drawn = applyOps(createDocument('Whole'), [
    { op: 'addShape', id: 'a', label: 'A' },
    { op: 'addShape', id: 'b', label: 'B' },
    { op: 'connect', id: 'ab', from: 'a', to: 'b' },
    { op: 'setWorkKind', id: 'claim', name: 'Claim' },
    { op: 'setScenario', scenario: 'A day', steps: [{ hop: 'ab', say: 'one' }] },
    { op: 'setMovie', movie: 'Film', run: 'A day', make: 'auto' },
  ]).doc
  const before = runScenario(drawn, { keep: 'Before' }, NOW).kept as RunSummary
  const marked = applyOps(drawn, [{ op: 'setFactory', picture: true, office: { from: 8, to: 16, weekends: true } }]).doc
  const factory: FactoryDoc = { ...(marked.factory as FactoryDoc), kept: [before], today: { leadTime: 3600, perDay: 4 } }
  return parseDocument(serializeDocument({ ...marked, factory })).doc
}

/** A second run to keep, under another name. */
const later = (drawing: ArchDocument): RunSummary => ({ ...(drawing.factory as FactoryDoc).kept[0], id: 'run_later', name: 'After' })

type Field = (typeof FACTORY_DOC_KEYS)[number]

/** The fields of a drawing's factory part but one, each as the drawing holds it. */
const fieldsBut = (left: Field, drawing: ArchDocument): Record<string, unknown> => Object.fromEntries(FACTORY_DOC_KEYS.filter((key) => key !== left).map((key) => [key, drawing.factory?.[key]]))

describe('a run that is kept', () => {
  it('is tried on a drawing whose factory part holds every field of the model\'s list', () => {
    const { factory } = whole()
    for (const key of FACTORY_DOC_KEYS) expect(factory?.[key], key).toBeDefined()
  })

  it('takes nothing of the drawing away: every other field of the factory part is as it was', () => {
    const drawing = whole()
    const kept = withKeptRun(drawing, later(drawing))
    expect(fieldsBut('kept', kept)).toEqual(fieldsBut('kept', drawing))
    expect(kept.factory?.kept.map((run) => run.name)).toEqual(['Before', 'After'])
  })

  it('is read back from the drawing\'s file with every field, and with no repair', () => {
    const drawing = whole()
    const kept = withKeptRun(drawing, later(drawing))
    const read = parseDocument(serializeDocument(kept))
    expect(read.doc.factory).toEqual(kept.factory)
    expect(read.warnings).toEqual([])
  })
})

describe('an earlier state of a drawing that is brought back', () => {
  it('holds every field of its factory part, and the runs that are kept now', () => {
    const earlier = whole()
    const now = withKeptRun(earlier, later(earlier))
    const back = withKeptRunsOf(earlier, now)
    expect(fieldsBut('kept', back)).toEqual(fieldsBut('kept', earlier))
    expect(back.factory?.kept).toEqual(now.factory?.kept)
  })
})

describe('an operation that takes away what a scenario names', () => {
  it('leaves every field of the factory part but the scenarios as it was', () => {
    const drawing = whole()
    const { doc } = applyOps(drawing, [{ op: 'removeConnector', connector: 'ab' }])
    expect(doc.factory?.scenarios[0].steps[0].hops).toEqual([])
    expect(fieldsBut('scenarios', doc)).toEqual(fieldsBut('scenarios', drawing))
  })
})
