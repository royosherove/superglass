import { BLUEPRINT, END, NAMED_IN } from './fields'
import { SPEC_FINDINGS_LIMITS } from './limits'
import type { SpecFindingsLimits } from './limits'
import type { Blueprint, Factory, Scope, Stage } from './model'
import { FACTORY_FILE, placeOf } from './tree'
import type { FactoryHolds } from './tree'
import { namesAt, scopesOf } from './undraw'
import { mapOf, valueOf } from './value'
import type { YamlMap } from '../yaml'

/**
 * What the Open Factory Spec asks of a factory folder that no schema says, because it takes more than the keys
 * of one file to see: a worker or a runner that a file names and the folder does not have, a transition to no
 * stage, an end that the start cannot reach, a scorer with no rubric. One function a rule. Pure: it is handed
 * what was read, and which kinds of file were not all read. Nothing is opened, listed or followed here.
 */

/** One thing that the folder lacks. `line` is the file's own; null where the thing is of the whole file. */
export type AcrossFinding =
  | { kind: 'workerNotThere' | 'runnerNotThere' | 'wayOnToNoStage'; file: string; line: number; /** The name that the file says. */ name: string }
  | { kind: 'endNotReached'; file: string; line: number | null; /** The stage whose inner stages they are; none for the blueprint itself. */ stage?: string }
  | { kind: 'noRubric'; file: string; line: null }

/** What a folder lacks, across its files. */
export interface AcrossFiles {
  /** The things, all counted. */
  found: number
  /** The first of them, in the order of the files and of their lines: no more than are kept. */
  kept: AcrossFinding[]
}

/**
 * What was not read of a folder. A thing that was not read is never said to be missing: where a worker's or a
 * runner's file may be among these, the rule that asks for one is silent.
 */
export interface NotRead {
  /** The kinds of which not every file was read. */
  notWhole: ReadonlyArray<keyof FactoryHolds>
  /** The paths that the person left out. */
  leftOut: readonly string[]
}

const missesSome = (kind: 'worker' | 'runner', { notWhole, leftOut }: NotRead): boolean => notWhole.includes(`${kind}s`) || leftOut.some((path) => placeOf(path)?.kind === kind)

/** The settings of a worker, an automation and a scorer begin on the file's second line, after the line of three dashes. */
const LINES_ABOVE_SETTINGS = 1

/** The names that a file's settings say at these places of the table, each with its line. */
const namedAt = (settings: YamlMap | null | undefined, places: readonly string[]): Array<{ says: string; line: number }> => places.flatMap((keys) => namesAt(settings ?? undefined, keys.split('.'), []))

/** The blueprint and each stage that holds stages, at any depth: each a scope of its own, with the stage that holds it. */
function scopesWithin(blueprint: Blueprint): Array<{ scope: Scope; holder?: Stage }> {
  const all: Array<{ scope: Scope; holder?: Stage }> = [{ scope: blueprint }]
  for (let nth = 0; nth < all.length; nth += 1) {
    for (const stage of all[nth].scope.stages) if (stage.inside !== undefined) all.push({ scope: stage.inside, holder: stage })
  }
  return all
}

/** Whether a walk from the start along the transitions comes to the end. Each stage is visited once, however the transitions turn. */
export function endReached(scope: Scope): boolean {
  const stages = new Map(scope.stages.map((stage) => [stage.name, stage]))
  const visited = new Set<string>()
  const ahead = [scope.start]
  for (let ways = ahead.pop(); ways !== undefined; ways = ahead.pop()) {
    for (const { to } of ways) {
      if (to === END) return true
      const stage = stages.get(to)
      if (stage === undefined || visited.has(to)) continue
      visited.add(to)
      ahead.push(stage.to)
    }
  }
  return false
}

/** (1) A worker that is named and not there: the worker of the blueprint and of each stage, where the folder has no worker of that name. */
function workersNotThere(factory: Factory): AcrossFinding[] {
  const workers = new Set(factory.workers.map((worker) => worker.name))
  const named = [
    ...namedAt(factory.settings, NAMED_IN.factory.worker),
    ...scopesOf(mapOf(valueOf(factory.settings, BLUEPRINT)), []).flatMap(({ scope }) => namedAt(scope, NAMED_IN.scope.worker)),
  ]
  return named.filter(({ says }) => !workers.has(says)).map(({ says, line }) => ({ kind: 'workerNotThere', file: FACTORY_FILE, line, name: says }))
}

/** (2) A transition to no stage: one of the start or of a stage that names no stage of its own scope and is not the end. */
function waysOnToNoStage(blueprint: Blueprint): AcrossFinding[] {
  return scopesWithin(blueprint).flatMap(({ scope }) => {
    const stages = new Set(scope.stages.map((stage) => stage.name))
    return [scope.start, ...scope.stages.map((stage) => stage.to)].flatMap((ways) => ways.filter(({ to }) => to !== END && !stages.has(to)).map(({ to, line }): AcrossFinding => ({ kind: 'wayOnToNoStage', file: FACTORY_FILE, line, name: to })))
  })
}

/** (3) An end that the start cannot reach: in the blueprint and in each stage that holds stages, once a scope. `line`: where factory.yaml has its blueprint. */
function endsNotReached(blueprint: Blueprint, line: number | null): AcrossFinding[] {
  return scopesWithin(blueprint)
    .filter(({ scope }) => !endReached(scope))
    .map(({ holder }): AcrossFinding => ({ kind: 'endNotReached', file: FACTORY_FILE, ...(holder === undefined ? { line } : { line: holder.line, stage: holder.name }) }))
}

/** (4) A runner that is named and has no file: every place of the table that names a runner, where the folder has no runner of that name. */
function runnersNotThere(factory: Factory): AcrossFinding[] {
  const runners = new Set(factory.runners.map((runner) => runner.name))
  const fenced = (kind: 'worker' | 'automation' | 'scorer') => factory[`${kind}s`].map(({ file, settings }) => ({ file, settings, places: NAMED_IN[kind].runner, above: LINES_ABOVE_SETTINGS }))
  const files = [
    { file: FACTORY_FILE, settings: factory.settings, places: NAMED_IN.factory.runner, above: 0 },
    ...fenced('worker'),
    ...fenced('automation'),
    ...fenced('scorer'),
    ...factory.benchmarks.map(({ file, settings }) => ({ file, settings, places: NAMED_IN.benchmark.runner, above: 0 })),
  ]
  return files.flatMap(({ file, settings, places, above }) => namedAt(settings, places).filter(({ says }) => !runners.has(says)).map(({ says, line }): AcrossFinding => ({ kind: 'runnerNotThere', file, line: line + above, name: says })))
}

/** (5) A scorer with no rubric: its text after its settings is empty, or blanks alone. */
const scorersWithNoRubric = (factory: Factory): AcrossFinding[] => factory.scorers.filter((scorer) => scorer.body.trim() === '').map(({ file }) => ({ kind: 'noRubric', file, line: null }))

/**
 * What the folder lacks across its files, in the order of the files (factory.yaml, then the workers, the
 * automations, the scorers and the benchmarks) and of their lines, a thing of a whole file first: the same for
 * the same folder on any day. All are counted and the first are kept.
 */
export function acrossFiles(factory: Factory, notRead: NotRead, limits: SpecFindingsLimits = SPEC_FINDINGS_LIMITS): AcrossFiles {
  const blueprintLine = factory.settings?.entries.find((entry) => entry.key === BLUEPRINT)?.line ?? null
  const all = [
    ...(missesSome('worker', notRead) ? [] : workersNotThere(factory)),
    ...(factory.blueprint === undefined ? [] : [...waysOnToNoStage(factory.blueprint), ...endsNotReached(factory.blueprint, blueprintLine)]),
    ...(missesSome('runner', notRead) ? [] : runnersNotThere(factory)),
    ...scorersWithNoRubric(factory),
  ]
  const fileOrder = new Map([FACTORY_FILE, ...[factory.workers, factory.automations, factory.scorers, factory.benchmarks].flatMap((kind) => kind.map((one) => one.file))].map((file, nth) => [file, nth]))
  const inOrder = all.map((finding) => ({ finding, file: fileOrder.get(finding.file) ?? 0, line: finding.line ?? 0 })).sort((a, b) => a.file - b.file || a.line - b.line)
  return { found: all.length, kept: inOrder.slice(0, limits.kept).map(({ finding }) => finding) }
}
