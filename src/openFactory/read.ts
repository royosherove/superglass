import { readYaml } from '../yaml'
import type { YamlMap, YamlValue } from '../yaml'
import { splitFrontMatter } from './frontMatter'
import type { Benchmark, Blueprint, Factory, FileRefused, OpenedFile, Resource, Scope, Stage, Transition, Worker, Written } from './model'
import { byCodeUnit, FACTORY_FILE, placeOf } from './tree'
import type { Place } from './tree'

/**
 * The files of a factory folder (Open Factory Spec), read: the YAML files and the settings at the top of
 * worker.md, automation.md and scorer.md through the app's own reader of YAML, every other file held as its
 * bytes. The files may be a stranger's: nothing in them is run, fetched or followed, and a path that a file
 * names is a word like any other.
 */

/** How the reading of one file ends early: it is caught where the reading of that file began. */
class Refusal extends Error {
  readonly refused: FileRefused
  constructor(refused: FileRefused) {
    super(refused.refused)
    this.refused = refused
  }
}

/** A byte order mark stays in the text: whoever reads the text passes over one at its head, and a second one is a letter. */
const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })

function textOf(file: OpenedFile): string {
  try {
    return decoder.decode(file.bytes)
  } catch {
    throw new Refusal({ refused: 'notText', file: file.path })
  }
}

/** The keys and values of a YAML text, null where it holds nothing. `firstLine`: the line of the file on which the text begins. */
function mappingOf(text: string, file: string, firstLine = 1): YamlMap | null {
  const answer = readYaml(text)
  if ('refused' in answer) throw new Refusal({ refused: 'yaml', file, why: { ...answer, line: answer.line + firstLine - 1 } })
  if (answer.value === null) return null
  if (answer.value.kind !== 'map') throw new Refusal({ refused: 'noMapping', file, line: answer.value.line + firstLine - 1 })
  return answer.value
}

const valueOf = (map: YamlMap | null | undefined, key: string): YamlValue | undefined => map?.entries.find((entry) => entry.key === key)?.value
const mapOf = (value: YamlValue | undefined): YamlMap | undefined => (value?.kind === 'map' ? value : undefined)
/** A value as a word: a text that is not empty. */
const wordOf = (value: YamlValue | undefined): string | undefined => (value?.kind === 'text' && value.text !== '' ? value.text : undefined)

/** One way on, as an entry of `to` writes it: the stage's name alone, or `stage` with `when`. */
function transitionOf(value: YamlValue): Transition[] {
  const to = wordOf(value.kind === 'map' ? valueOf(value, 'stage') : value)
  if (to === undefined) return []
  const when = value.kind === 'map' ? wordOf(valueOf(value, 'when')) : undefined
  return [{ to, line: value.line, ...(when === undefined ? {} : { when }) }]
}

/** The ways on that a `to` holds: one, or a list of them. */
const transitionsOf = (to: YamlValue | undefined): Transition[] => (to === undefined ? [] : to.kind === 'list' ? to.items.flatMap(transitionOf) : transitionOf(to))

function scopeOf(map: YamlMap): Scope {
  const stages = mapOf(valueOf(map, 'stages'))?.entries ?? []
  return {
    start: transitionsOf(valueOf(mapOf(valueOf(map, 'start')), 'to')),
    stages: stages.map(({ key, line, value }): Stage => {
      const stage = mapOf(value)
      const worker = wordOf(valueOf(stage, 'worker'))
      const holdsStages = stage !== undefined && (valueOf(stage, 'stages') !== undefined || valueOf(stage, 'start') !== undefined)
      return {
        name: key,
        line,
        ...(worker === undefined ? {} : { worker }),
        gates: (mapOf(valueOf(stage, 'gates'))?.entries ?? []).map((gate) => ({ name: gate.key, line: gate.line })),
        to: transitionsOf(valueOf(stage, 'to')),
        ...(holdsStages ? { inside: scopeOf(stage) } : {}),
      }
    }),
  }
}

function blueprintOf(settings: YamlMap | null): Blueprint | undefined {
  const blueprint = mapOf(valueOf(settings, 'blueprint'))
  if (blueprint === undefined) return undefined
  const worker = wordOf(valueOf(blueprint, 'worker'))
  return { ...scopeOf(blueprint), ...(worker === undefined ? {} : { worker }) }
}

/** A file of settings and a text. One that begins with no line of three dashes has no settings: it is its text alone. */
function writtenOf(file: OpenedFile, name: string): Written {
  const text = textOf(file)
  const parts = splitFrontMatter(text)
  if (parts === 'noClosingFence') throw new Refusal({ refused: 'noClosingFence', file: file.path })
  if (parts === 'noOpeningFence') return { name, file: file.path, settings: null, body: text }
  return { name, file: file.path, settings: mappingOf(parts.settings, file.path, 2), body: parts.body }
}

const resourceOf = (file: OpenedFile, name: string): Resource => ({ name, file: file.path, settings: mappingOf(textOf(file), file.path) })

function workerOf(file: OpenedFile, name: string): Worker {
  const written = writtenOf(file, name)
  const role = wordOf(valueOf(written.settings, 'workerRole'))
  return { ...written, ...(role === undefined ? {} : { role }) }
}

/** Holds what one file says in `factory`; a file that cannot be read is kept among those that were left, with its reason. */
function hold(factory: Factory, file: OpenedFile, place: Exclude<Place, { kind: 'factory' | 'task' }>): void {
  if (place.kind === 'stageFile') factory.stageFiles.push(file.path)
  else if (place.kind === 'skill') {
    const skill = factory.skills.find((one) => one.folder === place.folder)
    if (skill === undefined) factory.skills.push({ folder: place.folder, files: [file.path] })
    else skill.files.push(file.path)
  } else if (place.kind === 'worker') factory.workers.push(workerOf(file, place.name))
  else if (place.kind === 'automation') factory.automations.push(writtenOf(file, place.name))
  else if (place.kind === 'scorer') factory.scorers.push(writtenOf(file, place.name))
  else if (place.kind === 'benchmark') factory.benchmarks.push({ ...resourceOf(file, place.name), tasks: [] })
  else if (place.kind === 'runner') factory.runners.push(resourceOf(file, place.name))
  else factory.webhooks.push(resourceOf(file, place.name))
}

/**
 * The files as a factory: `files` are those that were opened, factory.yaml among them. It never throws. Where
 * factory.yaml cannot be read, nothing is: the refusal names it. Any other file that cannot be read is left, and
 * the factory is held without it.
 */
export function readFactory(files: readonly OpenedFile[]): Factory | FileRefused {
  try {
    const factoryFile = files.find((file) => file.path === FACTORY_FILE)
    const settings = factoryFile === undefined ? null : mappingOf(textOf(factoryFile), FACTORY_FILE)
    const name = wordOf(valueOf(settings, 'name'))
    const schemaVersion = wordOf(valueOf(settings, 'schemaVersion'))
    const blueprint = blueprintOf(settings)
    const factory: Factory = {
      files,
      unread: [],
      settings,
      ...(name === undefined ? {} : { name }),
      ...(schemaVersion === undefined ? {} : { schemaVersion }),
      ...(blueprint === undefined ? {} : { blueprint }),
      workers: [],
      automations: [],
      runners: [],
      webhooks: [],
      scorers: [],
      benchmarks: [],
      skills: [],
      stageFiles: [],
    }
    /** The tasks of each benchmark by its name: a task's file may stand before its suite's, or without one. */
    const tasks: Array<{ benchmark: string; task: Resource }> = []
    for (const file of [...files].sort((a, b) => byCodeUnit(a.path, b.path))) {
      const place = placeOf(file.path)
      if (place === null || place.kind === 'factory') continue
      try {
        if (place.kind === 'task') tasks.push({ benchmark: place.benchmark, task: resourceOf(file, place.name) })
        else hold(factory, file, place)
      } catch (error) {
        if (!(error instanceof Refusal)) throw error
        factory.unread.push(error.refused)
      }
    }
    for (const { benchmark, task } of tasks) factory.benchmarks.find((one): one is Benchmark => one.name === benchmark)?.tasks.push(task)
    return factory
  } catch (error) {
    if (error instanceof Refusal) return error.refused
    throw error
  }
}
