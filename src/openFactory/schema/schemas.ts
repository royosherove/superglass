import type { Schema, Schemas } from './check'
import automation from './spec-0.1/automation.schema.json'
import benchmarkSuite from './spec-0.1/benchmark-suite.schema.json'
import benchmarkTask from './spec-0.1/benchmark-task.schema.json'
import common from './spec-0.1/common.schema.json'
import factory from './spec-0.1/factory.schema.json'
import runner from './spec-0.1/runner.schema.json'
import scorer from './spec-0.1/scorer.schema.json'
import webhook from './spec-0.1/webhook.schema.json'
import worker from './spec-0.1/worker.schema.json'

/** The spec whose schemas are copied into spec-0.1, as a sentence names it, and the version that they are of. */
export const SPEC = { name: 'Open Factory Spec', version: '0.1' } as const

/** The nine schemas of the spec as their makers wrote them, each by the name of its file: a `$ref` names a file so. */
export const SCHEMA_FILES = {
  'automation.schema.json': automation,
  'benchmark-suite.schema.json': benchmarkSuite,
  'benchmark-task.schema.json': benchmarkTask,
  'common.schema.json': common,
  'factory.schema.json': factory,
  'runner.schema.json': runner,
  'scorer.schema.json': scorer,
  'webhook.schema.json': webhook,
  'worker.schema.json': worker,
} satisfies Record<string, Schema>

export type SchemaFile = keyof typeof SCHEMA_FILES

export const SCHEMAS: Schemas = new Map(Object.entries(SCHEMA_FILES))
