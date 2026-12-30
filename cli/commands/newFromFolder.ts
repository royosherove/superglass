import { constants } from 'node:fs'
import { lstat, open, opendir, stat } from 'node:fs/promises'
import path from 'node:path'
import { slugify } from '../../server'
import { brandsOf } from '../../server/brands'
import { holdPackSetsOf } from '../../server/packs'
import { createFromOps } from '../../src/api'
import type { DocumentSummary } from '../../src/api'
import { withEqualJoined } from '../../src/api/equalWarnings'
import { isPlainId, LONGEST_ID, show, showBare, showSome } from '../../src/api/fields'
import { withoutEnd } from '../../src/api/refusedEnds'
import { takenSaid } from '../../src/api/takenId'
import { byCodeUnit } from '../../src/openFactory'
import { flag, readOps } from '../args'
import type { Parsed } from '../args'
import type { Context, Outcome } from '../command'
import { CliError, EXIT, toCliError, UsageError } from '../errors'
import { counts, plural } from '../format'
import { commandName } from '../host/installed'
import { bytesUpTo } from '../io'
import { failsForAll, labelsSaid, oneByOne, placeTyped } from '../many'
import type { Item } from '../many'
import { nextTyped } from '../nextTyped'
import { pathSaid } from '../pathSaid'
import { expandHome, resolveWhere } from '../where'
import type { Where } from '../where'

/**
 * `new --from-ops <folder>`: every `<id>.ops.json` of the folder makes the diagram `<id>`, in the order of the
 * ids. All of them are read and tried before the first is made, and with `--replace` it is asked of each diagram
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
  /** What the operations had to say when they were tried. */
  warnings: readonly string[]
  refusals: readonly CliError[]
}

/** Makes one diagram as `new` makes it, by the same door and under the same rules. `asking`: says what would be made, or become of the one that stands, or refuses it, and writes nothing. */
export type MakeOne = (ctx: Context, made: { id: string; replace: boolean; ops: readonly unknown[]; asking?: boolean; strict?: boolean }) => Promise<Outcome>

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
 * Reads the files and tries the operations of each, and makes nothing. `dir`: see `standingIn`; where the
 * workspace stands on another computer its packs are not known here, so the operations are not tried and the
 * server refuses them in their turn. `last`: operations that follow those of every file.
 */
async function tried(folder: string, names: readonly string[], { taken, dir }: { taken: ReadonlySet<string>; dir?: string }, { replace, strict, last }: { replace: boolean; strict: boolean; last: readonly unknown[] }): Promise<Tried[]> {
  const files = names.map((from) => {
    const stem = from.slice(0, -ENDING.length)
    return { from, stem, id: isPlainId(stem) ? stem : undefined, near: isPlainId(stem) ? stem : idNear(stem) }
  }).sort((a, b) => byCodeUnit(a.stem, b.stem) || byCodeUnit(a.from, b.from))
  /** The ids that this run makes. */
  const coming = new Set(files.flatMap(({ id }) => id ?? []))
  const built = (id: string, ops: readonly unknown[]): string[] => (dir === undefined ? [] : withEqualJoined(createFromOps(id, ops, { packsOf: dir, brands: brandsOf(dir), hasDiagram: (asked) => coming.has(asked) || taken.has(asked), strict })).warnings)

  const all: Tried[] = []
  for (const { from, stem, id, near } of files) {
    const refusals: CliError[] = []
    const same = near === undefined ? [] : files.filter((other) => other.near === near)
    if (same.length > 1) refusals.push(new CliError(`${same.length} files would make "${near}": ${showSome(same, (other) => showBare(other.from))}. Give each a name of its own.`, EXIT.refused))
    else if (id === undefined) refusals.push(new CliError(noIdSaid(stem), EXIT.refused))
    else if (taken.has(id) && !replace) refusals.push(new CliError(takenSaid(id, '--replace puts this one in its place, and undo brings the earlier one back. Or give the file another name.'), EXIT.refused))
    let ops: unknown[] = []
    let warnings: string[] = []
    try {
      ops = [...readOps(await textIn(folder, from), showBare(from)), ...last]
      warnings = built(id ?? stem, ops)
    } catch (error) {
      // Whatever is wrong with it, it is a refusal of that file: the command line is right, and the others go on.
      const { message, details } = toCliError(error)
      refusals.push(new CliError(message, EXIT.refused, details))
    }
    all.push({ from, id, label: id ?? showBare(from), ops, warnings, refusals })
  }
  // A link to a diagram of this folder that is refused leads nowhere: those that are made are asked again, and
  // once more where `strict` then refuses one of them.
  let standing = all
  for (;;) {
    const gone = standing.flatMap(({ id, refusals }) => (refusals.length > 0 && id !== undefined && coming.has(id) ? [id] : []))
    if (gone.length === 0) return standing
    for (const id of gone) coming.delete(id)
    standing = standing.map((file) => (file.refusals.length > 0 || file.id === undefined ? file : triedAgain(file, () => built(file.id ?? '', file.ops))))
  }
}

/** A file whose operations are tried once more: with what they have to say now, or refused. */
function triedAgain(file: Tried, built: () => readonly string[]): Tried {
  try {
    return { ...file, warnings: built() }
  } catch (error) {
    const { message, details } = toCliError(error)
    return { ...file, refusals: [new CliError(message, EXIT.refused, details)] }
  }
}

/**
 * The files with what `ask` refuses of those whose diagram stands: one question for each, and none for a file that
 * is refused already.
 * @throws CliError where no answer comes, as every other question would meet the same
 */
async function askedInPlace(files: readonly Tried[], taken: ReadonlySet<string>, ask: (id: string, ops: readonly unknown[]) => Promise<unknown>): Promise<Tried[]> {
  const asked: Tried[] = []
  for (const file of files) {
    const { id, ops, refusals } = file
    const refusal = id === undefined || !taken.has(id) || refusals.length > 0 ? undefined : await ask(id, ops).then(() => undefined, toCliError)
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

/** What was made of one file, from the answer of `new`. */
function madeSaid({ created, changed, before, summary }: { created?: boolean; changed?: boolean; before?: DocumentSummary; summary: DocumentSummary }): string {
  if (created !== false || before === undefined) return `created (${counts(summary)})`
  return changed === false ? 'is this drawing already, nothing was written' : `replaced (now ${counts(summary)}; before: ${show(before.name)}, ${counts(before)})`
}

/** The same of a dry run. */
function wouldBeSaid({ created, changed, before, summary }: Parameters<typeof madeSaid>[0]): string {
  if (created !== false || before === undefined) return `would hold ${counts(summary)}`
  return changed === false ? 'is this drawing already, nothing would be written' : `would be replaced (then ${counts(summary)}; now: ${show(before.name)}, ${counts(before)})`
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
  const read = await tried(folder, names, standing, { replace, strict, last })
  const all = replace ? await askedInPlace(read, standing.taken, (id, ops) => make(there, { id, replace, ops, asking: true })) : read
  if (!flag(args, 'skip-refused') && all.some(({ refusals }) => refusals.length > 0)) return nothingMade(ctx, all, left, replace)

  const replaced: string[] = []
  /** How many of the drawings stood there already, so that nothing was written. */
  let alike = 0
  /** The files of which no diagram stands when the run ends. */
  const missing = new Set(all.filter(({ id }) => id === undefined || !standing.taken.has(id)).map(({ label }) => label))
  const items = all.map(({ id, from, label, ops, warnings, refusals }): Item => ({
    label,
    named: { ...(id === undefined ? {} : { id }), from },
    run: async () => {
      if (id === undefined || refusals.length > 0) throw asOne(refusals)
      // Where the operations were tried here, their warnings were judged with every diagram of the folder in sight.
      const { json } = await make(there, { id, replace, ops, asking: dryRun, strict: strict && standing.dir === undefined }).catch((error: unknown) => {
        throw asOne([toCliError(error)])
      })
      const answer = json as Parameters<typeof madeSaid>[0] & { warnings?: readonly string[] }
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
  const ran = await oneByOne(ctx, items, ({ of, done, failed, notTried }) => {
    if (dryRun) return [...leftSaid(left), `Dry run: nothing was made. ${done} of ${plural(of, 'file')} can be made.${failed.length > 0 ? ` Refused: ${labelsSaid(failed)}.` : ''}${notTried > 0 ? ` ${notTried} not tried.` : ''}`].join('\n')
    const gone = failed.filter((label) => missing.has(label))
    const none = gone.length === 0 ? '' : ` A command on ${gone.length < failed.length ? labelsSaid(gone) : gone.length === 1 ? 'it' : 'one of them'} finds no diagram.`
    return [
      ...leftSaid(left),
      ...(replaced.length > 0 ? [`What was changed by hand in a diagram that was replaced is in its earlier state: ${commandName()} undo ${replaced[0]}${place}`] : []),
      `Made ${done - alike} of ${of}${alike > 0 ? `, ${alike} already there` : ''}.${failed.length > 0 ? ` Not made: ${labelsSaid(failed)}.${none}` : ''}${notTried > 0 ? ` ${notTried} not tried.` : ''}`,
    ].join('\n')
  })
  return { ...ran, ...(!dryRun && (ran.json as { done: number }).done > 0 && { next: nextTyped({ id: 'check-all' }, '', place) }), json: { ...(ran.json as Record<string, unknown>), leftOut: left, ...(dryRun && { dryRun, made: false }) } }
}
