import type { YamlMap, YamlRefused } from '../yaml'

/**
 * What the files of a factory folder (Open Factory Spec) say, held as it was written. Nothing here judges: a key
 * that the spec does not know, a missing key and a value of another kind are held as they stand, and a value
 * that is not of the form that a count needs counts as nothing.
 */

/** A file as it was opened: its bytes are the folder's. */
export interface OpenedFile {
  /** Its path from the folder's top, with "/" between its parts. */
  path: string
  bytes: Uint8Array
  /** Set where the file may be run as a program. */
  program?: true
}

/** One way on from the start or from a stage: the stage that it leads to, and when it is taken where the file says so. */
export interface Transition {
  to: string
  when?: string
  line: number
}

export interface Gate {
  name: string
  line: number
}

export interface Stage {
  name: string
  line: number
  worker?: string
  gates: Gate[]
  to: Transition[]
  /** The stages that stand inside this one. */
  inside?: Scope
}

/** The stages of a blueprint, or those inside a stage, in the file's order, and where the work begins. */
export interface Scope {
  start: Transition[]
  stages: Stage[]
}

export interface Blueprint extends Scope {
  /** The worker that the blueprint names for itself. */
  worker?: string
}

/** A resource that is one file of YAML: a runner, a webhook, a benchmark's suite or one of its tasks. */
export interface Resource {
  /** The name of its file without the ending, or of its folder. */
  name: string
  file: string
  /** What the file holds; null where it holds nothing. */
  settings: YamlMap | null
}

/** A resource that is settings and a text: a worker with its prompt, an automation with its prompt, a scorer with its rubric. */
export interface Written extends Resource {
  /** The text after the settings, as it stands; the whole file where it begins with no settings. */
  body: string
}

export interface Worker extends Written {
  /** Its `workerRole`, as written. */
  role?: string
}

export interface Benchmark extends Resource {
  tasks: Resource[]
}

/** A skill by its folder, with the paths of its files: they are held as bytes and never read. */
export interface Skill {
  folder: string
  files: string[]
}

/**
 * Why a file is not read: it is not text; its settings begin and never end; its YAML is refused (the line is the
 * file's own); or it holds something other than keys with their values.
 */
export type FileRefused =
  | { refused: 'notText' | 'noClosingFence'; file: string }
  | { refused: 'yaml'; file: string; why: YamlRefused }
  | { refused: 'noMapping'; file: string; line: number }

export interface Factory {
  /** Every file as it was opened, factory.yaml first. */
  files: readonly OpenedFile[]
  /** The files that could not be read, by path: the factory is held without them. */
  unread: FileRefused[]
  /** factory.yaml as it was read; null where it holds nothing. */
  settings: YamlMap | null
  /** The factory's `name` and `schemaVersion`, as written. */
  name?: string
  schemaVersion?: string
  blueprint?: Blueprint
  workers: Worker[]
  automations: Written[]
  runners: Resource[]
  webhooks: Resource[]
  scorers: Written[]
  benchmarks: Benchmark[]
  skills: Skill[]
  /** The paths of the files under `stages`: the prompts that a stage may name. */
  stageFiles: string[]
}

/** A worker is the foreman where its role says so, in whatever letters. */
export const isForeman = (worker: Worker): boolean => worker.role?.toLowerCase() === 'foreman'

/** How much a blueprint holds, the stages inside other stages counted too. */
export interface BlueprintCounts {
  stages: number
  /** Those of them that stand inside another stage. */
  stagesInside: number
  gates: number
  transitions: number
}

function countsOf(scope: Scope, inside: boolean): BlueprintCounts {
  const counts: BlueprintCounts = { stages: scope.stages.length, stagesInside: inside ? scope.stages.length : 0, gates: 0, transitions: scope.start.length }
  for (const stage of scope.stages) {
    const deeper = stage.inside === undefined ? undefined : countsOf(stage.inside, true)
    counts.stages += deeper?.stages ?? 0
    counts.stagesInside += deeper?.stagesInside ?? 0
    counts.gates += stage.gates.length + (deeper?.gates ?? 0)
    counts.transitions += stage.to.length + (deeper?.transitions ?? 0)
  }
  return counts
}

export const blueprintCounts = (blueprint: Blueprint): BlueprintCounts => countsOf(blueprint, false)
