import type { YamlMap } from '../../yaml'
import { SPEC_FINDINGS_LIMITS } from '../limits'
import type { SpecFindingsLimits } from '../limits'
import type { Factory, Resource } from '../model'
import { FACTORY_FILE } from '../tree'
import type { Place } from '../tree'
import { judge } from './check'
import type { Finding } from './check'
import { SCHEMA_FILES, SCHEMAS } from './schemas'
import type { SchemaFile } from './schemas'

/** The kinds of file that the spec has a schema for. A file under stages and a file of a skill have none. */
type Judged = Exclude<Place['kind'], 'skill' | 'stageFile'>

/** The schema that judges each kind of file: the whole of a file of YAML, and the settings at the top of a worker, an automation and a scorer. */
const JUDGED_BY: Readonly<Record<Judged, SchemaFile>> = {
  factory: 'factory.schema.json',
  worker: 'worker.schema.json',
  automation: 'automation.schema.json',
  runner: 'runner.schema.json',
  webhook: 'webhook.schema.json',
  scorer: 'scorer.schema.json',
  benchmark: 'benchmark-suite.schema.json',
  task: 'benchmark-task.schema.json',
}

/** The kinds whose settings stand at the top of a file, after a line of three dashes: their first line is the file's second. */
const AFTER_A_FENCE: ReadonlySet<Judged> = new Set(['worker', 'automation', 'scorer'])

interface JudgedFile {
  file: string
  kind: Judged
  settings: YamlMap | null
}

/** The files that have a schema and were read, in the order in which the answer names their kinds; a benchmark's tasks follow its suite. */
function judgedFiles(factory: Factory): JudgedFile[] {
  const of = (kind: Judged) => ({ file, settings }: Resource): JudgedFile => ({ file, kind, settings })
  return [
    { file: FACTORY_FILE, kind: 'factory', settings: factory.settings },
    ...factory.workers.map(of('worker')),
    ...factory.automations.map(of('automation')),
    ...factory.runners.map(of('runner')),
    ...factory.webhooks.map(of('webhook')),
    ...factory.scorers.map(of('scorer')),
    ...factory.benchmarks.flatMap((benchmark) => [of('benchmark')(benchmark), ...benchmark.tasks.map(of('task'))]),
  ]
}

/** A file that holds no settings is judged as keys with their values of which there are none. */
const NO_KEYS: YamlMap = { kind: 'map', entries: [], line: 1 }

/** A finding with its line as the file counts it: `by` lines stand above the settings that were judged. */
const lower = (finding: Finding, by: number): Finding => (finding.line === null ? finding : { ...finding, line: finding.line + by })

/** A thing that the spec refuses, with the file that it stands in. */
export type SpecFinding = Finding & { file: string }

/** What the spec refuses in the keys of a folder's files. */
export interface SpecChecked {
  /** The files that were judged. */
  files: number
  /** The things that the spec refuses in them, all counted. */
  found: number
  /** The first of them, in the order of the files and of their lines: no more than are kept. */
  kept: SpecFinding[]
}

/**
 * What version 0.1 of the Open Factory Spec refuses in the keys of the files of a factory, as they were read.
 * A file that was not read is not judged. Nothing is opened, listed or followed here.
 */
export function specChecked(factory: Factory, limits: SpecFindingsLimits = SPEC_FINDINGS_LIMITS): SpecChecked {
  const files = judgedFiles(factory)
  const checked: SpecChecked = { files: files.length, found: 0, kept: [] }
  for (const { file, kind, settings } of files) {
    const schema = JUDGED_BY[kind]
    const linesAbove = AFTER_A_FENCE.has(kind) ? 1 : 0
    judge(settings ?? NO_KEYS, [{ file: schema, schema: SCHEMA_FILES[schema] }], [], SCHEMAS, (finding) => {
      checked.found += 1
      if (checked.kept.length < limits.kept) checked.kept.push({ ...lower(finding, linesAbove), file })
    })
  }
  return checked
}
