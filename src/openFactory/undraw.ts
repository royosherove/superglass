import { bytesOfKept, readFactoryFolder } from '../model/factoryFolder'
import type { ArchDocument } from '../model/types'
import { patchYaml } from '../yaml'
import type { YamlChange, YamlPatched, YamlValue } from '../yaml'
import { drawFactory } from './draw'
import { factOf, FIELDS } from './fields'
import type { Drawn } from './fields'
import { splitFrontMatter } from './frontMatter'
import { isForeman } from './model'
import type { Factory, FileRefused, OpenedFile, Resource } from './model'
import { readFactory } from './read'
import { looksSecret } from './secrets'
import { byCodeUnit, FACTORY_FILE } from './tree'
import { mapOf, valueOf, wordOf } from './value'

/**
 * From a drawing back to the factory folder that it was made from: the files that the drawing keeps, and those
 * files as the drawing says them now. What the kept files draw today is what the drawing was made as, so a
 * shape that has the id and the kind of a shape of that drawing stands for its file, and a fact of it that says
 * something else is one changed value of that file. Every other byte of the file stays as it was read.
 */

/**
 * The files that a drawing keeps, as a door opens the files of a folder. The key is held again as the key of
 * a file is, so no path is handed out that is none of a factory folder.
 */
export function keptOpened(doc: { factoryFolder?: unknown }): OpenedFile[] {
  const folder = readFactoryFolder(doc.factoryFolder, () => {})
  return (folder?.files ?? []).map((file) => ({ path: file.path, bytes: bytesOfKept(file), ...(file.program === true ? { program: file.program } : {}) }))
}

/** The factory of a drawing: what its kept files say, read as the files of a folder are. Null where the drawing keeps no folder. `files`: its kept files, where they are opened already. */
export function factoryOfDrawing(doc: { factoryFolder?: unknown }, files: readonly OpenedFile[] = keptOpened(doc)): Factory | FileRefused | null {
  return files.length === 0 ? null : readFactory(files)
}

/**
 * What a drawing says and its folder does not take, each with the name that the shape has in the drawing.
 * `renamed`: the folder has it under the name `was`. `shownInPart`: the drawing does not show the whole value
 * of the file, so what it says now is not that value changed. `noKey`: the file has no such key. `takenAway`:
 * the drawing no longer has the fact. `noPlace`: no file of a factory folder holds such a fact of such a shape.
 * `notOneLine`: the value is not a text on one line, in the file or as it is asked. `looksSecret`: with its
 * changed values the file would look like it holds a secret.
 */
export type NotWritten =
  | { why: 'renamed'; shape: string; was: string }
  | { why: 'shownInPart' | 'noKey' | 'takenAway' | 'notOneLine'; shape: string; fact: string; file: string }
  | { why: 'noPlace'; shape: string; fact: string }
  | { why: 'looksSecret'; file: string; values: number }

/** The folder of a drawing as the drawing says it now. Nothing of it is on a disk. */
export interface FolderNow {
  /** The factory's name as its files say it. */
  name?: string
  /** Every kept file as it would be written, in the order in which the files were read. */
  files: OpenedFile[]
  /** The files that differ from what was read, each with how many of its values changed. */
  changed: Array<{ path: string; values: number }>
  notWritten: NotWritten[]
  /** What the drawing has and the folder does not, and the other way round, counted: shapes of a factory folder and lines. */
  differs: { newShapes: number; goneShapes: number; changedLines: number }
}

/** A value of a file that the drawing asks to be another, with the shape and the fact that ask. */
interface Asked {
  shape: string
  fact: string
  change: YamlChange
}

const KIND_OF: ReadonlyMap<string, Drawn> = new Map((Object.keys(FIELDS) as Drawn[]).map((kind) => [FIELDS[kind].concept, kind]))

// A byte order mark stays in the text as its letter, so the bytes of a file that is not changed come back as they were.
const decoder = new TextDecoder('utf-8', { ignoreBOM: true })
const encoder = new TextEncoder()

/** The files that hold the facts of a kind of shape, in the order in which the drawing makes the shapes of that kind: by their names. */
function filesOf(factory: Factory): Partial<Record<Drawn, readonly Resource[]>> {
  const inOrder = (all: readonly Resource[]): Resource[] => [...all].sort((a, b) => byCodeUnit(a.name, b.name))
  return {
    configuration: [{ name: factory.name ?? '', file: FACTORY_FILE, settings: factory.settings }],
    runner: inOrder(factory.runners),
    foreman: inOrder(factory.workers.filter(isForeman)),
    worker: inOrder(factory.workers.filter((one) => !isForeman(one))),
    automation: inOrder(factory.automations),
    webhook: inOrder(factory.webhooks),
    scorer: inOrder(factory.scorers),
    benchmark: inOrder(factory.benchmarks),
  }
}

const own = (facts: Readonly<Record<string, string>>, name: string): string | undefined => (Object.hasOwn(facts, name) ? facts[name] : undefined)

/**
 * The facts of a shape held against the facts that its file draws: a fact that says something else is asked
 * of the file where the file holds it whole on one line, and is said as not written where it does not.
 */
function factsAsked(kind: Drawn, file: Resource | undefined, shape: string, was: Readonly<Record<string, string>>, now: Readonly<Record<string, string>>, notWritten: NotWritten[]): Asked[] {
  const keysOf = new Map(FIELDS[kind].facts.map(factOf).map(({ name, keys }) => [name, keys]))
  const asked: Asked[] = []
  for (const fact of new Set([...Object.keys(was), ...Object.keys(now)])) {
    const says = own(now, fact)
    if (says === own(was, fact)) continue
    const keys = keysOf.get(fact)
    if (keys === undefined || file === undefined) {
      notWritten.push({ why: 'noPlace', shape, fact })
      continue
    }
    const written = keys.reduce<YamlValue | undefined>((value, key) => valueOf(mapOf(value), key), file.settings ?? undefined)
    const drawn = own(was, fact)
    if (says === undefined) notWritten.push({ why: 'takenAway', shape, fact, file: file.file })
    else if (written === undefined) notWritten.push({ why: 'noKey', shape, fact, file: file.file })
    else if (drawn === undefined) notWritten.push({ why: 'notOneLine', shape, fact, file: file.file })
    else if (wordOf(written) !== drawn) notWritten.push({ why: 'shownInPart', shape, fact, file: file.file })
    else asked.push({ shape, fact, change: { at: keys, text: says } })
  }
  return asked
}

/** A file's text with its values changed: between the two fences where the file has its settings there, else in the whole text. */
function patched(text: string, fenced: boolean, changes: readonly YamlChange[]): YamlPatched {
  if (!fenced) return patchYaml(text, changes)
  const parts = splitFrontMatter(text)
  const firstEnd = /\r\n|\r|\n/.exec(text)
  const from = firstEnd === null ? -1 : firstEnd.index + firstEnd[0].length
  if (typeof parts === 'string' || from < 0 || !text.startsWith(parts.settings, from)) return { text, refused: changes.map((_, change) => ({ change, why: 'noPlace' })) }
  const settings = patchYaml(parts.settings, changes)
  return { text: text.slice(0, from) + settings.text + text.slice(from + parts.settings.length), refused: settings.refused }
}

/**
 * The folder of a drawing as the drawing says it now: its kept files, with each fact that was changed in the
 * drawing written as one value of the file that holds it. What is not written is named, and what the drawing
 * has more or less than the folder is counted. It never throws; where the kept files are not read as a
 * factory, every file comes back as it was read.
 */
export function folderOfDrawing(doc: Pick<ArchDocument, 'nodes' | 'edges'> & { factoryFolder?: unknown }): FolderNow {
  const files = keptOpened(doc)
  const now: FolderNow = { files, changed: [], notWritten: [], differs: { newShapes: 0, goneShapes: 0, changedLines: 0 } }
  const factory = factoryOfDrawing(doc, files)
  if (factory === null || 'refused' in factory) return now
  if (factory.name !== undefined) now.name = factory.name

  const redraw = drawFactory(factory).ops
  const filed = filesOf(factory)
  const made = new Map<Drawn, number>()
  const asked = new Map<string, { fenced: boolean; values: Asked[] }>()
  let met = 0
  let shapes = 0
  for (const op of redraw) {
    if (op.op !== 'addShape' || op.id === undefined) continue
    shapes += 1
    const kind = KIND_OF.get(op.concept ?? '')
    if (kind === undefined) continue
    const nth = made.get(kind) ?? 0
    made.set(kind, nth + 1)
    const node = doc.nodes[op.id]
    if (node === undefined || node.concept !== op.concept) continue
    met += 1
    // A shape whose name the folder does not give wears the name of its kind: that is no new name.
    if (op.label !== undefined && node.label !== op.label) now.notWritten.push({ why: 'renamed', shape: node.label, was: op.label })
    const file = filed[kind]?.[nth]
    const values = factsAsked(kind, file, node.label, op.factory?.facts ?? {}, node.factory?.facts ?? {}, now.notWritten)
    if (file === undefined || values.length === 0) continue
    const held = asked.get(file.file) ?? { fenced: 'body' in file, values: [] }
    held.values.push(...values)
    asked.set(file.file, held)
  }
  now.differs.goneShapes = shapes - met
  now.differs.newShapes = Object.values(doc.nodes).filter((node) => KIND_OF.has(node.concept ?? '')).length - met

  const lines = new Map(redraw.flatMap((op) => (op.op === 'connect' && op.id !== undefined ? [[op.id, op] as const] : [])))
  // A line of the folder that the drawing lacks was deleted; a line of the drawing with other ends, or with an id of its own, was moved or drawn.
  let deleted = lines.size
  for (const [id, edge] of Object.entries(doc.edges)) {
    const line = lines.get(id)
    if (line !== undefined) deleted -= 1
    if (line === undefined || line.from !== edge.source.nodeId || line.to !== edge.target.nodeId) now.differs.changedLines += 1
  }
  now.differs.changedLines += deleted

  now.files = files.map((file) => {
    const held = asked.get(file.path)
    if (held === undefined) return file
    const answer = patched(decoder.decode(file.bytes), held.fenced, held.values.map((one) => one.change))
    for (const { change } of answer.refused) now.notWritten.push({ why: 'notOneLine', shape: held.values[change].shape, fact: held.values[change].fact, file: file.path })
    const values = held.values.length - answer.refused.length
    if (values === 0) return file
    const written = { ...file, bytes: encoder.encode(answer.text) }
    if (looksSecret([written]) !== null) {
      now.notWritten.push({ why: 'looksSecret', file: file.path, values })
      return file
    }
    now.changed.push({ path: file.path, values })
    return written
  })
  return now
}
