// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { conceptById, CONCEPTS, SHIPPED_PACKS } from '../../model/defaults'
import { chooseShell } from '../../store/shellChoice'
import type { Shell } from '../../store/shellChoice'
import { libraryEntries, searchLibrary } from '../../ui/rail/library'
import { registerEveryCommand } from '../defs/everyCommand'
import type { Command } from '../registry'
import type { ListState } from './firstRows'
import { AS_LONG_AS_IT_TAKES, beginningsOf, hintTypingsOf, leadsTo, ledElsewhere, ledInTheLibrary } from './packLeads'
import { enter, offered } from './tableStates'
import { listed } from './testkit'

/*
 * WHAT LED BEFORE THE PACK “DATA PLATFORMS” CAME STILL LEADS, BUT FOR THE WORDS THAT NAME ONE OF ITS SHAPES. Every beginning of the names of its twenty-five shapes, their
 * everyday words and every beginning of every word of their hints, typed into the list of commands and into the Library. Walked on the real registry,
 * in the classic and the simple UI, in AI factory and in Basic, with the list opened for anything and by “/” to add a shape. A typing leads to its
 * first row, or to the first row that can run where the first is greyed; scattered letters alone lead to nothing.
 *
 * A whole name leads to its shape, and so does a short name of its own: “kusto”, “adx”, “olap”, “mf4”, “dbc”. “spark” leads to Databricks, with AWS EMR
 * right under it, and “dataset” to Dataset, with Parquet files right under it. “data”, “table”, “delta”, “catalog”, “files” and “signal”
 * lead where they led.
 *
 * The eight general shapes lead for the word or the whole name that names them: “lake” and “data lake”, “data catalog”, “ingestion”, “topic”,
 * “data warehouse”, “dashboard”, “notebook”; and “jupyter” leads to Notebook. “stream”, “queue”, “pipeline”, “warehouse”, “kafka”
 * and “airflow” lead where they led; “query” leads with the shape Query of the pack “Data parts”, whose whole name it is.
 */

vi.mock('../../export', async () => (await import('../defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../defs/standIns')).interactionStandIn())

beforeAll(async () => {
  await registerEveryCommand()
}, 240_000)

// The choice of interface outlives a test: every other file of the folder reads the classic UI's list.
afterEach(() => chooseShell('full'))

const c = (shape: string) => `insert.concept.${shape}`
/** The twenty-five, read from the pack: their ids are the plain names of products, formats and general things, and share no beginning. */
const OF_THE_PACK = new Set(SHIPPED_PACKS.find((pack) => pack.id === 'data-platforms')?.shapes.map((shape) => shape.id))
const DATA_PLATFORMS: readonly string[] = CONCEPTS.filter((spec) => OF_THE_PACK.has(spec.id)).map((spec) => spec.id)
const nameOf = (shape: string): string => conceptById(shape)!.name.toLowerCase()
const STATES: readonly [Shell, ListState][] = [
  ['full', 'B0'],
  ['full', 'BASIC'],
  ['lean', 'B0'],
  ['lean', 'BASIC'],
]
const DOORS: readonly [door: string, toAddAShape: boolean][] = [
  ['for anything', false],
  ['to add a shape', true],
]
/** The words that a shape of the pack is found by in every list: a word of its hint, or of its name. */
const FOUND_BY: readonly [typed: string, shape: string][] = [
  ['column store', 'clickhouse'],
  ['lakehouse', 'databricks'],
  ['kusto', 'azure-data-explorer'],
  ['adx', 'azure-data-explorer'],
  ['iceberg', 'iceberg-table'],
  ['delta lake', 'delta-table'],
  ['parquet', 'parquet-files'],
  ['mf4', 'mdf-recording'],
  ['mdf', 'mdf-recording'],
  ['asam', 'mdf-recording'],
  ['measurement', 'mdf-recording'],
  ['can log', 'mdf-recording'],
  ['dbc', 'signal-catalog'],
  ['signal mapping', 'signal-catalog'],
  ['edelbyte', 'edelbyte'],
  ['metastore', 'data-catalog'],
  ['ingestion', 'ingestion-job'],
]
/** The everyday words of a shape of the pack: each leads to its shape. */
const EVERYDAY_WORDS: readonly [typed: string, shape: string][] = [
  ['olap', 'clickhouse'],
  ['columnar files', 'parquet-files'],
  ['signal database', 'signal-catalog'],
  ['hive metastore', 'data-catalog'],
  ['dbt', 'ingestion-job'],
  ['trino', 'query-engine'],
  ['duckdb', 'query-engine'],
  ['dwh', 'data-warehouse'],
]
/** The words near the names of the twenty-five that led to an older row in every list: each leads there still. */
const STILL_LEADS: Readonly<Record<string, string>> = {
  table: c('table'),
  database: c('database'),
  delta: c('aws-elemental-delta'),
  catalog: c('aws-service-catalog'),
  files: c('shared-filesystem'),
  signal: c('abstract-station-learn'),
  recording: 'file.export.webm',
  managed: c('aws-managed-grafana'),
  explorer: c('aws-cost-explorer'),
  azure: c('azure-devops'),
  storage: c('storage'),
  store: 'file.save',
  open: 'file.open',
  external: c('external'),
  // The whole name of the shape Warehouse of the pack "Everyday things", which came later.
  warehouse: c('everyday-warehouse'),
  workspace: c('abstract-agent-workspace'),
  platform: c('tenant'),
  engine: c('on-call'),
  log: c('audit-log'),
  can: 'view.background.paper',
  glue: c('aws-glue'),
  'time series': c('aws-timestream'),
  stream: c('event-stream'),
  queue: c('queue'),
  pipeline: c('ci-pipeline'),
  // “query” is the whole name of the shape Query of the pack "Data parts", which came later: it leads for its name, as a shape does among shapes.
  query: c('data-parts-query'),
  kafka: 'insert.pipe',
  airflow: c('aws-managed-workflows-for-apache-airflow'),
  // An everyday word of the Ingestion job: “Select layer” only has the letters.
  etl: c('ingestion-job'),
}

describe.each(STATES)('the list of commands of the %s UI in the state %s, with the pack “Data platforms”', (shell, state) => {
  const enterList = () => {
    chooseShell(shell)
    enter(state)
    return offered()
  }
  /** The classic UI's list in Basic has a shape that only an everyday word finds under the rows that hold the word themselves. */
  const underWhatHoldsTheWord = shell === 'full' && state === 'BASIC'
  const inItsOrder = (byTheWord: string, holdsTheWord: string): string[] => (underWhatHoldsTheWord ? [c(holdsTheWord), c(byTheWord)] : [c(byTheWord), c(holdsTheWord)])
  const firstTwo = (typed: string, toAddAShape: boolean) => listed(enterList(), typed, [], toAddAShape).slice(0, 2).map((row) => row.command.id)

  it.each(DOORS)('leads to each of the twenty-five for its whole name, opened %s', (_door, toAddAShape) => {
    for (const shape of DATA_PLATFORMS) expect(leadsTo(enterList(), nameOf(shape), toAddAShape).to?.id, shape).toBe(c(shape))
  })

  it.each(DOORS)('leads to a shape of the pack for a word of its hint or a short name of its own, “kusto”, “adx”, “mf4” and “dbc” among them, opened %s', (_door, toAddAShape) => {
    for (const [typed, shape] of FOUND_BY) expect(leadsTo(enterList(), typed, toAddAShape).to?.id, typed).toBe(c(shape))
  })

  it.each(DOORS)('leads to a shape of the pack for an everyday word of its own, opened %s', (_door, toAddAShape) => {
    for (const [typed, shape] of EVERYDAY_WORDS) expect(leadsTo(enterList(), typed, toAddAShape).to?.id, typed).toBe(c(shape))
  })

  it.each(DOORS)('puts AWS EMR, which led for “spark”, right under Databricks where the list reads what is meant, and leaves it leading with Databricks under it where it does not, opened %s', (_door, toAddAShape) => {
    expect(firstTwo('spark', toAddAShape)).toEqual(inItsOrder('databricks', 'aws-emr'))
  })

  it.each(DOORS)('puts the service that led for “jupyter” right under Notebook where the list reads what is meant, and lists Topic for “kafka”, opened %s', (_door, toAddAShape) => {
    expect(firstTwo('jupyter', toAddAShape)).toEqual(inItsOrder('notebook', 'aws-lightsail-for-research'))
    expect(listed(enterList(), 'kafka', [], toAddAShape).map((row) => row.command.id)).toContain(c('topic'))
  })

  it.each(DOORS)('leads to a general shape for its whole name with the service that led for those words right under it: “data catalog”, “data warehouse”, “dashboard”, “notebook”; and to Data lake for “lake”, opened %s', (_door, toAddAShape) => {
    expect(firstTwo('lake', toAddAShape)).toEqual([c('data-lake'), c('edelbyte-lake-table')])
    expect(firstTwo('data catalog', toAddAShape)).toEqual([c('data-catalog'), c('aws-datazone')])
    expect(firstTwo('data warehouse', toAddAShape)).toEqual([c('data-warehouse'), c('aws-redshift')])
    expect(firstTwo('dashboard', toAddAShape)).toEqual([c('dashboard'), c('aws-health-dashboard')])
    expect(firstTwo('notebook', toAddAShape)).toEqual([c('notebook'), c('aws-sagemaker-studio-lab')])
  })

  it.each(DOORS)('leads to Dataset for “dataset”, with Parquet files right under it, opened %s', (_door, toAddAShape) => {
    expect(firstTwo('dataset', toAddAShape)).toEqual([c('dataset'), c('parquet-files')])
  })

  it.each(DOORS)('leads to Iceberg table for “open table format”, with Delta table right under it, where the list reads what is meant, and the other way round where it does not, opened %s', (_door, toAddAShape) => {
    expect(firstTwo('open table format', toAddAShape)).toEqual(inItsOrder('iceberg-table', 'delta-table'))
  })

  it.each(DOORS)('still leads where it led for the words near the names of the twenty-five, “table”, “delta”, “catalog”, “files”, “signal”, “stream”, “queue”, “pipeline” and “warehouse” among them, opened %s', (_door, toAddAShape) => {
    for (const [word, row] of Object.entries(STILL_LEADS)) expect(leadsTo(enterList(), word, toAddAShape).to?.id, word).toBe(row)
  })

  it.each(DOORS)('still leads to Database for “data” where a shape led for it, and to the command that led for it in Basic, opened %s', (_door, toAddAShape) => {
    expect(leadsTo(enterList(), 'data', toAddAShape).to?.id).toBe(state === 'BASIC' && !toAddAShape ? 'flow.toggle' : c('database'))
  })
})

const ofThePack = (command: Command): boolean => DATA_PLATFORMS.map(c).includes(command.id)
/** Every other shape came before these twenty-five: the list as it was holds them all. */
const nothingCameAfter = (): boolean => false
const EVERYDAY = DATA_PLATFORMS.flatMap((shape) => (conceptById(shape)?.words ?? '').split(' ').filter((word) => word !== ''))
const ON_THE_WAY = [...new Set([...DATA_PLATFORMS.map(nameOf).flatMap(beginningsOf), ...EVERYDAY, ...hintTypingsOf(DATA_PLATFORMS)])]

/** The eight lists: each interface in AI factory and in Basic, opened for anything and then by “/”. */
const LISTS: ReadonlyArray<readonly [shell: Shell, state: ListState, afterTheKey: boolean]> = STATES.flatMap(([shell, state]) => DOORS.map(([, afterTheKey]) => [shell, state, afterTheKey] as const))
const moved = (typed: string, was: string, shape: string): string => `${typed}: ${c(was)} -> ${c(shape)}`
// “dataset” is the whole name of Dataset: a resource type of AWS whose name ends with “datasets” led for it.
const DATASET = moved('dataset', 'aws-res-file-cache-s3-linked-datasets', 'dataset')
// “spark” is Databricks' own word, where the list reads everyday words.
const SPARK = moved('spark', 'aws-emr', 'databricks')
// “asa” begins “ASAM”, a word of the hint of MDF recording: AWS Security Agent, found by the first letters of its three words under three greyed commands, was the first row that could run.
const ASA = moved('asa', 'aws-security-agent', 'mdf-recording')
// A general shape leads for the word or the whole name that names it, before the service of AWS that led for it.
const NAMED = [
  moved('lake', 'aws-lake-formation', 'data-lake'),
  moved('data lake', 'aws-lake-formation', 'data-lake'),
  moved('data catalog', 'aws-datazone', 'data-catalog'),
  moved('ingestion', 'aws-res-redshift-streaming-ingestion', 'ingestion-job'),
  moved('data warehouse', 'aws-redshift', 'data-warehouse'),
  moved('dashboard', 'aws-health-dashboard', 'dashboard'),
  moved('notebook', 'aws-sagemaker-studio-lab', 'notebook'),
]
// “jupyter” is Notebook's own word, where the list reads everyday words.
const JUPYTER = moved('jupyter', 'aws-lightsail-for-research', 'notebook')
// “topic” is the whole name of Topic: the command that adds a pipe, which is found by that word, led for it.
const TOPIC = `topic: insert.pipe -> ${c('topic')}`
// “data wa”, on the way to Data warehouse: Cloudflare WAN, found by “wa” and a word of its hint, led for those letters.
const DATA_WA = moved('data wa', 'cloudflare-wan', 'data-warehouse')
// “chart” begins a word of the hint of Dashboard: AWS Cost Explorer, found by its hint, was the first row that could run.
const CHARTS = [moved('chart', 'aws-cost-explorer', 'dashboard'), moved('charts', 'aws-cost-explorer', 'dashboard')]
const WHERE_EVERYDAY_WORDS_ARE_READ = [DATASET, SPARK, ASA, ...NAMED, JUPYTER]
const IN_CLASSIC_BASIC = [DATASET, ASA, ...NAMED]
/** “topic” and “data wa” are said of every list but the classic UI's opened by “/”, and “chart” of the lists of AI factory. */
const ON_THE_WAY_TOO = [TOPIC, DATA_WA]
/** What is said of each of the eight lists, in the order of `LISTS`. */
const SAID_OF: readonly (readonly string[])[] = [
  [...WHERE_EVERYDAY_WORDS_ARE_READ, ...ON_THE_WAY_TOO, ...CHARTS],
  [...WHERE_EVERYDAY_WORDS_ARE_READ, ...CHARTS],
  [...IN_CLASSIC_BASIC, ...ON_THE_WAY_TOO],
  IN_CLASSIC_BASIC,
  [...WHERE_EVERYDAY_WORDS_ARE_READ, ...ON_THE_WAY_TOO, ...CHARTS],
  [...WHERE_EVERYDAY_WORDS_ARE_READ, ...ON_THE_WAY_TOO, ...CHARTS],
  [...WHERE_EVERYDAY_WORDS_ARE_READ, ...ON_THE_WAY_TOO],
  [...WHERE_EVERYDAY_WORDS_ARE_READ, ...ON_THE_WAY_TOO],
]

describe('the list of commands with the pack “Data platforms”', () => {
  it.each(LISTS.map((list, at) => [...list, at] as const))('leads with one of the twenty-five only where nothing led before and for the typings said (the %s UI, %s, opened by “/”: %s)', (shell, state, afterTheKey, at) => {
    expect(ledElsewhere(ON_THE_WAY, ofThePack, shell, state, afterTheKey, nothingCameAfter).sort()).toEqual([...SAID_OF[at]].sort())
  }, AS_LONG_AS_IT_TAKES)
})

/*
 * THE LIBRARY has no table of who steps aside. A shape of this pack leads there only for a word typed whole: its name, a word of its name or one of its
 * everyday words (`searchLibrary`). A word that is only begun and a word of a hint stay with the shape that led before the pack came. Each whole typing
 * for which an older shape led is named here, with that shape.
 */
const MOVED_IN_THE_LIBRARY: Record<string, readonly string[]> = {
  'queue': ['topic'],
  'gcp-bigquery': ['data warehouse', 'warehouse'],
  'monitoring': ['dashboard'],
  'azure-sql-database': ['azure data'],
  'listener': ['signal'],
  'ephemeral-agent': ['job'],
  'shared-filesystem': ['files'],
  'context-graph': ['catalog'],
}

describe('the Library with the pack “Data platforms”', () => {
  const leads = (typed: string): string | undefined => {
    const found = searchLibrary(libraryEntries(), typed)
    return found.entries[found.best]?.id
  }

  it('leads with one of the twenty-five only where nothing led before and for the typings said, each with the older shape that led', () => {
    expect(ledInTheLibrary(ON_THE_WAY, (shape) => OF_THE_PACK.has(shape), nothingCameAfter)).toEqual(MOVED_IN_THE_LIBRARY)
  })

  it('leads to each of the twenty-five for its whole name, and for the words that it is found by', () => {
    for (const shape of DATA_PLATFORMS) expect(leads(nameOf(shape)), shape).toBe(shape)
    for (const [typed, shape] of [...FOUND_BY, ...EVERYDAY_WORDS, ['spark', 'databricks'], ['dataset', 'dataset'], ['open table format', 'iceberg-table'], ['jupyter', 'notebook'], ['airflow', 'ingestion-job'], ['etl', 'ingestion-job']]) expect(leads(typed), typed).toBe(shape)
  })

  it('still leads where it led for “table”, “data”, “database”, “storage”, “store”, “platform”, “log”, “can” and “map”, and to Task workspace for “workspace”, whose name has the word', () => {
    const typed = ['table', 'data', 'database', 'storage', 'store', 'workspace', 'platform', 'log', 'can', 'map']
    expect(typed.map(leads)).toEqual(['table', 'database', 'database', 'storage', 'database', 'abstract-agent-workspace', 'claude-platform', 'audit-log', 'abstract-station-release', 'context-graph'])
  })
})
