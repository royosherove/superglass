import { BLUEPRINT, END, NAMED_IN, SPAWNABLE_BY, SUITE_TASKS } from './fields'
import type { Named } from './fields'
import { SPEC_FINDINGS_LIMITS } from './limits'
import type { SpecFindingsLimits } from './limits'
import { isForeman } from './model'
import type { Blueprint, Factory, Scope, Stage } from './model'
import { FACTORY_FILE, placeOf } from './tree'
import type { FactoryHolds } from './tree'
import { namesAt, scopesOf } from './undraw'
import { mapOf, valueOf } from './value'
import type { YamlMap } from '../yaml'

/**
 * What the Open Factory Spec asks of a factory folder that no schema says, because it takes more than the keys
 * of one file to see: a worker, a runner, a stage or a task that a file names and the folder does not have, a
 * transition to no stage, an end that the start cannot reach, a scorer with no rubric, a task file that its
 * suite does not list, and two things that stand where the spec asks for none: the key spawnableBy beside a
 * blueprint, and a worker of the blueprint that is not the foreman. One function a rule. Pure: it is handed
 * what was read, and which kinds of file were not all read. Nothing is opened, listed or followed here.
 */

/** One thing that the folder lacks. `line` is the file's own; null where the thing is of the whole file. */
export type AcrossFinding =
  | { kind: 'workerNotThere' | 'runnerNotThere' | 'wayOnToNoStage' | 'blueprintWorkerNotForeman' | 'stageNotThere' | 'stageWithNoBlueprint' | 'taskNotThere' | 'taskListedTwice'; file: string; line: number; /** The name that the file says. */ name: string }
  | { kind: 'endNotReached'; file: string; line: number | null; /** The stage whose inner stages they are; none for the blueprint itself. */ stage?: string }
  | { kind: 'spawnableByWithBlueprint'; file: string; line: number }
  | { kind: 'noRubric' | 'taskNotListed'; file: string; line: null }

/** What a folder lacks, across its files. */
export interface AcrossFiles {
  /** The things, all counted. */
  found: number
  /** The first of them, in the order of the files and of their lines: no more than are kept. */
  kept: AcrossFinding[]
}

/**
 * What was not read of a folder. A thing that was not read is never said to be missing: where a worker's, a
 * runner's or a task's file may be among those that could not be read or that the person left out, the rule
 * that asks for one is silent; and where a door passed a name over for its dot, the rule is silent on the one
 * thing whose place that name takes.
 */
export interface NotRead {
  /** The kinds of which not every file was read. */
  notWhole: ReadonlyArray<keyof FactoryHolds>
  /** The paths that the person left out. */
  leftOut: readonly string[]
  /** The paths of the names that a door passed over because they begin with a dot. */
  passedForADot?: readonly string[]
}

/** The names of the things at whose place a door passed something over, and did not look at what stands there. */
interface PassedOver {
  workers: ReadonlySet<string>
  runners: ReadonlySet<string>
  /** The tasks of each suite, by the name of the suite. */
  tasks: ReadonlyMap<string, ReadonlySet<string>>
}

/**
 * What these paths stand in the place of: `workers/<name>` in that of the worker, whatever stands there, and
 * the file of a runner or of a task in that of the runner, or of the task of that one suite. A path at any
 * other place stands for nothing. The paths are walked once.
 */
function passedOver(paths: readonly string[] = []): PassedOver {
  const workers = new Set<string>()
  const runners = new Set<string>()
  const tasks = new Map<string, Set<string>>()
  for (const path of paths) {
    const [top, name, ...deeper] = path.split('/')
    const place = placeOf(path)
    if (top === 'workers' && name !== undefined && deeper.length === 0) workers.add(name)
    else if (place?.kind === 'runner') runners.add(place.name)
    else if (place?.kind === 'task') tasks.set(place.benchmark, (tasks.get(place.benchmark) ?? new Set<string>()).add(place.name))
  }
  return { workers, runners, tasks }
}

const missesSome = (kind: 'worker' | 'runner', { notWhole, leftOut }: NotRead): boolean => notWhole.includes(`${kind}s`) || leftOut.some((path) => placeOf(path)?.kind === kind)

/** Whether a task file of this suite may be among what was not read. */
function missesATaskOf(suite: string, { notWhole, leftOut }: NotRead): boolean {
  if (notWhole.includes('benchmarks')) return true
  return leftOut.some((path) => {
    const place = placeOf(path)
    return place?.kind === 'task' && place.benchmark === suite
  })
}

/** The settings of a worker, an automation and a scorer begin on the file's second line, after the line of three dashes. */
const LINES_ABOVE_SETTINGS = 1

/** The names that a file's settings say at these places of the table, each with its line. */
const namedAt = (settings: YamlMap | null | undefined, places: readonly string[]): Array<{ says: string; line: number }> => places.flatMap((keys) => namesAt(settings ?? undefined, keys.split('.'), []))

/** A name that a file says, with the line of that file. */
interface NamedHere {
  file: string
  says: string
  line: number
}

/** The names that factory.yaml says at these places. */
const namedInFactory = (factory: Factory, places: readonly string[]): NamedHere[] => namedAt(factory.settings, places).map(({ says, line }) => ({ file: FACTORY_FILE, says, line }))

/** The kinds of file beside factory.yaml whose settings name things, in the order of the files. */
const NAMING = ['worker', 'automation', 'scorer', 'benchmark'] as const

/** The things of one kind that the files of these kinds name, at every place of the table. A suite is settings alone; the others begin with the line of three dashes. */
const namedBeside = (factory: Factory, named: Named, kinds: ReadonlyArray<(typeof NAMING)[number]> = NAMING): NamedHere[] =>
  kinds.flatMap((kind) => factory[`${kind}s`].flatMap(({ file, settings }) => namedAt(settings, NAMED_IN[kind][named]).map(({ says, line }) => ({ file, says, line: line + (kind === 'benchmark' ? 0 : LINES_ABOVE_SETTINGS) }))))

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

/**
 * (1) A worker that is named and not there: the worker of the blueprint and of each stage, and the workers that
 * a list spawnableBy, an automation, a scorer and a benchmark name, where the folder has no worker of that name.
 * Beside a blueprint the names of spawnableBy are not judged: the key itself is said, by (6). Nothing is said
 * of a name in `passed`: something stands at its place that was not looked at.
 */
function workersNotThere(factory: Factory, passed: ReadonlySet<string>): AcrossFinding[] {
  const workers = new Set(factory.workers.map((worker) => worker.name))
  const named = [
    ...namedInFactory(factory, NAMED_IN.factory.worker),
    ...scopesOf(mapOf(valueOf(factory.settings, BLUEPRINT)), []).flatMap(({ scope }) => namedAt(scope, NAMED_IN.scope.worker).map(({ says, line }) => ({ file: FACTORY_FILE, says, line }))),
    ...namedBeside(factory, 'worker', factory.blueprint === undefined ? NAMING : NAMING.filter((kind) => kind !== 'worker')),
  ]
  return named.filter(({ says }) => !workers.has(says) && !passed.has(says)).map(({ file, says, line }) => ({ kind: 'workerNotThere', file, line, name: says }))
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

/** (4) A runner that is named and has no file: every place of the table that names a runner, where the folder has no runner of that name and none in `passed`, whose file was not looked at. */
function runnersNotThere(factory: Factory, passed: ReadonlySet<string>): AcrossFinding[] {
  const runners = new Set(factory.runners.map((runner) => runner.name))
  return [...namedInFactory(factory, NAMED_IN.factory.runner), ...namedBeside(factory, 'runner')].filter(({ says }) => !runners.has(says) && !passed.has(says)).map(({ file, says, line }): AcrossFinding => ({ kind: 'runnerNotThere', file, line, name: says }))
}

/** (5) A scorer with no rubric: its text after its settings is empty, or blanks alone. */
const scorersWithNoRubric = (factory: Factory): AcrossFinding[] => factory.scorers.filter((scorer) => scorer.body.trim() === '').map(({ file }) => ({ kind: 'noRubric', file, line: null }))

/** (6) The key spawnableBy in the file of a worker, beside a blueprint: once a file, on the line of the key, whatever it holds. */
function spawnableByBesideABlueprint(factory: Factory): AcrossFinding[] {
  return factory.workers.flatMap(({ file, settings }): AcrossFinding[] => {
    const key = settings?.entries.find((entry) => entry.key === SPAWNABLE_BY)
    return key === undefined ? [] : [{ kind: 'spawnableByWithBlueprint', file, line: key.line + LINES_ABOVE_SETTINGS }]
  })
}

/** (7) The worker of the blueprint that is a worker of the folder and not the foreman. One that is not there is said by (1). */
function blueprintWorkersNotForeman(factory: Factory): AcrossFinding[] {
  const workers = new Map(factory.workers.map((worker) => [worker.name, worker]))
  return namedInFactory(factory, NAMED_IN.factory.worker).flatMap(({ file, says, line }): AcrossFinding[] => {
    const worker = workers.get(says)
    return worker === undefined || isForeman(worker) ? [] : [{ kind: 'blueprintWorkerNotForeman', file, line, name: says }]
  })
}

/** (8) A stage that an automation, a scorer or a benchmark names: one that the blueprint has at no depth, and any stage where factory.yaml has no blueprint. */
function stagesNotThere(factory: Factory): AcrossFinding[] {
  const stages = factory.blueprint === undefined ? undefined : new Set(scopesWithin(factory.blueprint).flatMap(({ scope }) => scope.stages.map((stage) => stage.name)))
  return namedBeside(factory, 'stage').flatMap(({ file, says, line }): AcrossFinding[] => {
    if (stages === undefined) return [{ kind: 'stageWithNoBlueprint', file, line, name: says }]
    return stages.has(says) ? [] : [{ kind: 'stageNotThere', file, line, name: says }]
  })
}

/**
 * (9) The tasks of each suite: a task of its list that has no file, a task that the list names again (at each
 * naming after the first), and a task file that the list does not name, at its own file. A task in `passed`
 * for its suite is not said to have no file: its file was not looked at.
 */
function tasksOutOfStep(factory: Factory, notRead: NotRead, passed: PassedOver['tasks']): AcrossFinding[] {
  return factory.benchmarks.flatMap((suite): AcrossFinding[] => {
    const files = new Set(suite.tasks.map((task) => task.name))
    const mayMiss = missesATaskOf(suite.name, notRead)
    const notLookedAt = passed.get(suite.name)
    const listed = new Set<string>()
    const ofTheList = namedAt(suite.settings, [SUITE_TASKS]).flatMap(({ says, line }): AcrossFinding[] => {
      if (listed.has(says)) return [{ kind: 'taskListedTwice', file: suite.file, line, name: says }]
      listed.add(says)
      return mayMiss || files.has(says) || notLookedAt?.has(says) === true ? [] : [{ kind: 'taskNotThere', file: suite.file, line, name: says }]
    })
    return [...ofTheList, ...suite.tasks.filter((task) => !listed.has(task.name)).map(({ file }): AcrossFinding => ({ kind: 'taskNotListed', file, line: null }))]
  })
}

/**
 * What the folder lacks across its files, in the order of the files (factory.yaml, then the workers, the
 * automations, the scorers and the benchmarks, each suite with its task files after it) and of their lines, a
 * thing of a whole file first: the same for the same folder on any day. All are counted and the first are kept.
 */
export function acrossFiles(factory: Factory, notRead: NotRead, limits: SpecFindingsLimits = SPEC_FINDINGS_LIMITS): AcrossFiles {
  const blueprintLine = factory.settings?.entries.find((entry) => entry.key === BLUEPRINT)?.line ?? null
  const passed = passedOver(notRead.passedForADot)
  const all = [
    ...(missesSome('worker', notRead) ? [] : workersNotThere(factory, passed.workers)),
    ...(factory.blueprint === undefined ? [] : [...waysOnToNoStage(factory.blueprint), ...endsNotReached(factory.blueprint, blueprintLine)]),
    ...(missesSome('runner', notRead) ? [] : runnersNotThere(factory, passed.runners)),
    ...scorersWithNoRubric(factory),
    ...(factory.blueprint === undefined ? [] : spawnableByBesideABlueprint(factory)),
    ...blueprintWorkersNotForeman(factory),
    ...stagesNotThere(factory),
    ...tasksOutOfStep(factory, notRead, passed.tasks),
  ]
  const besideFactory = [...[factory.workers, factory.automations, factory.scorers].flatMap((kind) => kind.map((one) => one.file)), ...factory.benchmarks.flatMap((suite) => [suite.file, ...suite.tasks.map((task) => task.file)])]
  const fileOrder = new Map([FACTORY_FILE, ...besideFactory].map((file, nth) => [file, nth]))
  const inOrder = all.map((finding) => ({ finding, file: fileOrder.get(finding.file) ?? 0, line: finding.line ?? 0 })).sort((a, b) => a.file - b.file || a.line - b.line)
  return { found: all.length, kept: inOrder.slice(0, limits.kept).map(({ finding }) => finding) }
}
