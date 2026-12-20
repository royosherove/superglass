import type { AddLayerOp, AddShapeOp, ConnectOp } from '../api/ops'
import { labelSigns } from '../import/labelSigns'
import { oneLine, withLineBreaks } from '../model/line'
import type { LinkRole } from '../model/types'
import { FACTORY_LIMITS } from '../model/validate'
import type { YamlMap, YamlValue } from '../yaml'
import { cutMarked } from './cut'
import { END, factOf, FIELDS, LAYERS, LEADS_TO, SENTENCES, STAGES_INSIDE } from './fields'
import type { Drawn, LayerName, Stays } from './fields'
import { FACTORY_FOLDER_LIMITS } from './limits'
import type { FactoryDrawingLimits } from './limits'
import { blueprintCounts, isForeman } from './model'
import type { Blueprint, Factory, Resource, Scope } from './model'
import { layOut } from './places'
import type { Standing } from './places'
import { byCodeUnit } from './tree'
import { mapOf, valueOf, wordOf } from './value'

/**
 * A factory folder (Open Factory Spec) as a drawing: the operations that make its shapes, on their layers, and
 * the lines between them. The files may be a stranger's. Of a file only a name and the short values that the
 * table names are drawn (fields.ts); every id is made here and no line has words; a prompt, a rubric, a
 * condition, a setup command and a skill's text stay in the folder and are counted. Where each shape stands
 * and how each line runs is said by places.ts.
 */

export type DrawOp = AddLayerOp | AddShapeOp | ConnectOp

export interface FactoryDrawing {
  /** The operations that make the drawing: the same for the same folder on any day. */
  ops: DrawOp[]
  shapes: number
  lines: number
  layers: number
  stays: Stays
  /** The lines that the files say and the drawing does not have: `inside` ends at a stage inside another stage, `missing` at something that is not in the folder. */
  linesLeft: LinesLeft
}

export interface LinesLeft {
  inside: number
  missing: number
}

/**
 * A word of a file as the drawing shows it: on one line, with no mark that a terminal obeys, none that turns a
 * line and no letter of no width (as a label of every file of another format), and cut: a name where it is longer than a path may be, a fact so that it is no longer than a fact may
 * be with the mark of its cut.
 */
export function wordDrawn(raw: string, as: 'name' | 'fact'): string {
  const line = oneLine(labelSigns(raw))
  return as === 'name' ? cutMarked(line, FACTORY_FOLDER_LIMITS.path) : cutMarked(line, FACTORY_LIMITS.factValue, FACTORY_LIMITS.factValue - 1)
}

/** The short values of a file that its shape shows: a text that stands on one line. A list, a mapping and a text of several lines are not drawn. */
function factsOf(kind: Drawn, settings: YamlMap | null | undefined): Record<string, string> {
  const facts: Record<string, string> = {}
  for (const { name, keys } of FIELDS[kind].facts.map(factOf)) {
    const written = wordOf(keys.reduce<YamlValue | undefined>((value, key) => valueOf(mapOf(value), key), settings ?? undefined))
    if (written === undefined || withLineBreaks(written).includes('\n')) continue
    const drawn = wordDrawn(written, 'fact')
    if (drawn !== '') facts[name] = drawn
  }
  return facts
}

const layerId = (name: LayerName): string => name.toLowerCase()

/** Where a line ends: the id of a shape, or why there is no such shape. */
type LineEnd = string | { left: keyof LinesLeft }
const INSIDE: LineEnd = { left: 'inside' }
const MISSING: LineEnd = { left: 'missing' }

/** The shapes and the lines as they are made, each with an id that says its kind and its number. */
class Draft {
  readonly shapes: Array<AddShapeOp & { id: string }> = []
  /** What places.ts asks of each shape, in the order of `shapes`. */
  readonly standing: Standing[] = []
  readonly lines: Array<ConnectOp & { id: string; from: string; to: string }> = []
  readonly linesLeft: LinesLeft = { inside: 0, missing: 0 }
  private readonly made = new Map<Drawn, number>()

  /** `name`: the name that the folder gives it; left out, the shape keeps the name of its kind. `own`: facts that are not values of its file. `under`: the shape that it stands under. */
  shape(kind: Drawn, name?: string, settings?: YamlMap | null, own: Record<string, string> = {}, under?: string): string {
    const count = (this.made.get(kind) ?? 0) + 1
    this.made.set(kind, count)
    const id = `${kind}-${count}`
    const label = name === undefined ? '' : wordDrawn(name, 'name')
    const facts = { ...factsOf(kind, settings), ...own }
    this.shapes.push({
      op: 'addShape',
      id,
      concept: FIELDS[kind].concept,
      layer: layerId(FIELDS[kind].layer),
      ...(label === '' ? {} : { label }),
      ...(Object.keys(facts).length === 0 ? {} : { factory: { facts } }),
    })
    this.standing.push({ id, layer: FIELDS[kind].layer, ...(under === undefined ? {} : { under }) })
    return id
  }

  /** `role`: what the line is, given only where the app would read it as something else by the shapes at its two ends. */
  line(from: string, to: LineEnd, role?: LinkRole): void {
    if (typeof to === 'string') this.lines.push({ op: 'connect', id: `line-${this.lines.length + 1}`, from, to, ...(role === undefined ? {} : { factory: { role } }) })
    else this.linesLeft[to.left] += 1
  }

  /** A shape for each, in the order of their names, and then `lines` for each; answers the id of each by its name. */
  each<One extends Resource>(kind: Drawn, all: readonly One[], lines?: (id: string, one: One) => void): Map<string, string> {
    const made = inOrder(all).map((one) => ({ one, id: this.shape(kind, one.name, one.settings) }))
    for (const { id, one } of made) lines?.(id, one)
    return new Map(made.map(({ one, id }) => [one.name, id]))
  }
}

const inOrder = <One extends { name: string }>(all: readonly One[]): One[] => [...all].sort((a, b) => byCodeUnit(a.name, b.name))

const endAt = (ids: ReadonlyMap<string, string>) => (name: string): LineEnd => ids.get(name) ?? MISSING

/** The names of the stages that stand inside the stages of a scope, at any depth. */
export function namesInside(scope: Scope, names = new Set<string>()): Set<string> {
  for (const stage of scope.stages) {
    for (const within of stage.inside?.stages ?? []) names.add(within.name)
    if (stage.inside !== undefined) namesInside(stage.inside, names)
  }
  return names
}

interface BlueprintDrawn {
  start: string
  /** Where a line to the stage of that name ends. */
  stage: (name: string) => LineEnd
}

/**
 * Start, the stages in the file's order, each with its gates, and End, with the lines between them and from
 * each stage to the worker that does it: its own, else the blueprint's, else the factory's one foreman.
 */
function drawBlueprint(draft: Draft, blueprint: Blueprint, worker: (name: string) => LineEnd, foreman: string | undefined): BlueprintDrawn {
  const start = draft.shape('start')
  const stages = new Map<string, string>()
  const gates = new Map<string, string[]>()
  for (const stage of blueprint.stages) {
    const id = draft.shape('stage', stage.name, null, stage.inside === undefined ? {} : { [STAGES_INSIDE]: String(blueprintCounts(stage.inside).stages) })
    stages.set(stage.name, id)
    gates.set(id, stage.gates.map((gate) => draft.shape('gate', gate.name, null, {}, id)))
  }
  const end = draft.shape('end')
  const inside = namesInside(blueprint)
  const stageAt = (name: string): LineEnd => (name === END ? end : (stages.get(name) ?? (inside.has(name) ? INSIDE : MISSING)))

  for (const way of blueprint.start) draft.line(start, stageAt(way.to))
  for (const stage of blueprint.stages) {
    const id = stages.get(stage.name)
    if (id === undefined) continue
    // A way on from a stage to itself is still a way on: by its ends alone it would read as a relation.
    for (const way of stage.to) draft.line(id, stageAt(way.to), stageAt(way.to) === id ? 'flow' : undefined)
    for (const gate of gates.get(id) ?? []) draft.line(id, gate)
    const does = stage.worker ?? blueprint.worker
    if (does !== undefined) draft.line(id, worker(does))
    else if (foreman !== undefined) draft.line(id, foreman)
  }
  return { start, stage: stageAt }
}

/** The names that a file gives under `keys`: one name, or a list of names. */
function namesAt(settings: YamlMap | null, keys: readonly string[]): string[] {
  return keys.flatMap((key) => {
    const value = valueOf(settings, key)
    return (value?.kind === 'list' ? value.items : [value]).flatMap((one) => wordOf(one) ?? [])
  })
}

/** Whether a file says something under a key: a key with nothing after it says nothing. */
function has(map: YamlMap | null | undefined, key: string): boolean {
  const value = valueOf(map, key)
  return value !== undefined && (value.kind !== 'text' || value.text !== '')
}

/** How many of the ways on that a `to` holds say when they are taken. */
function conditionsOf(to: YamlValue | undefined): number {
  const ways = to === undefined ? [] : to.kind === 'list' ? to.items : [to]
  return ways.filter((way) => has(mapOf(way), 'when')).length
}

function countSentences(map: YamlMap | null | undefined, stays: Stays): void {
  for (const [key, kind] of SENTENCES) if (has(map, key)) stays[kind] += 1
}

/** What the stages of a scope, their gates and their ways on say in sentences, the stages inside them too. */
function countScope(scope: YamlMap | undefined, stays: Stays): void {
  stays.conditions += conditionsOf(valueOf(mapOf(valueOf(scope, 'start')), 'to'))
  for (const { value } of mapOf(valueOf(scope, 'stages'))?.entries ?? []) {
    const stage = mapOf(value)
    countSentences(stage, stays)
    stays.conditions += conditionsOf(valueOf(stage, 'to'))
    for (const gate of mapOf(valueOf(stage, 'gates'))?.entries ?? []) countSentences(mapOf(gate.value), stays)
    countScope(stage, stays)
  }
}

function staysOf(factory: Factory): Stays {
  const stays: Stays = { prompts: 0, rubrics: 0, conditions: 0, inputsAndOutputs: 0, descriptions: 0, setupCommands: 0, skills: factory.skills.length }
  countScope(mapOf(valueOf(factory.settings, 'blueprint')), stays)
  const files: readonly Resource[] = [...factory.workers, ...factory.automations, ...factory.runners, ...factory.webhooks, ...factory.scorers, ...factory.benchmarks]
  stays.descriptions += [factory.settings, ...files.map((file) => file.settings)].filter((settings) => has(settings, 'description')).length
  stays.prompts += [...factory.workers, ...factory.automations].filter((file) => file.body.trim() !== '').length
  stays.rubrics += factory.scorers.filter((scorer) => scorer.body.trim() !== '').length
  for (const benchmark of factory.benchmarks) for (const task of benchmark.tasks) countSentences(task.settings, stays)
  for (const runner of factory.runners) {
    const commands = valueOf(runner.settings, 'setupCommands')
    stays.setupCommands += commands === undefined ? 0 : commands.kind === 'list' ? commands.items.length : 1
  }
  return stays
}

/** The drawing of a factory. It never throws, and it looks at nothing but what was read. */
export function drawFactory(factory: Factory, upTo?: FactoryDrawingLimits): FactoryDrawing {
  const draft = new Draft()
  const configuration = draft.shape('configuration', factory.name, factory.settings)
  const runner = endAt(draft.each('runner', factory.runners))
  /** A line to the runner that a file names, where it names one. */
  const runsOn = (from: string, settings: YamlMap | null | undefined, role?: LinkRole): void => {
    const named = wordOf(valueOf(settings, LEADS_TO.runner))
    if (named !== undefined) draft.line(from, runner(named), role)
  }
  // By its ends the line from the factory to a runner would read as a relation, and a worker's line to its skill as a call.
  runsOn(configuration, mapOf(valueOf(factory.settings, 'workerDefaults')), 'uses')

  const itsRunner = (id: string, one: Resource): void => runsOn(id, one.settings)
  const foremen = draft.each('foreman', factory.workers.filter(isForeman), itsRunner)
  const worker = endAt(new Map([...foremen, ...draft.each('worker', factory.workers.filter((one) => !isForeman(one)), itsRunner)]))
  const foreman = foremen.size === 1 ? [...foremen.values()][0] : undefined

  for (const skill of [...factory.skills].sort((a, b) => byCodeUnit(a.folder, b.folder))) {
    const [top, owner, , name] = skill.folder.split('/')
    const of = top === 'workers' ? worker(owner) : undefined
    const id = draft.shape('skill', top === 'workers' ? name : owner, null, {}, typeof of === 'string' ? of : undefined)
    if (typeof of === 'string') draft.line(of, id, 'uses')
    else if (of !== undefined) draft.linesLeft.missing += 1
  }

  const blueprint = factory.blueprint === undefined ? undefined : drawBlueprint(draft, factory.blueprint, worker, foreman)
  const stage = blueprint?.stage ?? (() => MISSING)

  draft.each('automation', factory.automations, (id, automation) => {
    const startsWorker = wordOf(valueOf(automation.settings, LEADS_TO.starts.worker))
    const startsStage = wordOf(valueOf(automation.settings, LEADS_TO.starts.stage))
    if (startsWorker !== undefined) draft.line(id, worker(startsWorker))
    if (startsStage !== undefined) draft.line(id, stage(startsStage))
    const begins = blueprint?.start ?? foreman
    if (startsWorker === undefined && startsStage === undefined && begins !== undefined) draft.line(id, begins)
    runsOn(id, automation.settings)
  })
  draft.each('webhook', factory.webhooks)

  const judges = (id: string, { settings }: Resource): void => {
    for (const judged of namesAt(settings, LEADS_TO.judges.workers)) draft.line(id, worker(judged))
    for (const judged of namesAt(settings, LEADS_TO.judges.stages)) draft.line(id, stage(judged))
  }
  draft.each('scorer', factory.scorers, judges)
  draft.each('benchmark', factory.benchmarks, judges)

  // From the top down: a new layer is laid above those that stand.
  const layers = [...LAYERS].reverse().filter((name) => draft.shapes.some((shape) => shape.layer === layerId(name)))
  // A folder past the bounds a caller names is refused by its counts: its places are not worked out.
  const past = upTo !== undefined && (draft.shapes.length > upTo.shapes || draft.lines.length > upTo.lines)
  const { places, ways } = past ? { places: new Map<string, never>(), ways: new Map<string, never>() } : layOut(draft.standing, draft.lines)
  return {
    ops: [
      ...layers.map((name): AddLayerOp => ({ op: 'addLayer', id: layerId(name), name })),
      ...draft.shapes.map((shape): AddShapeOp => ({ ...shape, position: places.get(shape.id) })),
      ...draft.lines.map((line): ConnectOp => ({ ...line, ...ways.get(line.id) })),
    ],
    shapes: draft.shapes.length,
    lines: draft.lines.length,
    layers: layers.length,
    stays: staysOf(factory),
    linesLeft: draft.linesLeft,
  }
}
