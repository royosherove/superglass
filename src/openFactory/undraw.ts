import { accountIdShown } from '../model/accountId'
import { runsFrom } from '../model/factory'
import { bytesOfKept, readFactoryFolder } from '../model/factoryFolder'
import type { ArchDocument, NodeItem } from '../model/types'
import { patchYaml } from '../yaml'
import type { YamlChange, YamlMap, YamlPatched, YamlStep, YamlValue } from '../yaml'
import { drawFactory, namesInside, wordDrawn } from './draw'
import { BLUEPRINT, factOf, FIELDS, GATES, NAMED_IN, NO_STAGE_NAME, STAGES } from './fields'
import type { Drawn, Named } from './fields'
import { splitFrontMatter } from './frontMatter'
import { isKeptPath, mayBeProgram } from './keptPath'
import { FACTORY_FOLDER_LIMITS } from './limits'
import { isForeman } from './model'
import type { Factory, FileRefused, OpenedFile, Resource } from './model'
import { readFactory } from './read'
import { looksSecret } from './secrets'
import { byCodeUnit, FACTORY_FILE, placeOf } from './tree'
import { mapOf, valueOf, wordOf } from './value'

/**
 * From a drawing back to the factory folder that it was made from: the files that the drawing keeps, and those
 * files as the drawing says them now. What the kept files draw today is what the drawing was made as, so a
 * shape that has the id and the kind of a shape of that drawing stands for its file, and a fact of it that says
 * something else is one changed value of that file. Every other byte of the file stays as it was read. A shape
 * with another name moves the folder or the file of its thing, or is another key or value of factory.yaml, and
 * its new name follows in every file that names the thing: a name is written whole or not at all.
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
 * `renamed`: the folder has it under the name `was`, and a name of its kind is not written. `nameUnfit`: no
 * such thing of the folder can have the name. `nameTaken`: another thing of its kind has the name, or one
 * that differs by capitals alone. `cannotFollow`: the file names the thing in a form that is not changed.
 * `unread`: the file was not read, and it may name the thing. `shownInPart`: the drawing does not show the whole
 * value of the file, so what it says now is not that value changed. `noKey`: the file has no such key.
 * `takenAway`: the drawing no longer has the fact. `noPlace`: no file of a factory folder holds such a fact of
 * such a shape. `notOneLine`: the value is not a text on one line, in the file or as it is asked. `looksSecret`
 * and `tooLarge`: with its changed values, or with the new name of what the folder calls `was`, the file would
 * look like it holds a secret or be larger than a file of a folder may be. `folderTooLarge`: with the changes
 * the folder would be larger than a folder may be, so none is written. `noField`: so many shapes of the drawing
 * say a state, and so many account zones an account id, and no file of a factory folder has a field for either.
 */
export type NotWritten =
  | { why: 'renamed'; shape: string; was: string }
  | { why: 'nameUnfit'; shape: string; was: string; holds: Rename['holds'] }
  | { why: 'nameTaken'; shape: string; was: string; kind: Drawn }
  | { why: 'cannotFollow' | 'unread'; shape: string; was: string; file: string }
  | { why: 'shownInPart' | 'noKey' | 'takenAway' | 'notOneLine'; shape: string; fact: string; file: string }
  | { why: 'noPlace'; shape: string; fact: string }
  | { why: 'looksSecret' | 'tooLarge'; file: string; values: number }
  | { why: 'looksSecret' | 'tooLarge'; file: string; was: string }
  | { why: 'noField'; states: number; accountIds: number }
  | { why: 'folderTooLarge' }

/** A folder or a file of the folder that stands under another name. */
export interface Moved {
  from: string
  to: string
}

/** The folder of a drawing as the drawing says it now. Nothing of it is on a disk. */
export interface FolderNow {
  /** The factory's name as its files would say it: the name on its card where that was changed and is written. */
  name?: string
  /** Every kept file as it would be written, in the order in which the files were read: a file that moves stands at its place under its new path. */
  files: OpenedFile[]
  /** The files that differ from what was read, each by the path that it would have, with how many of its values changed. */
  changed: Array<{ path: string; values: number }>
  /** Each folder and each file that moves with the new name of its shape, once: a folder stands for every file under it. */
  moved: Moved[]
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

/** A place of a file that says the name of another thing, by its steps from the top of the file's settings. */
interface Place {
  file: string
  fenced: boolean
  at: YamlStep[]
}

/** A shape with another name: what moves or changes to be that name, and where the new name follows. */
interface Rename {
  shape: string
  /** The name that the folder has it under. */
  was: string
  kind: Drawn
  /** What has the name: a folder or a file of its own, a stage or a gate as a key of factory.yaml, or the factory. */
  holds: 'folder' | 'file' | 'stage' | 'gate' | 'factory'
  /** The folder or the file that moves; none where the name is a key or a value of factory.yaml. */
  moved?: Moved
  /** Each kept file that moves, by its path as it was read, with the path that it would have. */
  paths: Array<[from: string, to: string]>
  /** The key or the value of factory.yaml that is the name itself. */
  own: YamlChange[]
  follows: Place[]
}

/** A shape with another name, as the n-th of its kind that the drawing makes. */
interface NameAsked {
  shape: string
  kind: Drawn
  nth: number
}

/** A new name as it would be written, before it is held against the other names: `slot` is what no two things may both have, `own` what the thing has of it as it was read. */
interface Wish {
  rename: Omit<Rename, 'follows'>
  names?: Named
  slot: string
  own: string
}

/** One changed value that a file is asked for: a fact of a shape, or a place where the new name of a thing follows. */
interface Ask {
  change: YamlChange
  fact?: Asked
  rename?: Rename
}

/** A kept file as it would be written, with what was not laid in it. */
interface Settled {
  file: OpenedFile
  values: number
  notWritten: NotWritten[]
}

/** The kinds of shape whose name is written, and how the files of the folder name such a thing. A skill keeps its folder: its name is not written. */
const NAME_OF: Partial<Record<Drawn, { names?: Named }>> = {
  configuration: {},
  stage: { names: 'stage' },
  gate: {},
  runner: { names: 'runner' },
  foreman: { names: 'worker' },
  worker: { names: 'worker' },
  automation: {},
  webhook: {},
  scorer: {},
  benchmark: {},
}

/** Where factory.yaml has the factory's name. */
const FACTORY_NAME: readonly YamlStep[] = ['name']

/** The kind of shape that each shape of a drawn folder is, by the id of the shape in the catalogue. */
export const KIND_OF: ReadonlyMap<string, Drawn> = new Map((Object.keys(FIELDS) as Drawn[]).map((kind) => [FIELDS[kind].concept, kind]))

/** The kind that a shape of the drawing is of, by what it was where its drawing was turned to a notation since. */
export const kindOf = (node: NodeItem): Drawn | undefined => KIND_OF.get(runsFrom(node).concept ?? '')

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

/** What a shape says of a fact by its name; a name that the facts do not hold themselves says nothing. */
export const own = (facts: Readonly<Record<string, string>>, name: string): string | undefined => (Object.hasOwn(facts, name) ? facts[name] : undefined)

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

/** The names that the keys lead to from a value, each with its steps and the line that it stands on: `*` is each entry of a mapping and each item of a list, and a list at the end is each of its items. */
export function namesAt(value: YamlValue | undefined, keys: readonly string[], at: readonly YamlStep[]): Array<{ says: string; at: YamlStep[]; line: number }> {
  if (value === undefined) return []
  if (keys.length === 0) {
    const ones = value.kind === 'list' ? value.items.map((item, nth) => ({ item, at: [...at, nth] })) : [{ item: value, at: [...at] }]
    return ones.flatMap((one) => (wordOf(one.item) === undefined ? [] : [{ says: one.item.kind === 'text' ? one.item.text : '', at: one.at, line: one.item.line }]))
  }
  const [key, ...rest] = keys
  if (key !== '*') return namesAt(valueOf(mapOf(value), key), rest, [...at, key])
  if (value.kind === 'list') return value.items.flatMap((item, nth) => namesAt(item, rest, [...at, nth]))
  return (mapOf(value)?.entries ?? []).flatMap((entry) => namesAt(entry.value, rest, [...at, entry.key]))
}

/** A blueprint and each stage under it, at any depth, each with its steps: a stage that holds stages is a scope of its own. */
export function scopesOf(scope: YamlMap | undefined, at: readonly YamlStep[]): Array<{ scope: YamlMap; at: readonly YamlStep[] }> {
  if (scope === undefined) return []
  return [{ scope, at }, ...(mapOf(valueOf(scope, STAGES))?.entries ?? []).flatMap((stage) => scopesOf(mapOf(stage.value), [...at, STAGES, stage.key]))]
}

/** Every place of the folder's files that names a runner, a worker or a stage, by the name that it says: one pass over what was read. */
function placesNaming(factory: Factory): Record<Named, Map<string, Place[]>> {
  const places: Record<Named, Map<string, Place[]>> = { runner: new Map(), worker: new Map(), stage: new Map() }
  const hold = (file: string, fenced: boolean, from: YamlMap | null, top: readonly YamlStep[], keys: Record<Named, readonly string[]>): void => {
    for (const named of Object.keys(keys) as Named[]) {
      for (const { says, at } of keys[named].flatMap((written) => namesAt(from ?? undefined, written.split('.'), top))) {
        const held = places[named].get(says) ?? []
        held.push({ file, fenced, at })
        places[named].set(says, held)
      }
    }
  }
  hold(FACTORY_FILE, false, factory.settings, [], NAMED_IN.factory)
  for (const { scope, at } of scopesOf(mapOf(valueOf(factory.settings, BLUEPRINT)), [BLUEPRINT])) hold(FACTORY_FILE, false, scope, at, NAMED_IN.scope)
  for (const kind of ['worker', 'automation', 'scorer', 'benchmark'] as const) {
    for (const one of factory[`${kind}s`]) hold(one.file, 'body' in one, one.settings, [], NAMED_IN[kind])
  }
  return places
}

/** The folder or the file that a kept path stands under: its first two parts. */
const rootOf = (path: string): string => path.split('/').slice(0, 2).join('/')

/** A path as a system holds it that tells no capitals apart. */
const folded = (path: string): string => path.normalize('NFC').toLowerCase()

/**
 * The folder or the file of a thing under a new name, with each kept file that moves; null where no folder or
 * file of the folder can have that name: the folder as it would be written must draw that very name, and each
 * path must be a kept path and the place of the same kind under it.
 */
function movedAs(thing: Resource, name: string, under: readonly string[]): { moved: Moved; paths: Rename['paths'] } | null {
  const from = rootOf(thing.file)
  const top = from.slice(0, from.indexOf('/') + 1)
  const to = `${top}${name}${from.slice(top.length + thing.name.length)}`
  const paths = under.map((path): [string, string] => [path, to + path.slice(from.length)])
  const own = placeOf(to + thing.file.slice(from.length))
  const fits = wordDrawn(name, 'name') === name && own !== null && own.kind === placeOf(thing.file)?.kind && 'name' in own && own.name === name
  return fits && paths.every(([was, now]) => isKeptPath(now) && placeOf(now)?.kind === placeOf(was)?.kind) ? { moved: { from, to }, paths } : null
}

/** What no two things may both have, where it is no folder and no file: the parts say whose name it is. */
const slotOf = (...parts: string[]): string => JSON.stringify(parts)

/** The stages of a blueprint and their gates by their names, in the order in which the drawing makes their shapes: the file's. */
interface Keyed {
  stages: string[]
  gates: Array<{ stage: string; gate: string }>
}

/**
 * A new name as it would be written, or why no such thing can have it. The name of the factory is a value of
 * factory.yaml, that of a stage and of a gate its key, and every other is a folder or a file. The folder as it
 * would be written must draw that very name; a stage has no slash in its name and none of the spec's own words.
 */
function wishOf(factory: Factory, filed: ReturnType<typeof filesOf>, keyed: Keyed, under: ReadonlyMap<string, string[]>, { shape, kind, nth }: NameAsked): Wish | NotWritten {
  const drawn = shape !== '' && wordDrawn(shape, 'name') === shape
  const inFactoryFile = (was: string, holds: 'stage' | 'gate' | 'factory', fits: boolean, change: YamlChange, slot: string, own: string): Wish | NotWritten =>
    fits ? { rename: { shape, was, kind, holds, paths: [], own: [change] }, slot, own, names: NAME_OF[kind]?.names } : { why: 'nameUnfit', shape, was, holds }
  if (kind === 'configuration') return inFactoryFile(factory.name ?? '', 'factory', drawn, { at: FACTORY_NAME, text: shape }, slotOf('factory'), slotOf('factory'))
  if (kind === 'stage') {
    const was = keyed.stages[nth]
    return inFactoryFile(was, 'stage', drawn && !shape.includes('/') && !NO_STAGE_NAME.includes(shape), { at: [BLUEPRINT, STAGES, was], key: shape }, slotOf('stage', folded(shape)), slotOf('stage', was))
  }
  if (kind === 'gate') {
    const { stage, gate } = keyed.gates[nth]
    return inFactoryFile(gate, 'gate', drawn, { at: [BLUEPRINT, STAGES, stage, GATES, gate], key: shape }, slotOf('gate', stage, folded(shape)), slotOf('gate', stage, gate))
  }
  const thing = (filed[kind] ?? [])[nth]
  const move = movedAs(thing, shape, under.get(rootOf(thing.file)) ?? [])
  const holds = rootOf(thing.file) === thing.file ? 'file' : 'folder'
  return move === null ? { why: 'nameUnfit', shape, was: thing.name, holds } : { rename: { shape, was: thing.name, kind, holds, ...move, own: [] }, slot: folded(move.moved.to), own: move.moved.from, names: NAME_OF[kind]?.names }
}

/**
 * The new names that the folder can take, each with what moves or changes and where the name follows; every
 * other is said as not written. A name is free where no thing of its kind has it as it was read, capitals
 * aside, and no other new name is the same: a folder or a file among the kept paths, a stage among the stages
 * of the whole blueprint, a gate among the gates of its stage.
 */
function renamesOf(factory: Factory, filed: ReturnType<typeof filesOf>, files: readonly OpenedFile[], asked: readonly NameAsked[], notWritten: NotWritten[]): Rename[] {
  if (asked.length === 0) return []
  const under = new Map<string, string[]>()
  for (const { path } of files) under.set(rootOf(path), under.get(rootOf(path))?.concat(path) ?? [path])
  const read = new Map<string, string[]>()
  const has = (slot: string, own: string): void => void read.set(slot, [...(read.get(slot) ?? []), own])
  for (const root of under.keys()) has(folded(root), root)
  const stages = factory.blueprint?.stages ?? []
  for (const stage of stages) {
    has(slotOf('stage', folded(stage.name)), slotOf('stage', stage.name))
    for (const gate of stage.gates) has(slotOf('gate', stage.name, folded(gate.name)), slotOf('gate', stage.name, gate.name))
  }
  for (const name of factory.blueprint === undefined ? [] : namesInside(factory.blueprint)) has(slotOf('stage', folded(name)), slotOf('inside', name))
  const keyed: Keyed = { stages: stages.map((stage) => stage.name), gates: stages.flatMap((stage) => stage.gates.map((gate) => ({ stage: stage.name, gate: gate.name }))) }
  const wishes = asked.map((one) => wishOf(factory, filed, keyed, under, one))
  const wanted = new Map<string, number>()
  for (const wish of wishes) if ('slot' in wish) wanted.set(wish.slot, (wanted.get(wish.slot) ?? 0) + 1)
  const places = placesNaming(factory)
  const unread = factory.unread.map((one) => one.file).find((file) => Object.hasOwn(NAMED_IN, placeOf(file)?.kind ?? ''))
  return wishes.flatMap((wish): Rename[] => {
    if ('why' in wish) notWritten.push(wish)
    else if (wanted.get(wish.slot) !== 1 || read.get(wish.slot)?.some((own) => own !== wish.own)) notWritten.push({ why: 'nameTaken', shape: wish.rename.shape, was: wish.rename.was, kind: wish.rename.kind })
    else if (wish.names !== undefined && unread !== undefined) notWritten.push({ why: 'unread', shape: wish.rename.shape, was: wish.rename.was, file: unread })
    else return [{ ...wish.rename, follows: wish.names === undefined ? [] : (places[wish.names].get(wish.rename.was) ?? []) }]
    return []
  })
}

/**
 * A kept file as it would be written: its asks laid, under the path that it would have. Null where a name
 * cannot be written with it: that name is handed to `drop`, and the file is settled again without it. A fact
 * that is not laid is said, and stops nothing else.
 */
function settle(file: OpenedFile, fenced: boolean, asks: readonly Ask[], moves: { rename: Rename; to: string } | undefined, drop: (rename: Rename, why: NotWritten) => void): Settled | null {
  const asRead: Settled = { file, values: 0, notWritten: [] }
  if (asks.length === 0 && moves === undefined) return asRead
  const answer = asks.length === 0 ? { text: '', refused: [] } : patched(decoder.decode(file.bytes), fenced, asks.map((one) => one.change))
  const refused = answer.refused.map(({ change }) => asks[change])
  let unwritten = false
  for (const { change, why } of answer.refused) {
    const { rename } = asks[change]
    if (rename === undefined) continue
    unwritten = true
    // A new name that the reader would not read back as a key is a name that no stage and no gate can have, not a fault of the file.
    drop(rename, why === 'noPlainKey' ? { why: 'nameUnfit', shape: rename.shape, was: rename.was, holds: rename.holds } : { why: 'cannotFollow', shape: rename.shape, was: rename.was, file: file.path })
  }
  if (unwritten) return null
  const notWritten = refused.flatMap(({ fact }): NotWritten[] => (fact === undefined ? [] : [{ why: 'notOneLine', shape: fact.shape, fact: fact.fact, file: file.path }]))
  const values = asks.length - refused.length
  if (values === 0 && moves === undefined) return { ...asRead, notWritten }
  const path = moves?.to ?? file.path
  const written: OpenedFile = { path, bytes: values === 0 ? file.bytes : encoder.encode(answer.text), ...(file.program === true && mayBeProgram(path) ? { program: file.program } : {}) }
  const fault = written.bytes.length > FACTORY_FOLDER_LIMITS.fileBytes ? 'tooLarge' : looksSecret([written]) !== null ? 'looksSecret' : null
  if (fault === null) return { file: written, values, notWritten }
  const names = new Set([...asks.flatMap((one) => one.rename ?? []), ...(moves === undefined ? [] : [moves.rename])])
  for (const rename of names) drop(rename, { why: fault, file: path, was: rename.was })
  return names.size > 0 ? null : { ...asRead, notWritten: [...notWritten, { why: fault, file: file.path, values }] }
}

/**
 * Every kept file as it would be written with the facts and the names that are asked. A name is written whole
 * or not at all: where one of its places is refused, or a file that it moves or changes looks like it holds a
 * secret or grows too large, the name is dropped and only the files that it touched are settled again.
 */
function settleAll(files: readonly OpenedFile[], asks: ReadonlyMap<string, { fenced: boolean; asks: Ask[] }>, renames: readonly Rename[]): { settled: Map<string, Settled>; dropped: Map<Rename, NotWritten> } {
  const moving = new Map(renames.flatMap((rename) => rename.paths.map(([from, to]) => [from, { rename, to }] as const)))
  const settled = new Map<string, Settled>()
  const dropped = new Map<Rename, NotWritten>()
  const drop = (rename: Rename, why: NotWritten): void => void (dropped.has(rename) || dropped.set(rename, why))
  let again: readonly OpenedFile[] = files
  while (again.length > 0) {
    const before = dropped.size
    for (const file of again) {
      const held = asks.get(file.path)
      const moves = moving.get(file.path)
      const answer = settle(file, held?.fenced ?? false, (held?.asks ?? []).filter((one) => one.rename === undefined || !dropped.has(one.rename)), moves === undefined || dropped.has(moves.rename) ? undefined : moves, drop)
      if (answer !== null) settled.set(file.path, answer)
    }
    const touched = new Set([...dropped.keys()].slice(before).flatMap((rename) => [...rename.paths.map(([from]) => from), ...rename.follows.map((place) => place.file), ...(rename.own.length === 0 ? [] : [FACTORY_FILE])]))
    again = files.filter((file) => touched.has(file.path))
  }
  return { settled, dropped }
}

/** The states and the account ids that a drawing shows, as the one thing that is not written of them; nothing where it shows none. */
export function noFieldFor(shapes: readonly NodeItem[]): NotWritten[] {
  const states = shapes.filter((shape) => shape.state !== undefined).length
  const accountIds = shapes.filter((shape) => accountIdShown(shape) !== undefined).length
  return states + accountIds === 0 ? [] : [{ why: 'noField', states, accountIds }]
}

/**
 * The folder of a drawing as the drawing says it now: its kept files, with each fact that was changed in the
 * drawing written as one value of the file that holds it, and each shape with another name written as the
 * folder or the file of that name, or as that key or value of factory.yaml, with the name following in the
 * files that name it. What is not written is named,
 * and what the drawing has more or less than the folder is counted. It never throws; where the kept files are
 * not read as a factory, every file comes back as it was read.
 */
export function folderOfDrawing(doc: Pick<ArchDocument, 'nodes' | 'edges'> & { factoryFolder?: unknown }): FolderNow {
  const files = keptOpened(doc)
  const now: FolderNow = { files, changed: [], moved: [], notWritten: [], differs: { newShapes: 0, goneShapes: 0, changedLines: 0 } }
  const factory = factoryOfDrawing(doc, files)
  if (factory === null || 'refused' in factory) return now
  if (factory.name !== undefined) now.name = factory.name
  now.notWritten.push(...noFieldFor(Object.values(doc.nodes)))

  const redraw = drawFactory(factory).ops
  const filed = filesOf(factory)
  const made = new Map<Drawn, number>()
  const asks = new Map<string, { fenced: boolean; asks: Ask[] }>()
  const renamed: NameAsked[] = []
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
    if (node === undefined || runsFrom(node).concept !== op.concept) continue
    met += 1
    const file = filed[kind]?.[nth]
    // A shape whose name the folder does not give wears the name of its kind: that is no new name.
    if (op.label !== undefined && node.label !== op.label) {
      if (NAME_OF[kind] === undefined) now.notWritten.push({ why: 'renamed', shape: node.label, was: op.label })
      else renamed.push({ shape: node.label, kind, nth })
    }
    const values = factsAsked(kind, file, node.label, op.factory?.facts ?? {}, node.factory?.facts ?? {}, now.notWritten)
    if (file === undefined || values.length === 0) continue
    const held = asks.get(file.file) ?? { fenced: 'body' in file, asks: [] }
    held.asks.push(...values.map((fact) => ({ change: fact.change, fact })))
    asks.set(file.file, held)
  }
  now.differs.goneShapes = shapes - met
  now.differs.newShapes = Object.values(doc.nodes).filter((node) => kindOf(node) !== undefined).length - met

  const lines = new Map(redraw.flatMap((op) => (op.op === 'connect' && op.id !== undefined ? [[op.id, op] as const] : [])))
  // A line of the folder that the drawing lacks was deleted; a line of the drawing with other ends, or with an id of its own, was moved or drawn.
  let deleted = lines.size
  for (const [id, edge] of Object.entries(doc.edges)) {
    const line = lines.get(id)
    if (line !== undefined) deleted -= 1
    if (line === undefined || line.from !== edge.source.nodeId || line.to !== edge.target.nodeId) now.differs.changedLines += 1
  }
  now.differs.changedLines += deleted

  const renames = renamesOf(factory, filed, files, renamed, now.notWritten)
  // A fact that names a thing and was changed in the drawing is written as the fact: the new name does not follow there.
  const facts = new Set([...asks].flatMap(([path, held]) => held.asks.map((one) => JSON.stringify([path, one.change.at]))))
  for (const rename of renames) {
    const follows = rename.follows.filter((place) => !facts.has(JSON.stringify([place.file, place.at]))).map((place) => ({ ...place, change: { at: place.at, text: rename.shape } }))
    for (const { file, fenced, change } of [...rename.own.map((change) => ({ file: FACTORY_FILE, fenced: false, change })), ...follows]) {
      const held = asks.get(file) ?? { fenced, asks: [] }
      held.asks.push({ change, rename })
      asks.set(file, held)
    }
  }
  const { settled, dropped } = settleAll(files, asks, renames)
  now.notWritten.push(...dropped.values())
  now.moved = renames.flatMap((rename) => (dropped.has(rename) || rename.moved === undefined ? [] : [rename.moved]))
  now.files = files.map((file) => settled.get(file.path)?.file ?? file)
  for (const { path } of files) {
    const answer = settled.get(path)
    if (answer === undefined) continue
    now.notWritten.push(...answer.notWritten)
    if (answer.values > 0) now.changed.push({ path: answer.file.path, values: answer.values })
  }
  const bytes = now.files.reduce((sum, file) => sum + file.bytes.length, 0)
  if (now.changed.length > 0 && bytes > FACTORY_FOLDER_LIMITS.bytes) return { ...now, files, changed: [], moved: [], notWritten: [{ why: 'folderTooLarge' }] }
  const named = renames.find((rename) => rename.holds === 'factory' && !dropped.has(rename))
  return named === undefined ? now : { ...now, name: named.shape }
}
