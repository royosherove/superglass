import type { ArchDocument, NodeItem } from '../model/types'
import { printYaml } from '../yaml'
import { acrossFiles } from './acrossFiles'
import type { AcrossFinding } from './acrossFiles'
import { wordDrawn } from './draw'
import { factOf, FIELDS, NAMED_IN } from './fields'
import type { Drawn, Fact } from './fields'
import { isKeptPath } from './keptPath'
import { FACTORY_FOLDER_LIMITS } from './limits'
import type { FactoryFolderLimits } from './limits'
import { isForeman } from './model'
import type { FileRefused, OpenedFile } from './model'
import { readFactory } from './read'
import { specChecked } from './schema'
import type { SpecFinding } from './schema/files'
import { looksSecret } from './secrets'
import { FACTORY_FILE } from './tree'
import { KIND_OF, noFieldFor, own } from './undraw'
import type { NotWritten } from './undraw'
import { filesForADisk } from './write'
import type { Unwritable } from './write'

/**
 * From a factory that a person drew by hand with the shapes of the pack to the files of a factory folder:
 * factory.yaml of the one card, and a worker.md of the one foreman and of each worker. A drawing may be a
 * stranger's, so a name is asked as the name of a folder before a path is made of it, only a key of the table
 * of facts is ever a key of a file, and the made files are handed to the reader and its checks before they are
 * given. What is not made is refused as data, every thing counted and the first kept; nothing is worded here.
 *
 * It asks the check of the spec, which loads the copied schemas, so the folder's index does not hand it on: a
 * command imports this file itself, as it does the check.
 */

/**
 * Why no file is given, in the order in which the kinds are kept; inside a kind, in the order of the shapes of
 * the drawing. `shape` is the name of the shape as the drawing has it. `holdsNoFactory`: the drawing has no
 * shape of the pack. `tooManyShapes`: more of them than a folder has files; no name was read. `nameOnNoDisk`:
 * `disk` is what the rule of the folder's writer says of the path. `valueNotDrawn`: a drawing would not show
 * the value, or the name on the card, again as it is. `tooLarge`: the file of the shape is past its bound.
 * `unread`, `spec`, `across`: what the reader and its two checks say of the made files.
 */
export type HandRefused =
  | { why: 'holdsNoFactory' | 'noCard' | 'noForeman' | 'folderTooLarge' }
  | { why: 'tooManyShapes'; shapes: number }
  | { why: 'secondCard' | 'secondForeman' | 'noModelNoHarness' | 'modelAndHarness' | 'notOfThePack' | 'diagramInside' | 'nameEmpty' | 'nameWithSlash' | 'nameNotDrawn' | 'nameNotKept' | 'tooLarge'; shape: string }
  | { why: 'workerSaysForeman' | 'foremanSaysOther' | 'harnessInPart' | 'otherVersion' | 'valueNotDrawn'; shape: string; fact: string }
  | { why: 'notWrittenYet'; shape: string; kind: Drawn }
  | { why: 'notWrittenYet'; shape: string; fact: string }
  | { why: 'nameOnNoDisk'; shape: string; disk: Unwritable['why'] }
  | { why: 'looksSecret'; shape: string; looks: string }
  | { why: 'unread'; shape: string; refused: FileRefused }
  | { why: 'spec'; shape: string; finding: SpecFinding }
  | { why: 'across'; shape: string; finding: AcrossFinding }

/** The kinds of what is refused, in the order in which they are kept. */
const KEPT_IN_ORDER: Record<HandRefused['why'], null> = {
  holdsNoFactory: null,
  tooManyShapes: null,
  noCard: null,
  secondCard: null,
  noForeman: null,
  secondForeman: null,
  workerSaysForeman: null,
  foremanSaysOther: null,
  noModelNoHarness: null,
  modelAndHarness: null,
  harnessInPart: null,
  otherVersion: null,
  notWrittenYet: null,
  notOfThePack: null,
  diagramInside: null,
  nameEmpty: null,
  nameWithSlash: null,
  nameNotDrawn: null,
  nameNotKept: null,
  nameOnNoDisk: null,
  valueNotDrawn: null,
  looksSecret: null,
  tooLarge: null,
  folderTooLarge: null,
  unread: null,
  spec: null,
  across: null,
}

/** How many of the things that are refused are kept. */
const KEPT_MOST = 20

type NoField = Extract<NotWritten, { why: 'noField' }>

/**
 * What the drawing says and the files do not, which stops nothing. `noPlace`: no key of the spec holds such a
 * fact of such a shape. `emptyValue`: the fact says nothing. `noField`: the states that shapes say. `lines`:
 * the lines of the drawing, none of which is written. `noRepository`: the files name no repository.
 */
export type HandNotWritten = Extract<NotWritten, { why: 'noPlace' }> | NoField | { why: 'emptyValue'; shape: string; fact: string } | { why: 'lines'; lines: number } | { why: 'noRepository' }

/** The files of the folder with what is said and not written; or what is refused, all counted and the first kept. */
export type FolderByHand = { files: OpenedFile[]; notWritten: HandNotWritten[] } | { refused: { found: number; kept: HandRefused[] } }

/** What is refused, gathered kind by kind. */
class Refused {
  private readonly byKind = new Map<HandRefused['why'], HandRefused[]>()
  private uncounted = 0

  add(one: HandRefused): void {
    const held = this.byKind.get(one.why)
    if (held === undefined) this.byKind.set(one.why, [one])
    else held.push(one)
  }

  /** Counts the things that a check found and did not keep. */
  count(more: number): void {
    this.uncounted += more
  }

  get any(): boolean {
    return this.byKind.size > 0
  }

  answer(): Extract<FolderByHand, { refused: unknown }> {
    const all = (Object.keys(KEPT_IN_ORDER) as Array<HandRefused['why']>).flatMap((why) => this.byKind.get(why) ?? [])
    return { refused: { found: all.length + this.uncounted, kept: all.slice(0, KEPT_MOST) } }
  }
}

/** The kinds of shape that are written, each with the kind of file whose places name another thing of the folder. */
const FILE_OF = { configuration: 'factory', foreman: 'worker', worker: 'worker' } as const
type Written = keyof typeof FILE_OF
const isWritten = (kind: Drawn): kind is Written => Object.hasOwn(FILE_OF, kind)

/** A fact of a written kind. `names`: its value is the name of another thing of the folder, and no such thing is written yet. */
interface Place extends Fact {
  names: boolean
}

function placesOf(kind: Written): Place[] {
  const naming = new Set(Object.values(NAMED_IN[FILE_OF[kind]]).flat())
  return FIELDS[kind].facts.map(factOf).map((fact) => ({ ...fact, names: naming.has(fact.keys.join('.')) }))
}

const PLACES: Record<Written, readonly Place[]> = { configuration: placesOf('configuration'), foreman: placesOf('foreman'), worker: placesOf('worker') }

/** The keys of the spec that the maker itself writes or judges by. */
const VERSION = 'schemaVersion'
const SPEC_VERSION = '0.1'
const NAME = 'name'
const REPOSITORIES = 'repositories'
const WORKER_DEFAULTS = 'workerDefaults'
const MODEL = 'model'
const HARNESS = 'harness'
/** What the harness of the card must say. */
const HARNESS_NEEDS = ['type', 'model'] as const
const ROLE = 'workerRole'
const FOREMAN = 'foreman'
const FENCE = '---'

const saysForeman = (role: string): boolean => isForeman({ name: '', file: '', settings: null, body: '', role })

interface Shape {
  /** Its name as the drawing has it: read once. */
  name: string
  node: NodeItem
  kind: Drawn | undefined
}

/** A fact of a shape that has a key at its kind and says something. */
interface Said extends Fact {
  says: string
}

/** Keys with their values as they are gathered for the printer. */
interface Keys {
  entries: Array<[key: string, value: string | Keys | { items: [] }]>
}

/** A file before it is printed: its path, the shape that it is the file of, and what it says. */
interface Draft {
  path: string
  shape: string
  keys: Keys
  /** Its settings stand between two lines of three dashes. */
  fenced: boolean
}

/**
 * What a shape says under the keys of its kind, in the order of the table. A fact with another name and a
 * fact that says nothing are said as not written; a fact that names a thing which is not written yet, and a
 * value that a drawing would not show again, are refused.
 */
function factsSaid(kind: Written, shape: Shape, refused: Refused, notWritten: HandNotWritten[]): Said[] {
  const facts = shape.node.factory?.facts ?? {}
  const places = PLACES[kind]
  for (const fact of Object.keys(facts)) if (!places.some((place) => place.name === fact)) notWritten.push({ why: 'noPlace', shape: shape.name, fact })
  const said: Said[] = []
  for (const { name, keys, names } of places) {
    const says = own(facts, name)
    if (typeof says !== 'string') continue
    if (says.trim() === '') notWritten.push({ why: 'emptyValue', shape: shape.name, fact: name })
    else if (names) refused.add({ why: 'notWrittenYet', shape: shape.name, fact: name })
    else {
      if (wordDrawn(says, 'fact') !== says) refused.add({ why: 'valueNotDrawn', shape: shape.name, fact: name })
      said.push({ name, keys, says })
    }
  }
  return said
}

/** What a shape says of what does its work, under the keys `under` of its file: a model, and which parts of a harness. */
function worksWith(said: readonly Said[], under: readonly string[]): { model: boolean; harness: string[] } {
  const rest = said.flatMap(({ keys }) => (under.every((key, nth) => keys[nth] === key) ? [keys.slice(under.length)] : []))
  return { model: rest.some((keys) => keys.length === 1 && keys[0] === MODEL), harness: rest.flatMap((keys) => (keys.length === 2 && keys[0] === HARNESS ? [keys[1]] : [])) }
}

/** Lays a text under its keys, each level made where it is not there yet. */
function lay(top: Keys, keys: readonly string[], text: string): void {
  let level = top
  for (const key of keys.slice(0, -1)) {
    const held = level.entries.find(([name]) => name === key)?.[1]
    if (typeof held === 'object' && 'entries' in held) level = held
    else {
      const under: Keys = { entries: [] }
      level.entries.push([key, under])
      level = under
    }
  }
  level.entries.push([keys[keys.length - 1], text])
}

/** factory.yaml of the card: the version, the name on the card, no repository, and the facts of the card under their keys. */
function cardFile(card: Shape, refused: Refused, notWritten: HandNotWritten[]): Draft {
  const said = factsSaid('configuration', card, refused, notWritten)
  const { model, harness } = worksWith(said, [WORKER_DEFAULTS])
  if (model && harness.length > 0) refused.add({ why: 'modelAndHarness', shape: card.name })
  else if (!model && harness.length === 0) refused.add({ why: 'noModelNoHarness', shape: card.name })
  else if (!model) for (const part of HARNESS_NEEDS) if (!harness.includes(part)) refused.add({ why: 'harnessInPart', shape: card.name, fact: [WORKER_DEFAULTS, HARNESS, part].join('.') })
  if (said.some((fact) => fact.name === VERSION && fact.says !== SPEC_VERSION)) refused.add({ why: 'otherVersion', shape: card.name, fact: VERSION })
  // The spec asks a name with a letter, and the check of the reader does not judge that yet.
  if (card.name.trim() === '') refused.add({ why: 'nameEmpty', shape: card.name })
  else if (wordDrawn(card.name, 'name') !== card.name) refused.add({ why: 'valueNotDrawn', shape: card.name, fact: NAME })
  const keys: Keys = {
    entries: [
      [VERSION, SPEC_VERSION],
      [NAME, card.name],
      [REPOSITORIES, { items: [] }],
    ],
  }
  for (const fact of said) if (fact.name !== VERSION) lay(keys, fact.keys, fact.says)
  return { path: FACTORY_FILE, shape: card.name, keys, fenced: false }
}

/** The path of the worker.md of a name; nothing where the name is no name of a folder, which is refused. A slash is asked before a path is made. */
function pathOf(name: string, most: number, refused: Refused): string | undefined {
  const path = `workers/${name}/worker.md`
  if (name.trim() === '') refused.add({ why: 'nameEmpty', shape: name })
  else if (name.includes('/')) refused.add({ why: 'nameWithSlash', shape: name })
  else if (wordDrawn(name, 'name') !== name) refused.add({ why: 'nameNotDrawn', shape: name })
  else if (!isKeptPath(path, most)) refused.add({ why: 'nameNotKept', shape: name })
  else return path
  return undefined
}

/** The worker.md of the foreman or of a worker: its role and its facts under their keys. Nothing where its name gives no path. */
function workerFile(kind: 'foreman' | 'worker', worker: Shape, most: number, refused: Refused, notWritten: HandNotWritten[]): Draft | undefined {
  const said = factsSaid(kind, worker, refused, notWritten)
  const role = said.find((fact) => fact.name === ROLE)
  if (role !== undefined && (kind === 'foreman') !== saysForeman(role.says)) refused.add({ why: kind === 'foreman' ? 'foremanSaysOther' : 'workerSaysForeman', shape: worker.name, fact: ROLE })
  const { model, harness } = worksWith(said, [])
  if (model && harness.length > 0) refused.add({ why: 'modelAndHarness', shape: worker.name })
  const keys: Keys = { entries: kind === 'foreman' ? [[ROLE, FOREMAN]] : [] }
  for (const fact of said) if (kind !== 'foreman' || fact !== role) lay(keys, fact.keys, fact.says)
  const path = pathOf(worker.name, most, refused)
  return path === undefined ? undefined : { path, shape: worker.name, keys, fenced: true }
}

/** The text of a file; null where the printer refuses it: a text of it is longer than the reader reads. */
function textOf({ keys, fenced }: Draft): string | null {
  if (keys.entries.length === 0) return `${FENCE}\n${FENCE}\n`
  const printed = printYaml(keys)
  if ('refused' in printed) return null
  return fenced ? `${FENCE}\n${printed.text}${FENCE}\n` : printed.text
}

const NO_BYTES = new Uint8Array()
const encoder = new TextEncoder()
const isNoField = (one: NotWritten): one is NoField => one.why === 'noField'

/**
 * The files of the factory folder of a drawing that keeps none: factory.yaml and one worker.md for the foreman
 * and for each worker, with what the drawing says and the files do not; or what is refused, and then no file.
 * The made files read back with nothing refused and nothing found by the checks of the reader. It never
 * throws, it looks at nothing but the drawing, and its work grows with the count of the shapes: each name is
 * read once, and none where the drawing has more shapes of the pack than a folder has files.
 */
export function folderByHand(doc: Pick<ArchDocument, 'nodes' | 'edges' | 'diagrams'>, limits: FactoryFolderLimits = FACTORY_FOLDER_LIMITS): FolderByHand {
  const nodes = Object.values(doc.nodes)
  const kinds = nodes.map((node) => KIND_OF.get(node.concept ?? ''))
  // A skill is drawn with a shape of another pack: it is no shape of this one.
  const ofThePack = kinds.filter((kind) => kind !== undefined && kind !== 'skill').length
  const refused = new Refused()
  if (ofThePack === 0) refused.add({ why: 'holdsNoFactory' })
  else if (ofThePack > limits.files) refused.add({ why: 'tooManyShapes', shapes: ofThePack })
  if (refused.any) return refused.answer()

  const notWritten: HandNotWritten[] = []
  const written: Record<Written, Shape[]> = { configuration: [], foreman: [], worker: [] }
  for (const shape of nodes.map((node, nth): Shape => ({ name: node.label, node, kind: kinds[nth] }))) {
    if (shape.kind === undefined) refused.add({ why: 'notOfThePack', shape: shape.name })
    else if (isWritten(shape.kind)) written[shape.kind].push(shape)
    else refused.add({ why: 'notWrittenYet', shape: shape.name, kind: shape.kind })
    if (shape.node.explodesTo !== undefined && Object.hasOwn(doc.diagrams ?? {}, shape.node.explodesTo)) refused.add({ why: 'diagramInside', shape: shape.name })
  }
  const [card, ...cards] = written.configuration
  const [foreman, ...foremen] = written.foreman
  if (card === undefined) refused.add({ why: 'noCard' })
  if (foreman === undefined) refused.add({ why: 'noForeman' })
  for (const second of cards) refused.add({ why: 'secondCard', shape: second.name })
  for (const second of foremen) refused.add({ why: 'secondForeman', shape: second.name })

  const drafts: Draft[] = card === undefined ? [] : [cardFile(card, refused, notWritten)]
  const workers = [...(foreman === undefined ? [] : [workerFile('foreman', foreman, limits.path, refused, notWritten)]), ...written.worker.map((worker) => workerFile('worker', worker, limits.path, refused, notWritten))]
  for (const draft of workers) if (draft !== undefined) drafts.push(draft)
  const shapeAt = new Map(drafts.map((draft) => [draft.path, draft.shape]))
  /** The name of the shape whose file stands at a path. */
  const shapeOf = (path: string): string => shapeAt.get(path) ?? ''
  // A disk is asked for the paths alone, so two names that it holds as one are counted beside what else is refused.
  const onADisk = filesForADisk(drafts.map(({ path }) => ({ path, bytes: NO_BYTES })))
  if ('unwritable' in onADisk) for (const { path, why } of onADisk.unwritable) refused.add({ why: 'nameOnNoDisk', shape: shapeOf(path), disk: why })
  if (refused.any) return refused.answer()

  const files: OpenedFile[] = []
  for (const draft of drafts) {
    const text = textOf(draft)
    const bytes = text === null ? null : encoder.encode(text)
    if (bytes === null || bytes.length > limits.fileBytes) refused.add({ why: 'tooLarge', shape: draft.shape })
    else files.push({ path: draft.path, bytes })
  }
  if (files.reduce((sum, file) => sum + file.bytes.length, 0) > limits.bytes) refused.add({ why: 'folderTooLarge' })
  const secret = looksSecret(files)
  if (secret !== null) refused.add({ why: 'looksSecret', shape: shapeOf(secret.file), looks: secret.looks })
  if (refused.any) return refused.answer()

  const factory = readFactory(files)
  if ('refused' in factory) refused.add({ why: 'unread', shape: shapeOf(factory.file), refused: factory })
  else {
    for (const unread of factory.unread) refused.add({ why: 'unread', shape: shapeOf(unread.file), refused: unread })
    const spec = specChecked(factory)
    for (const finding of spec.kept) refused.add({ why: 'spec', shape: shapeOf(finding.file), finding })
    const across = acrossFiles(factory, { notWhole: [], leftOut: [] })
    for (const finding of across.kept) refused.add({ why: 'across', shape: shapeOf(finding.file), finding })
    refused.count(spec.found - spec.kept.length + across.found - across.kept.length)
  }
  if (refused.any) return refused.answer()

  notWritten.push(...noFieldFor(nodes).filter(isNoField))
  const lines = Object.keys(doc.edges).length
  if (lines > 0) notWritten.push({ why: 'lines', lines })
  notWritten.push({ why: 'noRepository' })
  return { files, notWritten }
}
