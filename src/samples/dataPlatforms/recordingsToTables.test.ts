import { describe, expect, it } from 'vitest'
import { applyOps, createFromOps } from '../../api/ops'
import { conceptById } from '../../model/defaults'
import type { ArchDocument } from '../../model/types'
import { parseDocument, serializeDocument } from '../../model/validate'
import { loadedWith } from '../../testing/imports'
import { SAMPLES } from '../index'
import { RECORDINGS_TO_TABLES_CARD_NAME, recordingsToTables } from './recordingsToTables'
import { RECORDINGS_TO_TABLES_NAME, RECORDINGS_TO_TABLES_OPS, settledOps } from './recordingsToTablesOps'

/**
 * "From recordings to tables" is a kept drawing: the diagram file that a running copy of the app writes of the
 * operations of recordingsToTablesOps.ts. The file is never edited by hand. A change of the operations or of
 * what the app makes of them changes it on purpose, by the one command `WRITES_THE_DRAWING` names.
 */
const WRITES_THE_DRAWING = 'npx vitest run src/samples/dataPlatforms/recordingsToTables.test.ts -u'
const CHANGED = `The drawing that the operations make changed. If that was meant, write the kept drawing anew with "${WRITES_THE_DRAWING}" and read the difference before you commit it.`

const HERE = 'src/samples/dataPlatforms'

/** The id that stands in the kept file: every making draws a new one, and the example gives each load its own. */
const KEPT_ID = 'd_recordings_to_tables'

/** The drawing as its two batches make it: the shapes laid out by the app, then moved to the middle with every line tied to its sides. */
function made(): { doc: ArchDocument; warnings: string[] } {
  const laid = createFromOps(RECORDINGS_TO_TABLES_NAME, RECORDINGS_TO_TABLES_OPS)
  const settled = applyOps(laid.doc, settledOps(Object.values(laid.doc.nodes)))
  return { doc: settled.doc, warnings: [...laid.warnings, ...settled.warnings] }
}
const asKept = (doc: ArchDocument): string => serializeDocument({ ...doc, id: KEPT_ID })

const shapes = (doc: ArchDocument) => Object.values(doc.nodes)
const byLabel = (doc: ArchDocument, label: string) => {
  const found = shapes(doc).filter((node) => node.label === label)
  expect(found.map((node) => node.label), label).toEqual([label])
  return found[0]
}

/** The names a line leads to from a shape, by the names of the shapes. */
const leadsTo = (doc: ArchDocument, from: string): string[] =>
  Object.values(doc.edges)
    .filter((edge) => edge.source.nodeId === byLabel(doc, from).id)
    .map((edge) => doc.nodes[edge.target.nodeId].label)

/** Every shape that can be reached from a shape along the lines, without passing one of `not`. */
function reached(doc: ArchDocument, from: string, not: readonly string[] = []): Set<string> {
  const seen = new Set<string>([from])
  const queue = [from]
  for (let at = queue.pop(); at !== undefined; at = queue.pop()) {
    for (const next of leadsTo(doc, at)) {
      if (seen.has(next) || not.includes(next)) continue
      seen.add(next)
      queue.push(next)
    }
  }
  return seen
}

/** The shapes of the pack that name no product: the eight general ones. */
const GENERAL = ['data-catalog', 'ingestion-job', 'topic', 'query-engine', 'data-warehouse', 'dashboard', 'notebook', 'data-lake']

describe('the example "From recordings to tables"', () => {
  it('keeps the drawing that its operations make today, with no warning, but for the id of the document', async () => {
    const { doc, warnings } = made()
    expect(warnings).toEqual([])
    await expect(asKept(doc), CHANGED).toMatchFileSnapshot('./recordingsToTables.json')
  })

  it('is the same drawing at every making, but for the id of the document', () => {
    const [first, second] = [made().doc, made().doc]
    expect(first.id).not.toBe(second.id)
    expect(asKept(first)).toBe(asKept(second))
  })

  it('hands out the kept drawing as a file of it is read, with no repair, under its name and with a new id at every load', () => {
    const read = parseDocument(asKept(recordingsToTables()))
    expect(read.repairs).toBe(0)
    expect(read.doc).toEqual({ ...recordingsToTables(), id: KEPT_ID })
    expect(recordingsToTables().id).not.toBe(KEPT_ID)
    expect(recordingsToTables().id).not.toBe(recordingsToTables().id)
    expect(recordingsToTables().name).toBe(RECORDINGS_TO_TABLES_NAME)
    expect(RECORDINGS_TO_TABLES_CARD_NAME).toBe(RECORDINGS_TO_TABLES_NAME)
  })

  it('loads nothing of the operations with the examples: the kept file alone', () => {
    expect([...loadedWith(`${HERE}/recordingsToTables.ts`).others.keys()]).toEqual([`${HERE}/recordingsToTables.json`])
    expect(loadedWith('src/samples/index.ts').files.filter((file) => file === `${HERE}/recordingsToTablesOps.ts` || file === 'src/api/ops.ts')).toEqual([])
  })

  it('stands third on the tab Data, so that the tab "Start here" does not show it, and opens in the view the stage is in', () => {
    expect(SAMPLES.filter((sample) => sample.category === 'data').map((sample) => sample.id)).toEqual(['event-pipeline', 'when-an-event-fails', 'recordings-to-tables', 'apps-to-warehouse'])
    const row = SAMPLES.find((sample) => sample.id === 'recordings-to-tables')
    expect([row?.name, row?.factory, row?.opens]).toEqual([RECORDINGS_TO_TABLES_NAME, undefined, undefined])
  })

  it('names every shape in plain words, each a shape of the pack Data platforms or one of the three of AWS that the pack goes with', () => {
    const doc = recordingsToTables()
    expect(shapes(doc).map((node) => [node.label, node.concept])).toEqual([
      ['Raw recordings', 'mdf-recording'],
      ['Signal catalog', 'signal-catalog'],
      ['Decode job', 'ingestion-job'],
      ['Data lake', 'data-lake'],
      ['Lake bucket', 'aws-simple-storage-service'],
      ['Daily Parquet files', 'parquet-files'],
      ['Table catalog', 'aws-glue'],
      ['Ad hoc queries', 'aws-athena'],
      ['Query engine', 'query-engine'],
      ['Lake table', 'edelbyte-lake-table'],
      ['Load job', 'ingestion-job'],
      ['Daily tables', 'edelbyte-table'],
      ['Signal tables', 'clickhouse-table'],
      ['Edelbyte', 'edelbyte'],
      ['ClickHouse', 'clickhouse'],
      ['Daily dashboard', 'dashboard'],
      ["Engineer's notebook", 'notebook'],
    ])
    // The two platforms alone wear the name of their product: the name the pack gives them.
    for (const id of ['edelbyte', 'clickhouse']) expect(byLabel(doc, conceptById(id)?.name ?? '').concept).toBe(id)
    const general = new Set(shapes(doc).flatMap((node) => (node.concept !== undefined && GENERAL.includes(node.concept) ? [node.concept] : [])))
    expect([...general].sort()).toEqual(['dashboard', 'data-lake', 'ingestion-job', 'notebook', 'query-engine'])
  })

  it('holds the bucket, the files and the catalog in the zone Data lake, and nothing else', () => {
    const doc = recordingsToTables()
    const lake = byLabel(doc, 'Data lake')
    expect(lake.kind).toBe('zone')
    const inside = shapes(doc).filter(
      (node) => node.id !== lake.id && Math.abs(node.position.x - lake.position.x) < lake.size.width / 2 && Math.abs(node.position.z - lake.position.z) < lake.size.depth / 2,
    )
    expect(inside.map((node) => node.label)).toEqual(['Lake bucket', 'Daily Parquet files', 'Table catalog'])
  })

  it('shows two roads from the recordings to tables: read in place, and loaded each night', () => {
    const doc = recordingsToTables()
    // Both the recordings and their catalog are decoded into the files of the lake.
    for (const start of ['Raw recordings', 'Signal catalog']) expect(leadsTo(doc, start), start).toEqual(['Decode job'])
    expect([...reached(doc, 'Decode job')].slice(0, 3)).toEqual(['Decode job', 'Lake bucket', 'Daily Parquet files'])
    // The first road passes no job that loads: a query engine, a query service and a platform's lake table read the files where they lie.
    const inPlace = reached(doc, 'Daily Parquet files', ['Load job'])
    for (const reader of ['Query engine', 'Ad hoc queries', 'Lake table', "Engineer's notebook", 'Daily dashboard']) expect(inPlace.has(reader), reader).toBe(true)
    for (const loaded of ['Daily tables', 'Signal tables', 'ClickHouse']) expect(inPlace.has(loaded), loaded).toBe(false)
    // The second road is the job that loads the files into tables of two platforms.
    expect(leadsTo(doc, 'Load job')).toEqual(['Daily tables', 'Signal tables'])
    expect(Object.values(doc.edges).filter((edge) => edge.label !== undefined && edge.label !== '').map((edge) => edge.label)).toEqual([
      'MF4 files',
      'signal names',
      'writes',
      'holds',
      'listed in',
      'read in place',
      'read in place',
      'read in place',
      'loaded each night',
    ])
    // A dashboard and a notebook stand at the end: nothing leads on from them.
    for (const end of ['Daily dashboard', "Engineer's notebook"]) expect(leadsTo(doc, end), end).toEqual([])
  })
})
