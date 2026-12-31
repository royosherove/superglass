import { constants } from 'node:fs'
import { lstat, open, opendir, stat } from 'node:fs/promises'
import path from 'node:path'
import { slugify, Workspace } from '../../server'
import { brandsOf } from '../../server/brands'
import { holdPackSetsOf } from '../../server/packs'
import { createFromOps } from '../../src/api'
import type { ApplyResult, DocumentSummary } from '../../src/api'
import { withEqualJoined } from '../../src/api/equalWarnings'
import { isPlainId, LONGEST_ID, show, showBare, showSome } from '../../src/api/fields'
import { goneClause } from '../../src/api/goneWith'
import type { Gone } from '../../src/api/goneWith'
import { originalId } from '../../src/api/originals'
import { withoutEnd } from '../../src/api/refusedEnds'
import { takenSaid } from '../../src/api/takenId'
import { byCodeUnit } from '../../src/openFactory'
import { flag, readOps } from '../args'
import type { Parsed } from '../args'
import type { Context, Outcome } from '../command'
import { ServerOlder, ServerUnreachable } from '../client'
import { CliError, EXIT, toCliError, UsageError } from '../errors'
import { counts, plural } from '../format'
import { commandName } from '../host/installed'
import { bytesUpTo } from '../io'
import { failsForAll, labelsSaid, oneByOne, placeTyped } from '../many'
import type { Item, Ran } from '../many'
import { nextTyped } from '../nextTyped'
import { pathSaid } from '../pathSaid'
import { commandOver } from '../toCopy'
import { expandHome, nameFromFile, resolveWhere } from '../where'
import type { Where } from '../where'
import { copiesInFolder, wasRefused } from './copiesInFolder'
import type { CopiesInFolder } from './copiesInFolder'
import { withFilesRead } from './fromFile'

/**
 * `new --from-ops <folder>`: every `<id>.ops.json` of the folder makes the diagram `<id>`, in the order of the
 * ids, but for an original that another file puts inside a shape: that one is first. All of them are read and tried before the first is made, and with `--replace` it is asked of each diagram
 * that stands whether the new one may take its place, so one run says all that is wrong. Where one is refused
 * nothing is made, unless `--skip-refused` asks for the others.
 *
 * The folder may be a stranger's. Its names are listed up to a bound and none of its folders is entered. A file
 * is opened by no link and without waiting for a pipe, and what was read is held, so what is made is what was tried.
 */

/** The most files of operations that one command makes diagrams of. */
export const MOST_FILES = 500

/** The most names of a folder that are looked at. */
const MOST_NAMES = 10_000

/** The most bytes that the files of operations hold together. */
const MOST_BYTES = 64 * 1024 * 1024

const ENDING = '.ops.json'

/** What a folder holds beside the files that are read, by its kind, and how each is counted in a sentence. */
const LEFT_OUT = { links: 'link', hidden: 'hidden name', folders: 'folder', notFiles: 'pipe or device', otherFiles: 'other file' } as const
type LeftOut = Record<keyof typeof LEFT_OUT, number>

/** A file of operations as it was read and tried. */
interface Tried {
  /** The name of the file in the folder. */
  from: string
  /** The id of its diagram; none where the file's name is not one. */
  id?: string
  /** What is said of it: its id, else the name of the file. */
  label: string
  ops: readonly unknown[]
  /** Its operations could not be read. */
  unread: boolean
  /** What the operations had to say when they were tried. */
  warnings: readonly string[]
  /** What they drew, where a dry run is asked of it: it holds a copy of a diagram of the folder, which the workspace does not have as it will be. */
  drawn?: Drawn
  refusals: readonly CliError[]
}

/** What operations drew when they were tried. */
export type Drawn = Pick<ApplyResult, 'doc' | 'results' | 'warnings' | 'next'>

/** Makes one diagram as `new` makes it, by the same door and under the same rules. `asking`: says what would be made, or become of the one that stands, or refuses it, and writes nothing. `drawn`: what the operations drew, in the place of them. */
export type MakeOne = (ctx: Context, made: { id: string; replace: boolean; ops: readonly unknown[]; asking?: boolean; strict?: boolean; drawn?: Drawn }) => Promise<Outcome>

/** The folder that `--from-ops` names; undefined where it names a file, a pipe or nothing that is there. */
export async function folderOfOps({ io }: Context, source: string | undefined): Promise<string | undefined> {
  if (source === undefined || source === '-') return undefined
  const at = path.resolve(io.cwd, expandHome(source, io.home))
  return await stat(at).then((found) => found.isDirectory(), () => false) ? at : undefined
}

/** Refuses the options of `new` that are of one diagram. */
function refuseOfOne(args: Parsed): void {
  const given = args.positionals.length > 0 ? '<name>' : ['id', 'name', 'file', 'if-revision', 'force'].filter((option) => args.values[option] !== undefined).map((option) => `--${option}`)[0]
  if (given !== undefined) throw new UsageError(`${given} is of one diagram, and a folder makes one of each file, with the name of the file as its id: leave it out.`, 'new')
}

/** The names of the files of operations in the folder, and how many other things it holds. */
async function listed(folder: string, named: string): Promise<{ names: string[]; left: LeftOut }> {
  const names: string[] = []
  const left: LeftOut = { links: 0, hidden: 0, folders: 0, notFiles: 0, otherFiles: 0 }
  let looked = 0
  let bytes = 0
  for await (const { name } of await opendir(folder)) {
    looked += 1
    if (looked > MOST_NAMES) throw new CliError(`${named} holds more than ${MOST_NAMES} names, so nothing was made. Lay the files of operations in a folder of their own.`, EXIT.refused)
    if (name.startsWith('.')) {
      left.hidden += 1
      continue
    }
    const found = await lstat(path.join(folder, name)).catch(() => null)
    // A name that is gone since the folder was listed.
    if (found === null) continue
    if (found.isSymbolicLink()) left.links += 1
    else if (found.isDirectory()) left.folders += 1
    else if (!found.isFile()) left.notFiles += 1
    else if (!name.toLowerCase().endsWith(ENDING)) left.otherFiles += 1
    else {
      names.push(name)
      bytes += found.size
      if (names.length > MOST_FILES) throw new CliError(`${named} holds more than ${MOST_FILES} files of operations, so nothing was made: one command makes ${MOST_FILES} diagrams at the most. Lay them in several folders.`, EXIT.refused)
      if (bytes > MOST_BYTES) throw new CliError(`The files of operations in ${named} hold more than ${MOST_BYTES / 1024 / 1024} MB together, so nothing was made. Lay them in several folders.`, EXIT.refused)
    }
  }
  return { names, left }
}

/** The text of a file of the folder: through no link, never waiting for a pipe, and no more of it than the bound. */
async function textIn(folder: string, name: string): Promise<string> {
  const handle = await open(path.join(folder, name), constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0))
  try {
    if (!(await handle.stat()).isFile()) throw new CliError(`${showBare(name)} is no longer a file.`, EXIT.notFound)
    return (await bytesUpTo(handle.createReadStream({ autoClose: false }), MOST_BYTES)).toString('utf8')
  } finally {
    await handle.close()
  }
}

/** The id that a file's name would pass as; undefined where no letter or digit of it can stand in an id. */
const idNear = (stem: string): string | undefined => (/[a-z0-9]/i.test(stem.normalize('NFKD')) ? slugify(stem) : undefined)

/** Why the name of a file makes no id, with the name that would. */
function noIdSaid(stem: string): string {
  const near = idNear(stem)
  const named = near === undefined ? `Name the file by an id, such as bike-shop${ENDING}.` : `Name the file ${near}${ENDING}.`
  return `${show(stem)} cannot be the id of a new diagram: an id has 1 to ${LONGEST_ID} lower-case letters, digits, "-" and "_", and starts with a letter or a digit. ${named}`
}

/** What the workspace has and what it brings: the ids that are taken, and the folder that its packs are read from, where that stands on this computer. */
async function standingIn(where: Where): Promise<{ taken: ReadonlySet<string>; dir?: string }> {
  if (where.kind === 'folder') return { taken: new Set((await where.workspace.list()).map(({ id }) => id)), dir: where.workspace.dir }
  const taken = new Set((await where.client.list()).map(({ id }) => id))
  const dir = where.health.workspace
  if (!(await stat(dir).then((found) => found.isDirectory(), () => false))) return { taken }
  holdPackSetsOf(dir)
  return { taken, dir }
}

/**
 * Reads the files and tries the operations of each, and makes nothing: an original before the diagram that holds
 * its copy, and the others in the order of their ids. `dir`: see `standingIn`; where the
 * workspace stands on another computer its packs are not known here, so the operations are not tried and the
 * server refuses them in their turn. `last`: operations that follow those of every file. `dryRun`: nothing is made
 * afterwards either, so what holds a copy of a diagram of the folder is kept as it was drawn.
 */
async function tried(folder: string, names: readonly string[], { taken, dir }: { taken: ReadonlySet<string>; dir?: string }, { replace, strict, dryRun, last, io }: { replace: boolean; strict: boolean; dryRun: boolean; last: readonly unknown[]; io: Context['io'] }): Promise<{ all: Tried[]; copies: CopiesInFolder }> {
  const files = names.map((from) => {
    const stem = from.slice(0, -ENDING.length)
    return { from, stem, id: isPlainId(stem) ? stem : undefined, near: isPlainId(stem) ? stem : idNear(stem) }
  }).sort((a, b) => byCodeUnit(a.stem, b.stem) || byCodeUnit(a.from, b.from))
  /** The ids that this run makes. */
  const coming = new Set(files.flatMap(({ id }) => id ?? []))
  const hasDiagram = (asked: string): boolean => coming.has(asked) || taken.has(asked)
  /** The other diagram that a text is the id of, or the name that such an id is made from: as the workspace tells a batch, with those of the folder in sight. */
  const otherCalled = (text: string, itself: string): string | undefined => [originalId(text), /[a-z0-9]/i.test(text) ? slugify(text) : null].find((asked): asked is string => asked !== null && asked !== itself && hasDiagram(asked))

  const read: Tried[] = []
  for (const { from, stem, id, near } of files) {
    const refusals: CliError[] = []
    const same = near === undefined ? [] : files.filter((other) => other.near === near)
    if (same.length > 1) refusals.push(new CliError(`${same.length} files would make "${near}": ${showSome(same, (other) => showBare(other.from))}. Give each a name of its own.`, EXIT.refused))
    else if (id === undefined) refusals.push(new CliError(noIdSaid(stem), EXIT.refused))
    else if (taken.has(id) && !replace) refusals.push(new CliError(takenSaid(id, '--replace puts this one in its place, and undo brings the earlier one back. Or give the file another name.'), EXIT.refused))
    let ops: unknown[] | undefined
    try {
      ops = [...(await withFilesRead(readOps(await textIn(folder, from), showBare(from)), folder, io)), ...last]
    } catch (error) {
      refusals.push(refusalOf(error))
    }
    read.push({ from, id, label: id ?? showBare(from), ops: ops ?? [], unread: ops === undefined, warnings: [], refusals })
  }

  /** What a file is known by among the copies: its id, or its whole name, which is no id. */
  const keyOf = ({ id, from }: Tried): string => id ?? from
  const copies = copiesInFolder(read.map((file) => ({ id: keyOf(file), ops: file.ops })))
  const workspace = dir === undefined ? undefined : new Workspace(dir)
  /** The file with what its operations have to say and draw, or refused. They are not tried where the packs of the workspace are not known here. */
  const trial = async (file: Tried): Promise<Tried> => {
    if (dir === undefined || workspace === undefined || file.unread) return file
    const { from, ops, refusals } = file
    const [key, itself] = [keyOf(file), file.id ?? from.slice(0, -ENDING.length)]
    copies.drop(key)
    try {
      const originals = await copies.read(key, ops, workspace, (one) => !replace && taken.has(one))
      const { doc, results, warnings } = withEqualJoined(createFromOps(nameFromFile(itself), ops, { packsOf: dir, brands: brandsOf(dir), hasDiagram, diagramCalled: (text) => otherCalled(text, itself), originals, strict }))
      if (refusals.length > 0) return file
      // The workspace cannot be asked of a copy whose original is still to be made: it is handed what was drawn.
      const asked = copies.of(key).length > 0 && (dryRun || taken.has(key))
      copies.hold(key, doc, asked)
      return { ...file, warnings, ...(asked && { drawn: { doc, results, warnings } }) }
    } catch (error) {
      // Whatever is wrong with it, it is a refusal of that file: the command line is right, and the others go on.
      return { ...file, refusals: [...refusals, refusalOf(error)] }
    }
  }

  const byKey = new Map(read.map((file) => [keyOf(file), file]))
  // A link to a diagram of this folder that is refused leads nowhere, and neither does a copy of one: those that
  // are made are asked again, and once more where one of them is refused then.
  let standing: Tried[] = []
  for (const key of copies.order) {
    const file = byKey.get(key) as Tried
    const ring = copies.ring(key)
    standing.push(ring === undefined ? await trial(file) : { ...file, refusals: [...file.refusals, new CliError(ring, EXIT.refused)] })
  }
  for (;;) {
    const gone = standing.flatMap(({ id, refusals }) => (refusals.length > 0 && id !== undefined && coming.has(id) ? [id] : []))
    if (gone.length === 0) return { all: standing, copies }
    for (const id of gone) coming.delete(id)
    const again: Tried[] = []
    for (const file of standing) again.push(file.refusals.length > 0 || file.id === undefined ? file : await trial(file))
    standing = again
  }
}

/** What was thrown, as the refusal of one file. */
function refusalOf(error: unknown): CliError {
  const { message, details } = toCliError(error)
  return new CliError(message, EXIT.refused, details)
}

/**
 * The files with what `ask` refuses of those whose diagram stands: one question for each, and none for a file that
 * is refused already.
 * @throws CliError where no answer comes, as every other question would meet the same
 */
async function askedInPlace(files: readonly Tried[], taken: ReadonlySet<string>, ask: (file: Tried & { id: string }) => Promise<unknown>): Promise<Tried[]> {
  const asked: Tried[] = []
  for (const file of files) {
    const { id, refusals } = file
    const refusal = id === undefined || !taken.has(id) || refusals.length > 0 ? undefined : await ask({ ...file, id }).then(() => undefined, toCliError)
    if (refusal !== undefined && failsForAll(refusal)) throw refusal
    asked.push(refusal === undefined ? file : { ...file, refusals: [refusal] })
  }
  return asked
}

/** All that is wrong with a file, as one refusal. That no diagram was made is left to the line that counts them all, and under --json to the `ok` of the file. */
function asOne(refusals: readonly CliError[]): CliError {
  const { made: _none, ...details } = Object.assign({}, ...refusals.map((refusal) => refusal.details)) as Record<string, unknown>
  return new CliError(refusals.map(({ message }) => withoutEnd(message)).join(' '), refusals[0].exit, details)
}

/** How many things of the folder were left out. `told`: the sentence beside it says already which files are read. */
function leftSaid(left: LeftOut, told = false): string[] {
  const parts = (Object.keys(LEFT_OUT) as Array<keyof LeftOut>).filter((kind) => left[kind] > 0).map((kind) => plural(left[kind], LEFT_OUT[kind]))
  return parts.length === 0 ? [] : [`Left out of the folder: ${parts.join(', ')}.${left.otherFiles > 0 && !told ? ` Only files whose names end in ${ENDING} are read.` : ''}`]
}

/** What `new` answers of one diagram, as far as its line says it. */
interface MadeOne {
  created?: boolean
  changed?: boolean
  before?: DocumentSummary
  gone?: Gone
  summary: DocumentSummary
}

/** What was made of one file, from the answer of `new`. */
function madeSaid({ created, changed, before, gone, summary }: MadeOne): string {
  if (created !== false || before === undefined) return `created (${counts(summary)})`
  return changed === false ? 'is this drawing already, nothing was written' : `replaced (now ${counts(summary)}; before: ${show(before.name)}, ${counts(before)}${gone ? `; ${goneClause(gone, 'it', 'this one')}` : ''})`
}

/** The same of a dry run. */
function wouldBeSaid({ created, changed, before, gone, summary }: MadeOne): string {
  if (created !== false || before === undefined) return `would hold ${counts(summary)}`
  return changed === false ? 'is this drawing already, nothing would be written' : `would be replaced (then ${counts(summary)}; now: ${show(before.name)}, ${counts(before)}${gone ? `; ${goneClause(gone, 'it', 'the new one')}` : ''})`
}

/** The answer where a file was refused and nothing was made: every refusal, and what to type next. */
function nothingMade({ io, json }: Context, all: readonly Tried[], left: LeftOut, replace: boolean): Outcome {
  const refused = all.filter(({ refusals }) => refusals.length > 0).map(({ id, from, label, refusals }) => ({ id, from, label, refusal: asOne(refusals) }))
  if (!json) for (const { label, refusal } of refused) io.out(`${label}: not done: ${refusal.message}`)
  const good = all.filter(({ refusals }) => refusals.length === 0)
  const others = good.length === 0 ? '' : `, or add --skip-refused to make the other ${good.length}`
  return {
    json: {
      made: false,
      of: all.length,
      done: 0,
      failed: refused.length,
      wouldMake: good.map(({ id }) => id),
      leftOut: left,
      results: refused.map(({ id, from, refusal }) => ({ ...(id === undefined ? {} : { id }), from, ok: false, error: refusal.message, exit: refusal.exit, ...refusal.details })),
    },
    text: [
      ...leftSaid(left),
      `Nothing was made${replace ? ' or replaced' : ''}: ${refused.length} of ${plural(all.length, 'file')} ${refused.length === 1 ? 'was' : 'were'} refused (${labelsSaid(refused.map(({ label }) => label))}). Mend ${refused.length === 1 ? 'it' : 'them'} and run the same command again${others}.`,
    ].join('\n'),
    exit: refused[0].refusal.exit,
  }
}

/** Said where `strict` refused a file and the workspace is on another computer: no file is tried here with the others in sight. */
const linksThereSaid = (dryRun: boolean, replace: boolean): string =>
  `The workspace is on another computer: there a link to a diagram of this folder is a warning until that diagram is made.${dryRun ? '' : ` Where that was all, run the same command again${replace ? '' : ' with --replace'}.`}`

/** Said of a dry run there that was refused a copy. */
const COPIES_THERE = 'The workspace is on another computer: there a copy of a diagram of this folder is tried once that diagram is made.'

/**
 * What became of the diagram of a file that has no answer: `none`, a refusal or a server that was never reached;
 * `written`, by a server of an earlier version, though it was only to be tried, or only without a warning; `unknown`,
 * where the failure may have come after the writing, as where the connection ended or the disk failed.
 */
type Became = 'none' | 'written' | 'unknown'

function becameOf(error: unknown): Became {
  if (error instanceof ServerOlder) return error.wrote ? 'written' : 'none'
  if (error instanceof ServerUnreachable) return error.reached ? 'unknown' : 'none'
  const { exit } = toCliError(error)
  return exit === EXIT.failed || exit === EXIT.unavailable ? 'unknown' : 'none'
}

/** How a run over the folder is told at its end. */
interface FolderRun {
  left: LeftOut
  dryRun: boolean
  replace: boolean
  /** True where `strict` was asked of a workspace on another computer. */
  strictFar: boolean
  /** The files that hold a copy of a diagram of the folder, where the workspace is on another computer. */
  copiesFar: ReadonlySet<string>
  /** The ids whose drawing was replaced. */
  replaced: readonly string[]
  /** How many of the drawings stood there already, so that nothing was written. */
  alike: number
  /** The files of which no diagram stood before the run, and none was seen made. */
  missing: ReadonlySet<string>
  /** Of each file that has no answer, what became of it. */
  became: ReadonlyMap<string, Became>
  /** The place as it was typed. */
  place: string
}

/** The last lines of a run: what was left out, what to know of a link or an undo, and how many were made. */
function endSaid({ of, done, failed, notTried }: Ran, { left, dryRun, replace, strictFar, copiesFar, replaced, alike, missing, became, place }: FolderRun): string {
  const those = (one: Became): string[] => failed.filter((label) => (became.get(label) ?? 'none') === one)
  const [none, written, unknown] = [those('none'), those('written'), those('unknown')]
  const about = [...leftSaid(left), ...(strictFar && none.length > 0 ? [linksThereSaid(dryRun, replace)] : []), ...(dryRun && none.some((label) => copiesFar.has(label)) ? [COPIES_THERE] : [])]
  const rest = notTried > 0 ? ` ${notTried} not tried.` : ''
  if (dryRun) {
    const said = written.length > 0 ? `This was no dry run: the server wrote ${labelsSaid(written)}.` : `Dry run: nothing was made. ${done} of ${plural(of, 'file')} can be made.`
    return [...about, `${said}${none.length > 0 ? ` Refused: ${labelsSaid(none)}.` : ''}${unknown.length > 0 ? ` No answer for: ${labelsSaid(unknown)}.` : ''}${rest}`].join('\n')
  }
  const gone = none.filter((label) => missing.has(label))
  const finds = gone.length === 0 ? '' : ` A command on ${gone.length < none.length ? labelsSaid(gone) : gone.length === 1 ? 'it' : 'one of them'} finds no diagram.`
  return [
    ...about,
    ...(replaced.length > 0 ? [`What was changed by hand in a diagram that was replaced is in its earlier state: ${commandName()} undo ${replaced[0]}${place}`] : []),
    ...(unknown.length > 0 ? [`Not known whether it was written: ${labelsSaid(unknown)}. To see what stands there: ${commandOver('outline', unknown[0])}${place}`] : []),
    [
      `Made ${done - alike} of ${of}${alike > 0 ? `, ${alike} already there` : ''}.`,
      ...(written.length > 0 ? [`Written, but not held to --strict: ${labelsSaid(written)}.`] : []),
      ...(unknown.length > 0 ? [`Not known: ${labelsSaid(unknown)}.`] : []),
      ...(none.length > 0 ? [`Not made: ${labelsSaid(none)}.${finds}`] : []),
    ].join(' ') + rest,
  ].join('\n')
}

/** Makes a diagram of each file of operations in the folder. `last`: operations that follow those of every file. */
export async function newFromFolder(ctx: Context, args: Parsed, folder: string, last: readonly unknown[], make: MakeOne): Promise<Outcome> {
  refuseOfOne(args)
  const replace = flag(args, 'replace') === true
  const strict = flag(args, 'strict') === true
  const dryRun = flag(args, 'dry-run') === true
  const named = pathSaid(folder)
  const { names, left } = await listed(folder, named)
  if (names.length === 0) {
    throw new CliError([`No file in ${named} ends in ${ENDING}, so nothing was made. A file holds the operations of one diagram and is named by its id: orders${ENDING}.`, ...leftSaid(left, true)].join(' '), EXIT.notFound)
  }
  const where = await resolveWhere(ctx.globals, ctx.io)
  const standing = await standingIn(where)
  // All go to the place that was asked what stands there, also where its server ends meanwhile.
  const there: Context = { ...ctx, globals: where.kind === 'server' ? { server: where.client.url } : { dir: where.workspace.dir } }
  const { all: read, copies } = await tried(folder, names, standing, { replace, strict, dryRun, last, io: ctx.io })
  const all = replace ? await askedInPlace(read, standing.taken, ({ id, ops, drawn }) => make(there, { id, replace, ops, drawn, asking: true })) : read
  if (!flag(args, 'skip-refused') && all.some(({ refusals }) => refusals.length > 0)) return nothingMade(ctx, all, left, replace)

  const replaced: string[] = []
  let alike = 0
  const missing = new Set(all.filter(({ id }) => id === undefined || !standing.taken.has(id)).map(({ label }) => label))
  const became = new Map<string, Became>()
  const copiesFar = new Set(standing.dir === undefined ? all.filter(({ id }) => id !== undefined && copies.of(id).length > 0).map(({ label }) => label) : [])
  const items = all.map(({ id, from, label, ops, drawn, warnings, refusals }): Item => ({
    label,
    named: { ...(id === undefined ? {} : { id }), from },
    run: async () => {
      if (id === undefined || refusals.length > 0) throw asOne(refusals)
      const lost = dryRun ? undefined : copies.of(id).find((one) => became.has(one))
      if (lost !== undefined) throw wasRefused(lost, 'not made')
      // Where the operations were tried here, their warnings were judged with every diagram of the folder in sight.
      const { json } = await make(there, { id, replace, ops, ...(dryRun && { drawn }), asking: dryRun, strict: strict && standing.dir === undefined }).catch((error: unknown) => {
        became.set(label, becameOf(error))
        throw asOne([toCliError(error)])
      })
      const answer = json as MadeOne & { warnings?: readonly string[] }
      missing.delete(label)
      if (answer.created === false) {
        if (answer.changed === false) alike += 1
        else replaced.push(id)
      }
      const said = standing.dir === undefined ? (answer.warnings ?? []) : warnings
      return { json: { ...answer, warnings: said }, text: dryRun ? wouldBeSaid(answer) : madeSaid(answer), warnings: said }
    },
  }))
  const place = placeTyped(ctx.globals)
  const ran = await oneByOne(ctx, items, (counted) => endSaid(counted, { left, dryRun, replace, strictFar: strict && standing.dir === undefined, copiesFar, replaced, alike, missing, became, place }))
  return { ...ran, ...(!dryRun && (ran.json as { done: number }).done > 0 && { next: nextTyped({ id: 'check-all' }, '', place) }), json: { ...(ran.json as Record<string, unknown>), leftOut: left, ...(dryRun && { dryRun, made: [...became.values()].includes('written') }) } }
}
