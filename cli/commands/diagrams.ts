import path from 'node:path'
import { diagramFile, refuseSecondFile, Workspace, WorkspaceError } from '../../server'
import type { DiagramInfo } from '../../server'
import { listCopies } from '../../server/linkedCopies'
import { copiesSaid } from '../../server/linkedList'
import { brandsOf } from '../../server/brands'
import { applyOps, createFromOps, describeCheck, describeDocument, describeFindings, readCheckAsked, summarize } from '../../src/api'
import type { CheckReport, DocumentSummary, FactoryProblemInfo, OpResult } from '../../src/api'
import { explainsOffer, notReadAsFactory } from '../../src/factory/whileQuiet'
import { idToCopy, isPlainId, LONGEST_FOUND_ID, show, showBare, showId } from '../../src/api/fields'
import { copiesBehindSaid, readCopies } from '../../src/api/copiesCheck'
import type { CopiesBehind } from '../../src/api/copiesCheck'
import { withEqualJoined } from '../../src/api/equalWarnings'
import { readNext } from '../../src/api/next'
import type { NextFacts } from '../../src/api/next'
import { otherNameSaid } from '../../src/api/otherName'
import type { OtherNamed } from '../../src/api/otherName'
import { goneClause, goneSaid, readGone } from '../../src/api/goneWith'
import type { Gone } from '../../src/api/goneWith'
import { runningAt } from '../../src/api/runningAt.mjs'
import { endedWith, NONE_MADE, NONE_REPLACED } from '../../src/api/refusedEnds'
import { otherIdSaid, takenSaid } from '../../src/api/takenId'
import { variableSet, variableValue, variableWritten } from '../../src/api/variables.mjs'
import { fileNameParts } from '../../src/model/fileEnds'
import { cutTo } from '../../src/model/line'
import { cleanText, documentAnswered, LIMITS, serializeDocument } from '../../src/model/validate'
import { NAME, TECH } from '../../src/name.mjs'
import { drawnKeepingItsFolder, factoryDrawing, notKept } from '../../src/api/openFactory'
import { oneReadingOnly, PAGE_NEEDS_THE_FILE, readingNeedsTheFile } from '../../src/drawio/words'
import { acrossFiles, acrossFilesAnswer, acrossFilesSaid, FACTORY_FILE, FACTORY_WITH_NO_NAME, factoryHolds, factorySummed, filesRefusedSaid, folderNamed, folderSaid, keptSaid, linesLeftSaid, looksSecret, looksSecretSaid, notListedSaid, NOTHING_MADE, notWhole, readFactory, refusedSaid, staysSaid, tooLargeSaid, unreadable, USAGE, warningsSaid, withoutUnread, wordDrawn } from '../../src/openFactory'
import type { AcrossFiles, Factory, FactoryTree, NotRead } from '../../src/openFactory'
import { specAnswer, specChecked, specSaid } from '../../src/openFactory/schema'
import type { SpecChecked } from '../../src/openFactory/schema'
import { flag, list, number, readOps, text } from '../args'
import type { Parsed } from '../args'
import { openInBrowser, openerIsOff } from '../browser'
import { ArchClient, defaultServerUrl } from '../client'
import type { CreatedDiagram, ReplacingDoor } from '../client'
import { DIAGRAM_ARGUMENT, GLOBAL_HELP, identity } from '../command'
import type { Command, Context, Outcome } from '../command'
import { CliError, EXIT, toCliError, UsageError } from '../errors'
import { readFactoryFolder } from '../factoryFolder'
import { fileExists, readSource, sameFolder, writeDiagramFile } from '../files'
import { counts, jsonPrinted, plural, resultLine, sentence, table } from '../format'
import { serverLookedAt, startedApp } from '../host/found'
import { commandName, webAppWords } from '../host/installed'
import { stopLine } from '../host/words'
import { asksSeveral, diagramsAsked, folderTyped, labelsSaid, MOST_NAMED, oneAsked, oneByOne, placeTyped, SEVERAL_OPTIONS } from '../many'
import { afterMaking } from '../newDiagram'
import { openOnce } from '../openOnce'
import { LONGEST_PATH, pathSaid } from '../pathSaid'
import { nextTyped } from '../nextTyped'
import { commandOver, toCopy } from '../toCopy'
import { copiesOfFileFollow, describeWhere, expandHome, fileStem, nameFromFile, noRevisions, openDiagram, originalsBeside, replaceFile, resolveWhere, shown } from '../where'
import type { DiagramHandle, Where } from '../where'
import { asTyped, fixAnswer, fixFound, fixLine, fixSaid, foundAgain, severalFixedSaid, triedSaid, typedAgain, typedOf } from './checkFix'
import type { FixedOne, Fixing } from './checkFix'
import { folderBeside, withFilesRead } from './fromFile'
import { AS_SANKEY, AS_SHAPES, askEachPage, drawnOf, lookedAt, madeOf, makeEachPage, NAMES_A_FILE, readDrawioFileOf, readingFlag, refuseOneNameForSeveral, refuseReplacingItself, refuseWhatMakes } from './newFromDrawio'
import type { DrawioPageRead, PageAnswer } from './newFromDrawio'
import { FROM_READS, readFileOf } from './newFromFile'
import { folderOfOps, newFromFolder } from './newFromFolder'
import type { Drawn } from './newFromFolder'
import { responseCommand } from './response'
import { threatsCommand } from './threats'

/** The commands that deal in whole diagrams: list, new, show, outline, delete, open, status. */

function age(iso: string): string {
  const then = Date.parse(iso)
  return Number.isFinite(then) && then > 0 ? new Date(then).toISOString().replace('T', ' ').slice(0, 16) : ''
}

/** `list --linked`: the copies of linked diagrams that the workspace keeps, as the running server says them, or read from the folder where none runs. */
async function keptLinked(where: Where): Promise<Outcome> {
  const place = describeWhere(where)
  if (where.kind === 'server') {
    const { copies, more, text } = await where.client.keptLinked()
    return { json: { server: place, workspace: where.health.workspace, copies, more }, text }
  }
  const listed = listCopies(where.workspace.dir)
  return { json: { workspace: place, ...listed }, text: copiesSaid(listed) }
}

const listCommand: Command = {
  name: 'list',
  group: 'Diagrams',
  summary: 'list the diagrams in the workspace',
  usage: `${NAME.command} list [options]`,
  help: `Lists the diagrams of the workspace: the running server's, or the workspace folder when no server is running.

Options
  --linked               list the copies of linked diagrams that the workspace keeps instead: the host,
                         the time of the download and the size of each. Only a person can forget a copy.

${GLOBAL_HELP}

Examples
  ${NAME.command} list
  ${NAME.command} list --dir ~/diagrams --json
  ${NAME.command} list --linked`,
  options: { linked: { type: 'boolean' } },
  positionals: [0, 0],
  run: async (ctx, args) => {
    const where = await resolveWhere(ctx.globals, ctx.io)
    if (flag(args, 'linked')) return keptLinked(where)
    const diagrams: DiagramInfo[] = where.kind === 'server' ? await where.client.list() : await where.workspace.list()
    const place = describeWhere(where)
    const json = where.kind === 'server' ? { server: place, workspace: where.health.workspace, diagrams } : { workspace: place, diagrams }
    if (diagrams.length === 0) {
      return { json, text: `No diagrams yet ${where.kind === 'server' ? 'on' : 'in'} ${place}.`, next: nextTyped({ id: 'first-diagram' }, '', placeTyped(ctx.globals)) }
    }
    const rows = diagrams.map((d) =>
      d.error ? [idToCopy(d.id), '(cannot be read)', '', '', '', d.error] : [idToCopy(d.id), showBare(d.name), String(d.layers), String(d.shapes), String(d.connectors), age(d.modified)],
    )
    return {
      json,
      text: `${plural(diagrams.length, 'diagram')} ${where.kind === 'server' ? 'on' : 'in'} ${place}\n\n${table(['ID', 'NAME', 'LAYERS', 'SHAPES', 'CONNECTORS', 'MODIFIED (UTC)'], rows)}`,
    }
  },
}

interface Made {
  json: Record<string, unknown>
  where: string
  summary: DocumentSummary
  results?: OpResult[]
  warnings: string[]
  hint: string
  /** The drawing as a line to copy names it. */
  drawing: string
  next?: NextFacts
  /** Said where the id made from the name was taken: that one, and the one it got. */
  otherId?: string[]
  /** With --replace: the place of another drawing that this one took. */
  replaced?: Replaced
}

/** What stood where a new drawing was laid with --replace. */
interface Replaced {
  before: DocumentSummary
  /** What of its stories and explanations is not in the new one. */
  gone?: Gone
  /** False where the drawing that stood is this one: nothing was written. */
  changed: boolean
  /** The diagram as "undo" takes it. */
  undo: string
  /** The diagrams that hold a copy of the one that stood and are behind it now, with the line that says so. */
  copies?: CopiesBehind & { say: string }
}

const copiesTyped = (copies: CopiesBehind | undefined, place: string): Replaced['copies'] => copies && { ...copies, say: copiesBehindSaid(copies, { door: 'cli', command: commandName(), place }) }

/** What --replace says of an id that is taken, and how a refusal names the option. */
const REPLACES: ReplacingDoor = { replace: '--replace', taken: '--replace puts this one in its place, and undo brings the earlier one back. Or give another --id.' }

/** What an answer to --replace says under --json: the same three words from a server, a folder and a file. */
const replacedAnswer = (replace: boolean, replaced: Replaced | undefined): Record<string, unknown> =>
  replace ? { created: replaced === undefined, changed: replaced?.changed ?? true, ...(replaced && { before: replaced.before }), ...(replaced?.gone && { gone: replaced.gone }), ...(replaced?.copies && { copies: replaced.copies }) } : {}

/** The key of an answer under --json that says which id was taken, where it was. */
const takenKey = ({ taken }: { taken?: string }): { taken?: string } => (taken === undefined ? {} : { taken })

/** The lines about a diagram that was made, or that went in the place of another: what became of it, and the way back. `hint` follows them where something was written. */
function doneSaid({ where, summary, otherId = [], replaced }: Made): string[] {
  if (replaced === undefined) return [`Created ${where} (${counts(summary)})`, ...otherId]
  if (!replaced.changed) return [`${where} is this drawing already: nothing was written.`]
  return [`Replaced ${where}: ${counts(summary)} (before: ${show(replaced.before.name)}, ${counts(replaced.before)}).`, `What was changed in it by hand is in the earlier state: ${commandName()} undo ${replaced.undo}`, ...(replaced.gone ? [goneSaid(replaced.gone)] : []), ...(replaced.copies ? [replaced.copies.say] : [])]
}

/** What was put inside which shape, a line for each copy that the operations of a new drawing took: which diagram it is now, and what stayed in the original. */
const copiedSaid = ({ results = [], replaced }: Made): string[] => (replaced?.changed === false ? [] : results.filter(({ op }) => op === 'insertDiagram').map((result) => sentence(resultLine(result))))

/** What a dry run says of a diagram: what would be made, or stand in the place of another. */
function wouldSay({ where, summary, otherId = [], replaced }: Made): string {
  if (replaced === undefined) return ['Dry run: nothing was made. It would hold ' + counts(summary) + '.', ...otherId].join('\n')
  return replaced.changed ? `Dry run: nothing was replaced. ${where} would hold ${counts(summary)} (now: ${show(replaced.before.name)}, ${counts(replaced.before)}).${replaced.gone ? ` ${goneClause(replaced.gone, 'it', 'the new one')}.` : ''}` : `Dry run: ${where} is this drawing already, so nothing would be written.`
}

/** The keys that say what was tried, under --json: no revision and no address, since nothing is there to open. */
function wouldBe({ url: _url, revision: _revision, tabsTold: _told, ...named }: Record<string, unknown>): Record<string, unknown> {
  return { ...named, dryRun: true, made: false }
}

/** A diagram's id in a line to copy: bare where it is plain. */
const idInALine = (id: string): string => (isPlainId(id) ? id : toCopy(id, '<the diagram>', LONGEST_FOUND_ID))

/**
 * The command line of `new` that was typed, as a line to copy, with `turned` in the place of its options: one that
 * is undefined there is left out. A word that no shell hands on as it is gives way to what belongs there.
 */
function newTypedAgain(args: Parsed, turned: Record<string, string | undefined>): string {
  const word = (value: string, place: string): string => (value === '-' || isPlainId(value) ? value : toCopy(value, place, LONGEST_PATH))
  const options = Object.entries({ ...args.values, ...turned }).flatMap(([option, value]) =>
    [value].flat().map((one) => (one === undefined || one === false ? '' : one === true ? `--${option}` : `--${option} ${word(one, `<${option}>`)}`)),
  )
  return [commandName(), 'new', ...args.positionals.map((name) => toCopy(name, '<the name>', LONGEST_PATH)), ...options].filter((part) => part !== '').join(' ')
}

/** The two ways on where the id of the name is that of a diagram that is called otherwise, each a line to copy. `page`: the one of several that is made so, alone. */
function waysPast({ id, freeId }: OtherNamed, args: Parsed, page: number | undefined): string {
  const alone = page === undefined ? {} : { page: String(page), 'from-drawio': text(args, 'from-drawio') ?? text(args, 'from'), from: undefined }
  return [
    ...(page === undefined ? [] : ['Make each page with a line of its own.']),
    `To replace it: ${newTypedAgain(args, { ...alone, id: idInALine(id) })}`,
    `To make a new one: ${newTypedAgain(args, { ...alone, replace: undefined, 'if-revision': undefined, id: idInALine(freeId) })}`,
  ].join('\n')
}

/** A diagram of the workspace as "undo" takes it, by the id that was answered and with the place where the command line named one: typed as it stands, the line reaches the same diagram. */
function undoInPlace(answered: string, { dir, server }: Context['globals']): string {
  const id = idInALine(answered)
  if (server !== undefined) return `${id} --server ${toCopy(server, '<the address>', LONGEST_PATH)}`
  return dir === undefined ? id : `${id} --dir ${toCopy(dir, '<the folder>', LONGEST_PATH)}`
}

/** Refuses the options of `new` that say how an earlier drawing gives way where they do not go together. */
function refuseWaysToReplace(args: Parsed, onAFile: boolean): void {
  const replace = flag(args, 'replace')
  if (flag(args, 'force') && replace) throw new UsageError('Give --replace or --force, not both: --replace keeps the earlier drawing for "undo", --force keeps nothing of it.', 'new')
  if (flag(args, 'force') && !onAFile) throw new UsageError('--force goes with --file. To replace a diagram of the workspace: --replace.', 'new')
  if (text(args, 'if-revision') !== undefined && !replace) throw new UsageError('--if-revision goes with --replace: it is asked of the diagram that is replaced.', 'new')
}

/** The line that says how a shape is added to a new file, for a person to copy: it names the file only where a shell hands its name on as it is. */
export const addToItWith = (file: string): string => `Add to it with, for example: ${commandName()} add-shape ${toCopy(file, '<the file>', LONGEST_PATH)} --concept service --label Orders`

/** A factory folder (Open Factory Spec) as it was read: what the answer says of it, as text and under --json. */
interface FolderRead {
  tree: FactoryTree
  factory: Factory
  /** The folders of the spec of which not every file was read: a folder with one is not drawn. */
  missing: string[]
  /** What was not read of the folder: the kinds that miss a file, the files that the person left out, and the names that were passed over for their dot. */
  notRead: NotRead
  json: Record<string, unknown>
}

/**
 * `new --from-open-factory <folder>`: the folder is listed and its files are read, within their bounds. Nothing
 * in it is run, fetched or followed, and nothing is written into it. With --dry-run nothing is made, so nothing
 * that names or places a diagram goes with it.
 */
function readFactoryFolderOf(ctx: Context, args: Parsed, written: string): FolderRead {
  if (text(args, 'from-ops') !== undefined) throw new UsageError(USAGE.twoSources('--from-ops', '--from-open-factory'), 'new')
  if (written.trim() === '') throw new UsageError(USAGE.noFolder, 'new')
  if (flag(args, 'dry-run')) refuseWhatMakes(args)
  // A file as the answer names one: from the folder's top, with "/" between its parts.
  const leaveOut = list(args, 'leave-out').map((typed) => typed.split(path.sep).join('/').replace(/^\.\//, ''))
  if (leaveOut.includes(FACTORY_FILE)) throw new UsageError(USAGE.factoryFileLeftOut, 'new')

  const folder = path.resolve(ctx.io.cwd, expandHome(written, ctx.io.home))
  // The folder's own path may be a stranger's as well: a refusal says it as it says a name inside the folder.
  const named = folderNamed(folder, LONGEST_PATH)
  const read = readFactoryFolder(folder, { leaveOut })
  if (typeof read === 'string') throw new CliError(notListedSaid(read, named), read === 'missing' ? EXIT.notFound : EXIT.refused)
  if ('refused' in read.tree) throw new CliError(refusedSaid(read.tree, named), EXIT.refused)
  // A drawing keeps the files of its folder, and a drawing is sent to other people: a folder with a file that looks like it holds a secret is not read.
  const secret = looksSecret(read.files)
  if (secret !== null) throw new CliError(looksSecretSaid(secret), EXIT.refused)
  const factory = readFactory(read.files)
  if ('refused' in factory) throw new CliError(filesRefusedSaid(factory), EXIT.refused)
  // A file that could not be read is left: the answer is of the others, and the exit code says where it is not of every file that the spec names.
  const tree = withoutUnread(read.tree, factory.unread.map((refused) => refused.file))
  const missing = notWhole(tree)
  return { tree, factory, missing, notRead: { notWhole: missing, leftOut: leaveOut, passedForADot: tree.passedForADot }, json: { folder, files: tree.files, bytes: tree.bytes, factory: factorySummed(factory), holds: factoryHolds(tree.files), notWhole: missing, notRead: tree.left, unreadable: unreadable(tree, factory) } }
}

/**
 * The answer about a folder of which nothing was made: it was only looked at, or it could not be read whole.
 * `checked`: what the Open Factory Spec refuses in the keys of its files and what the folder lacks across them,
 * where that was asked: both are said before `why`.
 */
function nothingMade({ tree, factory, missing, json }: FolderRead, why: string, checked?: { spec: SpecChecked; across: AcrossFiles }): Outcome {
  const [said, answer] = checked === undefined ? [[], {}] : [[...specSaid(checked.spec), ...acrossFilesSaid(checked.across)], { spec: specAnswer(checked.spec), acrossFiles: acrossFilesAnswer(checked.across) }]
  return { json: { ...json, ...answer, made: false }, text: folderSaid(tree, factory, [...said, why]), ...(missing.length > 0 ? { exit: EXIT.refused } : {}) }
}

/** The operation that lays the brand of `--brand`, last of all, so that every shape wears it; none without the option. */
const wearing = (args: Parsed): Array<{ op: 'setSettings'; brand: string }> => {
  const brand = text(args, 'brand')
  return brand === undefined ? [] : [{ op: 'setSettings', brand }]
}

/** What was asked of `new`, whatever the door that it goes through: a file, a server or a folder. */
interface Asked {
  name: string
  /** The name as a workspace holds one. */
  nameHeld: string
  id?: string
  /** The operations, those of the brand with them. */
  ops?: readonly unknown[]
  worn: ReturnType<typeof wearing>
  /** What was drawn here already, as of a factory folder: each door is handed the whole drawing. */
  kept?: Drawn
  replace: boolean
  ifRevision?: number
  strict: boolean
  asking: boolean
  otherName: (standing: OtherNamed) => string
}

/** The diagram as a file of its own. */
async function madeInFile(ctx: Context, args: Parsed, file: string, { nameHeld, id, ops, worn, kept, replace, ifRevision, strict, asking }: Asked): Promise<Made> {
  if (id !== undefined) throw new UsageError('--id names a diagram in a workspace. With --file, the file name is its name.', 'new')
  noRevisions(ifRevision)
  const target = path.resolve(ctx.io.cwd, expandHome(file, ctx.io.home))
  const stands = await fileExists(target)
  if (stands && !replace && !flag(args, 'force')) {
    throw new CliError(`${pathSaid(target)} already exists. Use --force to replace it, or change it with "${commandName()} apply".`, EXIT.refused)
  }
  // Asked before anything is written: a file that would be a diagram's second one in its folder.
  refuseSecondFile(path.dirname(target), target, 'new')
  // Even with no operations, so that the first layer has the id operations promise (l1).
  const brands = brandsOf(path.dirname(target))
  const originals = await originalsBeside(target, ops ?? [])
  const built = kept === undefined ? withEqualJoined(createFromOps(nameHeld, ops ?? [], { originals, brands, strict })) : worn.length === 0 ? kept : { ...withEqualJoined(applyOps(kept.doc, worn, { brands })) }
  // What the reading of a file had to say comes before what the brand says.
  const inKept = kept !== undefined && worn.length > 0 ? kept : { results: [], warnings: [] }
  const placed = stands && replace ? await replaceFile(target, built.doc, ctx.io.cwd, asking) : undefined
  if (placed === undefined && !asking) await writeDiagramFile(target, built.doc)
  const { copies } = asking || placed?.changed === false ? {} : await new Workspace(path.dirname(target)).copiesAfter(fileStem(target), { after: placed?.doc ?? built.doc, originals, anew: true, results: built.results })
  if (!asking && placed?.changed !== false) await copiesOfFileFollow(target)
  const said = shown(target, ctx.io.cwd)
  return {
    json: { file: target, name: built.doc.name },
    where: said,
    replaced: placed && { ...placed, undo: toCopy(said, '<the file>', LONGEST_PATH), copies: copiesTyped(copies, folderTyped(path.dirname(target))) },
    summary: summarize(placed?.doc ?? built.doc),
    results: ops === undefined ? undefined : [...inKept.results, ...built.results],
    warnings: [...inKept.warnings, ...built.warnings],
    hint: addToItWith(said),
    drawing: toCopy(said, '<the file>', LONGEST_PATH),
    next: built.next,
  }
}

/** What a server and a folder answer of a diagram alike. */
const inWorkspace = (created: Pick<CreatedDiagram, 'id' | 'results' | 'taken' | 'before' | 'gone' | 'changed' | 'copies'> & { warnings: string[] }, kept: Drawn | undefined, globals: Context['globals']) => ({
  otherId: otherIdSaid(created),
  results: kept === undefined ? created.results : [...kept.results, ...(created.results ?? [])],
  warnings: [...(kept?.warnings ?? []), ...created.warnings],
  drawing: idInALine(created.id),
  replaced: created.before && { before: created.before, gone: readGone(created.gone), changed: created.changed !== false, undo: undoInPlace(created.id, globals), copies: copiesTyped(readCopies(created.copies), placeTyped(globals)) },
})

/** The diagram in the workspace: on its server where one runs, else in its folder. */
async function madeInWorkspace(ctx: Context, asked: Asked): Promise<Made> {
  const { name, id, ops, worn, kept, replace, ifRevision, strict, asking, otherName } = asked
  const sent = kept === undefined ? { ops } : { document: JSON.parse(serializeDocument(kept.doc, { compact: true })) as unknown, ...(worn.length > 0 && { ops: worn }) }
  const where = await resolveWhere(ctx.globals, ctx.io)
  if (where.kind === 'server') {
    const created = await where.client.create({ name, id, ...sent, ...(replace && { replace }), ...(asking && { dryRun: true }), ...(strict && { strict }) }, { ifRevision, door: { ...REPLACES, otherName } })
    return {
      ...inWorkspace(created, kept, ctx.globals),
      json: { id: created.id, server: where.client.url, name: created.name, revision: created.revision, url: created.url, ...takenKey(created), ...(created.tabsTold === undefined ? {} : { tabsTold: created.tabsTold }) },
      where: `${showId(created.id)} on ${where.client.url}`,
      summary: created.summary,
      hint: created.before === undefined ? afterMaking(created) : `A page that has it open shows this one. Address: ${created.url}`,
      next: readNext(created.next),
    }
  }
  noRevisions(ifRevision)
  const created = await where.workspace.create({ name, id, ...sent, replace, dryRun: asking, strict }, 'cli').catch((error: unknown) => {
    if (error instanceof WorkspaceError && error.standing !== undefined) throw new CliError(otherNameSaid(error.standing, otherName(error.standing)), EXIT.refused, { ...error.came })
    throw error instanceof WorkspaceError && error.taken !== undefined ? new CliError(takenSaid(error.taken, REPLACES.taken), EXIT.refused, { ...error.came }) : error
  })
  const target = diagramFile(where.workspace.dir, created.id)
  return {
    ...inWorkspace(created, kept, ctx.globals),
    json: { id: created.id, file: target, name: created.document.name, revision: null, ...takenKey(created) },
    where: `${showId(created.id)} in ${where.workspace.dir}`,
    summary: summarize(created.document),
    hint: `No server is running: start one with "${commandName()} serve --background" to open it in the app.`,
    next: created.next,
  }
}

/**
 * Makes the one diagram of a command line of `new`: empty, of operations, of a factory folder, or of `page`, a
 * page of a file of another diagram tool that was read, and answers where it was made. `asking`: a dry run, for
 * which the workspace is asked what would be made, or become of the one that stands, and nothing is written. `several`: the file has other pages too.
 * `opsRead`: the operations, where they were read before; `opsDrawn`: what they drew, in the place of them.
 */
async function newDiagram(ctx: Context, args: Parsed, page?: DrawioPageRead, { asking = false, several = false, opsRead, opsDrawn }: { asking?: boolean; several?: boolean; opsRead?: readonly unknown[]; opsDrawn?: Drawn } = {}): Promise<PageAnswer> {
  const factoryFolder = text(args, 'from-open-factory')
  const folder = factoryFolder === undefined ? undefined : readFactoryFolderOf(ctx, args, factoryFolder)
  if (folder === undefined) {
    if (list(args, 'leave-out').length > 0) throw new UsageError(USAGE.leaveOutAlone, 'new')
  } else if (flag(args, 'dry-run')) return { ...nothingMade(folder, NOTHING_MADE.dryRun, { spec: specChecked(folder.factory), across: acrossFiles(folder.factory, folder.notRead) }), done: [] }
  else if (folder.missing.length > 0) return { ...nothingMade(folder, NOTHING_MADE.notWhole), done: [] }
  const drawing = folder === undefined ? undefined : factoryDrawing(folder.factory)
  if (drawing !== undefined && 'tooLarge' in drawing) throw new CliError(tooLargeSaid(drawing.shapes, drawing.lines), EXIT.refused)
  // A factory folder gives its diagram the factory's name where none is typed: a word of a file, cleaned as every word of it that is drawn.
  // A draw.io file gives its diagram the name that its reader made of the file's name.
  const written = args.positionals[0] ?? (folder === undefined ? (page?.doc.name ?? '') : wordDrawn(folder.factory.name ?? '', 'name') || FACTORY_WITH_NO_NAME)
  // Only a name that was typed as the argument can be a file. A factory's name is a name and no more: whatever it ends in, it names a diagram of the workspace.
  const writtenIsFile = args.positionals[0] !== undefined && NAMES_A_FILE.test(written)
  const fileOption = text(args, 'file')
  if (writtenIsFile && fileOption !== undefined) throw new UsageError('Give the file once: as the argument or with --file.', 'new')
  const file = fileOption ?? (writtenIsFile ? written : undefined)
  const name = (text(args, 'name') ?? (writtenIsFile ? nameFromFile(written) : written)).replace(/\s+/g, ' ').trim()
  if (name === '') throw new UsageError('The name is empty.', 'new')
  refuseWaysToReplace(args, file !== undefined)
  const replace = flag(args, 'replace') === true
  const ifRevision = number(text(args, 'if-revision'), '--if-revision', { min: 0, integer: true })
  const id = text(args, 'id')
  const source = text(args, 'from-ops')
  const strict = flag(args, 'strict') === true
  const drawn = drawing?.ops ?? opsRead ?? (source === undefined ? undefined : await readSource(ctx.io, source).then((read) => withFilesRead(readOps(read.text, read.label), folderBeside(ctx.io, source), ctx.io)))
  const worn = wearing(args)
  const ops = worn.length === 0 ? drawn : [...(drawn ?? []), ...worn]
  // The name is held as a workspace holds one, cleaned and cut as a file's reader would: the file keeps what is read from it.
  const nameHeld = cutTo(cleanText(name, 'name'), LIMITS.name)
  // A factory folder is drawn here, so that the drawing keeps the files that were read: each door below is handed the whole drawing, and so it is of a draw.io file.
  const kept = opsDrawn ?? (page !== undefined ? drawnOf(page, nameHeld) : folder === undefined || drawing === undefined ? undefined : drawnKeepingItsFolder(nameHeld, drawing, folder.factory))

  const otherName = (standing: OtherNamed): string => waysPast(standing, args, several ? page?.number : undefined)
  const asked: Asked = { name, nameHeld, id, ops, worn, kept, replace, ifRevision, strict, asking, otherName }
  const made = file === undefined ? await madeInWorkspace(ctx, asked) : await madeInFile(ctx, args, file, asked)
  if (asking) return { json: { ...wouldBe(made.json), ...replacedAnswer(replace, made.replaced), results: made.results ?? [], warnings: made.warnings, summary: made.summary }, text: [wouldSay(made), ...copiedSaid(made)].join('\n'), warnings: made.warnings, done: [] }
  const done = doneSaid(made)
  const brandSaid = worn.length === 0 || made.replaced?.changed === false ? undefined : made.results?.at(-1)?.say
  const said = made.replaced?.changed === false ? done : [...done, ...copiedSaid(made), ...(brandSaid === undefined ? [] : [brandSaid]), made.hint]
  const next = made.replaced?.changed === false || made.next === undefined ? undefined : nextTyped(made.next, made.drawing, file === undefined ? placeTyped(ctx.globals) : '')
  const json = { ...made.json, ...replacedAnswer(replace, made.replaced), results: made.results ?? [], warnings: made.warnings, summary: made.summary }
  if (folder === undefined || drawing === undefined) return { json, text: said.join('\n'), warnings: made.warnings, next, done }
  // A file that was read and whose name no drawing keeps is said, never left out unsaid.
  const unkept = notKept(folder.factory)
  const keptFiles = folder.factory.files.length - unkept.length
  return {
    json: { ...folder.json, made: true, ...json, stays: drawing.stays, linesLeft: drawing.linesLeft, kept: keptFiles, notKept: unkept },
    text: folderSaid(folder.tree, folder.factory, [...said, ...linesLeftSaid(drawing.linesLeft), ...staysSaid(drawing.stays), keptSaid(keptFiles, unkept.length)]),
    // The answer of --json has every warning; of a stranger's folder only the first few are printed.
    warnings: warningsSaid(made.warnings),
    done,
  }
}

const STRICT_ALONE = '--strict goes with --from-ops: it refuses operations that would leave a warning.'
const SKIPS_IN_A_FOLDER = '--skip-refused goes with --from-ops and a folder.'

/** `new` without a file of another diagram tool: one diagram, or one of each file where `--from-ops` names a folder. */
async function newOfNoOtherTool(ctx: Context, args: Parsed): Promise<Outcome> {
  if (text(args, 'from-open-factory') !== undefined) return newDiagram(ctx, args)
  const folder = await folderOfOps(ctx, text(args, 'from-ops'))
  if (folder === undefined) {
    if (flag(args, 'skip-refused')) throw new UsageError(SKIPS_IN_A_FOLDER, 'new')
    if (flag(args, 'strict') && text(args, 'from-ops') === undefined) throw new UsageError(STRICT_ALONE, 'new')
    if (args.positionals.length === 0) throw new UsageError(`"new" needs 1 argument; got 0. Only a folder of operations makes diagrams without a name.\nUsage: ${newCommand.usage}`, 'new')
    return newDiagram(ctx, args, undefined, { asking: flag(args, 'dry-run') === true })
  }
  if (list(args, 'leave-out').length > 0) throw new UsageError(USAGE.leaveOutAlone, 'new')
  return newFromFolder(ctx, args, folder, wearing(args), (there, { id, replace, ops, asking, strict, drawn }) => newDiagram(there, { positionals: [nameFromFile(id)], values: { id, ...(replace && { replace }), ...(strict && { strict }) } }, undefined, { opsRead: ops, opsDrawn: drawn, asking }))
}

/**
 * A failure of `new` before anything was made, with that said: in its sentence where the app refused what was
 * asked, under --json for a wrong command line too. Where it is not known what came of it, as where the server
 * went away, nothing is added, nor to a dry run, which makes nothing. Where pages of a file were made before one
 * that failed, the failure says which.
 */
function noneMade(error: unknown, args: Parsed): CliError {
  const failure = toCliError(error)
  if (flag(args, 'dry-run') || failure.details.madeBefore !== undefined) return failure
  if (failure instanceof UsageError) {
    const usage = new UsageError(failure.message, 'new')
    usage.details.made = false
    return usage
  }
  if (failure.exit !== EXIT.refused && failure.exit !== EXIT.notFound) return failure
  return new CliError(endedWith(failure.message, flag(args, 'replace') ? NONE_REPLACED : NONE_MADE), failure.exit, { ...failure.details, made: false })
}

/** What `new` makes: one diagram, or one for each page of a file of another diagram tool, or for each file of a folder of operations. */
async function makes(ctx: Context, args: Parsed): Promise<Outcome> {
  // A file of another diagram tool is judged before anything else is read or made: where it is refused, the command ends here.
  const drawioFile = text(args, 'from-drawio')
  const anyFile = text(args, 'from')
  if (flag(args, 'skip-refused') && [drawioFile, anyFile, text(args, 'from-open-factory')].some((other) => other !== undefined)) throw new UsageError(SKIPS_IN_A_FOLDER, 'new')
  if (flag(args, 'strict') && [drawioFile, anyFile, text(args, 'from-open-factory')].some((other) => other !== undefined)) throw new UsageError(STRICT_ALONE, 'new')
  if (drawioFile === undefined && text(args, 'page') !== undefined) throw new UsageError(PAGE_NEEDS_THE_FILE, 'new')
  if (flag(args, 'as-shapes') && flag(args, 'as-sankey')) throw new UsageError(oneReadingOnly(AS_SHAPES, AS_SANKEY), 'new')
  const reading = readingFlag(args)
  if (drawioFile === undefined && anyFile === undefined && reading !== undefined) throw new UsageError(readingNeedsTheFile(reading), 'new')
  if (drawioFile === undefined && anyFile === undefined) return newOfNoOtherTool(ctx, args)
  const read = drawioFile !== undefined ? await readDrawioFileOf(ctx, args, drawioFile) : await readFileOf(ctx, args, anyFile ?? '')
  if (flag(args, 'dry-run')) return lookedAt(read)
  refuseOneNameForSeveral(args, read)
  refuseReplacingItself(args, read)
  const replace = flag(args, 'replace') === true
  const several = read.pages.length > 1
  if (replace && several) await askEachPage(read, (page) => newDiagram(ctx, args, page, { asking: true, several }))
  // One after the other, in the order of the file: each diagram takes the id that is free when it is made.
  return madeOf(read, await makeEachPage(read, (page) => newDiagram(ctx, args, page, { several }), replace ? 'the same command' : undefined))
}

const newCommand: Command = {
  name: 'new',
  group: 'Diagrams',
  summary: 'create a diagram: empty, or built from operations',
  usage: `${NAME.command} new <name> [--from-ops <file|->] [--strict] [--dry-run] [--id <id>] [--file <path>] [--replace] [options]\n       ${NAME.command} new [<name>] --from-open-factory <folder> [--dry-run] [--leave-out <path>] [options]\n       ${NAME.command} new [<name>] --from-drawio <file> [--page <number|name>] [--as-shapes|--as-sankey] [--dry-run] [options]\n       ${NAME.command} new [<name>] --from <file> [--as-shapes|--as-sankey] [--dry-run] [options]\n       ${NAME.command} new --from-ops <folder> [--strict] [--dry-run] [--replace] [--skip-refused] [options]`,
  help: `Creates a diagram in the workspace (on the running server, or in the workspace folder), or as a file of
its own with --file. A new diagram has one layer, "Layer 1"; when the operations add layers of their own and
leave it unused, it is dropped.

Arguments
  <name>                 the diagram's name, such as "Checkout flow". Its id is made from the name
                         (checkout-flow). A name ending in .json is taken as --file.

Options
  --from-ops <file|->    build it from a batch of operations: a JSON file, or - for standard input
                         (see "${NAME.command} apply --help" for the operations)
  --from-ops <folder>    make a diagram of each file in the folder whose name ends in .ops.json:
                         orders.ops.json makes "orders". All are read and tried first, and where
                         one is refused nothing is made: the answer says what is wrong with each.
                         One that another holds a copy of (insertDiagram "from") is made first.
                         Links, hidden names and folders inside are left out and counted
  --skip-refused         with a folder: make the others where one is refused, and exit with 4
  --strict               with --from-ops: refuse operations that would leave a warning, such as a story
                         step that cannot happen. What a layout or a fix left is not counted
  --dry-run              make nothing, and say what the diagram would hold and every warning; with
                         a folder of operations, that of each file.
                         With --from-open-factory: say what the folder holds,
                         what is not read, what version 0.1 of the spec refuses in the keys of
                         its files, and what the spec asks for that the folder does not meet, such
                         as a worker that a stage names.
                         With --from-drawio: make nothing, and say what the file
                         holds and what would be left out. With --from: the same
  --brand <id>           lay a brand of the workspace on it when everything is drawn. It goes with every
                         way to make a diagram ("${NAME.command} brand" lists the brands)
  --id <id>              choose the id: lower-case letters, digits, "-" and "_"
  --file <path>          write the diagram to this file instead of the workspace (no server involved)
  --name <name>          with a file as the argument: the diagram's name (default: from the file name)
  --replace              where a diagram has the id already, or the file exists: put this one in
                         its place. "${NAME.command} undo" brings the earlier one back, a page that
                         has it open stays open, and the same drawing again writes nothing.
                         A diagram of another name gives way only to its --id
  --if-revision <n>      with --replace: only when the diagram is still at this revision (needs a
                         running server)
  --force                with --file: replace the file when it exists, and keep no earlier state
  --from-open-factory <folder>
                         draw a factory folder written in the Open Factory Spec: the folder
                         that holds factory.yaml. Its stages, workers, automations, runners
                         and scorers become shapes on layers, joined by lines. Nothing in
                         the folder is run. The diagram is named after the factory unless
                         you give a name
  --leave-out <path>     with --from-open-factory: do not read this file of the folder, named
                         from the folder's top (workers/reviewer/worker.md); may be given more
                         than once
  --from-drawio <file>   convert a draw.io file into a new diagram: its shapes, the connectors
                         between them and their labels. The answer says what was left out.
                         The draw.io file is not changed. A file with one page makes one
                         diagram, named after the file unless you give a name. A file with
                         several pages makes a diagram for each page, named after the page
  --page <number|name>   with --from-drawio: make a diagram of this page alone, named after
                         the page unless you give a name
  --as-shapes            with --from-drawio, or with --from and a draw.io file: open every
                         page as shapes and connectors, also a page that is drawn as a
                         Sankey. Without it such a page opens as a Sankey, and the answer
                         says so
  --as-sankey            with --from-drawio, or with --from and a draw.io file: open as a
                         Sankey also a page whose wide connectors do not balance at a
                         shape, flow through no shape or lead round in a circle. Without
                         it such a page opens as shapes and connectors, and the answer
                         says why. Not together with --as-shapes
  --from <file>          make a new diagram from a file of another diagram tool:
                         ${FROM_READS}. What the file is is told
                         from its first bytes, and from the end of its name where they tell
                         nothing; text from a pipe is told by its first lines alone. The
                         answer says what was left out. The file is not changed. A draw.io
                         file with several pages makes a diagram for each page. This is
                         not --from-ops (a batch of operations) and not
                         "${NAME.command} scenario --from" (the JSON of a scenario)

${GLOBAL_HELP}

Examples
  ${NAME.command} new "Checkout flow"
  ${NAME.command} new "Software factory" --from-ops factory.ops.json
  ${NAME.command} new "Software factory" --from-ops factory.ops.json --replace
  ${NAME.command} new --from-ops ./ops --strict --dry-run
  ${NAME.command} new --from-ops ./ops --replace
  ${NAME.command} new "Agent flow" --file ./docs/agent-flow${TECH.drawing.written}
  echo '[{"op":"addShape","concept":"developer"}]' | ${NAME.command} new Sketch --from-ops -
  ${NAME.command} new --from-open-factory ./my-factory
  ${NAME.command} new --from-open-factory ./my-factory --dry-run
  ${NAME.command} new --from-drawio ./plan.drawio
  ${NAME.command} new --from-drawio ./plan.drawio --dry-run
  ${NAME.command} new --from ./plan.drawio`,
  options: {
    'from-ops': { type: 'string' },
    brand: { type: 'string' },
    id: { type: 'string' },
    file: { type: 'string' },
    name: { type: 'string' },
    force: { type: 'boolean' },
    replace: { type: 'boolean' },
    'skip-refused': { type: 'boolean' },
    'if-revision': { type: 'string' },
    'from-open-factory': { type: 'string' },
    'dry-run': { type: 'boolean' },
    strict: { type: 'boolean' },
    'leave-out': { type: 'string', multiple: true },
    'from-drawio': { type: 'string' },
    page: { type: 'string' },
    'as-shapes': { type: 'boolean' },
    'as-sankey': { type: 'boolean' },
    from: { type: 'string' },
  },
  positionals: [1, 1],
  fewerWith: ['from-ops', 'from-open-factory', 'from-drawio', 'from'],
  run: (ctx, args) => makes(ctx, args).catch((error: unknown) => {
    throw noneMade(error, args)
  }),
}

const showCommand: Command = {
  name: 'show',
  group: 'Diagrams',
  summary: 'print the document as JSON',
  usage: `${NAME.command} show <diagram> [options]`,
  help: `Prints the whole document as JSON, as it is kept in its file: the main diagram at the top level
and the diagrams inside shapes under "diagrams". A mark that no person sees is written as its JSON escape, which
a parser reads as the same mark. For reading, "${NAME.command} outline" is far shorter.

Arguments
${DIAGRAM_ARGUMENT}

${GLOBAL_HELP}
                         (with --json: { id, revision, warnings, keptProperties, keptPropertiesCount, document })

Examples
  ${NAME.command} show checkout > checkout${TECH.drawing.written}
  ${NAME.command} show ./checkout${TECH.drawing.written} --json`,
  options: {},
  positionals: [1, 1],
  run: async (ctx, args) => {
    const handle = await openDiagram(args.positionals[0], ctx.globals, ctx.io)
    const read = await handle.read()
    return {
      // As an object the drawing says what its file says, so that the answer written down is a file (`documentAnswered`).
      json: { ...identity(handle), revision: read.revision, warnings: read.warnings, ...read.kept, document: documentAnswered(read.document) },
      text: jsonPrinted(serializeDocument(read.document)),
      warnings: read.warnings,
      kept: read.kept,
    }
  },
}

const outlineCommand: Command = {
  name: 'outline',
  group: 'Diagrams',
  summary: 'print the diagram as a text outline',
  usage: `${NAME.command} outline <diagram> [options]`,
  help: `Prints the diagram as text: its layers from the top down, the shapes on each with their ids, labels and
positions, the connectors that leave each shape, then the diagrams inside shapes. Every id shown can be used in
an operation, a phase's too: a drawing's phases stand behind its name, its counts and its settings, by id and
name. A drawing with none says there how to add one. This is the way to read a diagram.

Arguments
${DIAGRAM_ARGUMENT}

${GLOBAL_HELP}
                         (with --json: { id, revision, outline, summary })

Examples
  ${NAME.command} outline checkout
  ${NAME.command} outline ./checkout${TECH.drawing.written}`,
  options: {},
  positionals: [1, 1],
  run: async (ctx, args) => {
    const handle = await openDiagram(args.positionals[0], ctx.globals, ctx.io)
    const read = await handle.read()
    const outline = describeDocument(read.document)
    return {
      json: { ...identity(handle), revision: read.revision, outline, summary: summarize(read.document), warnings: read.warnings, ...read.kept },
      text: outline,
      warnings: read.warnings,
      kept: read.kept,
    }
  },
}

const deleteCommand: Command = {
  name: 'delete',
  group: 'Diagrams',
  summary: 'delete a diagram',
  usage: `${NAME.command} delete <diagram> [--if-revision <n>] [options]`,
  help: `Deletes a diagram: its file is removed. There is no undo. To make it anew use "${NAME.command} new --replace":
a page that has it open stays open, and undo brings the earlier one back.

Arguments
${DIAGRAM_ARGUMENT}

Options
  --if-revision <n>      only when the diagram is still at this revision (needs a running server)

${GLOBAL_HELP}

Examples
  ${NAME.command} delete scratch`,
  options: { 'if-revision': { type: 'string' } },
  positionals: [1, 1],
  run: async (ctx, args) => {
    const handle = await openDiagram(args.positionals[0], ctx.globals, ctx.io)
    await handle.remove(number(text(args, 'if-revision'), '--if-revision', { min: 0, integer: true }))
    return { json: { ...identity(handle), deleted: true }, text: `Deleted ${handle.describe()}` }
  },
}

/** The app that shows this diagram, when a server is serving the folder it lives in: that server, the diagram's id on it and its address there. */
async function servedAt(ctx: Context, handle: DiagramHandle, mode: '2d' | '3d' | undefined): Promise<{ client: ArchClient; id: string; url: string } | null> {
  const direct = handle.url(mode)
  const server = handle.server()
  const onServer = handle.id()
  if (direct !== null && server !== null && onServer !== null) return { client: new ArchClient(server), id: onServer, url: direct }
  const file = handle.file()
  const id = file === null ? undefined : fileNameParts('drawing', path.basename(file))?.stem
  if (file === null || id === undefined) return null
  let client: ArchClient
  try {
    client = new ArchClient(ctx.globals.server ?? variableValue(ctx.io.env, 'SERVER') ?? defaultServerUrl(ctx.io.env))
  } catch {
    return null
  }
  const folder = path.dirname(file)
  const health = await client.health()
  // Where the server looked at does not show the file's folder, the app `start` noted for that folder may.
  const serving = health && (await sameFolder(health.workspace, folder)) ? client : (await startedApp(folder))?.client
  return serving ? { client: serving, id, url: serving.urlOf(id, mode) } : null
}

/** The command that serves a diagram's folder, for a person to copy: it names the folder only where there is one and a shell hands its name on as it is. */
export const serveItWith = (folder: string): string => `${commandName()} serve --dir ${toCopy(folder, '<the folder>', LONGEST_PATH)} --background`

const openCommand: Command = {
  name: 'open',
  group: 'Diagrams',
  summary: 'print the address of the app showing a diagram, and open it',
  usage: `${NAME.command} open <diagram> [--print] [--view 2d|3d] [options]`,
  help: `Prints the address at which the app shows the diagram, and opens it in the default browser. Where the open
app already has the diagram, in the tab in front or in a tab behind it, it opens no second browser tab and says
so. While it is open there, every change made from the command line, by an agent or in a file appears on the
stage as it happens.

The diagram has to be served: a workspace diagram on a running server, or a file in the folder a running server
serves. Start one with "${NAME.command} serve --background".

Arguments
${DIAGRAM_ARGUMENT}

Options
  --print                print the address only; do not open a browser (also: ${variableWritten('NO_BROWSER')}=1)
  --view <2d|3d>         open in the 2D or the 3D view

${GLOBAL_HELP}

Examples
  ${NAME.command} open checkout
  ${NAME.command} open checkout --print --view 2d`,
  options: { print: { type: 'boolean' }, view: { type: 'string' } },
  positionals: [1, 1],
  run: async (ctx, args) => {
    const view = text(args, 'view')?.toLowerCase()
    if (view !== undefined && view !== '2d' && view !== '3d') throw new UsageError(`--view must be 2d or 3d; got ${show(view)}.`, 'open')
    const handle = await openDiagram(args.positionals[0], ctx.globals, ctx.io)
    // Reading it first: an address is only worth printing when the diagram is there.
    await handle.read()
    const served = await servedAt(ctx, handle, view)
    if (served === null) {
      const file = handle.file()
      throw new CliError(
        `${handle.describe()} is not being served, so there is no address to open. Start a server on its folder with: ${serveItWith(file === null ? '' : path.dirname(file))}` +
          ' (when another server holds the port, add --port 0 for a free one and pass its address with --server)',
        EXIT.unavailable,
      )
    }
    const { client, id, url } = served
    // The address alone was asked for (--print, or the variable that turns the opener off): the server is asked nothing more.
    if (flag(args, 'print') || openerIsOff(ctx.io.env)) return { json: { ...identity(handle), url, opened: false }, text: url }
    const { opened, said, ...figures } = await openOnce(client, id, url, (address) => openInBrowser(address, ctx.io.env))
    const second = said ?? (opened ? 'Opened in the browser.' : undefined)
    return { json: { ...identity(handle), url, opened, ...figures }, text: second === undefined ? url : `${url}\n${second}` }
  },
}

/**
 * What is left to fix in the factory, after what the check says of the picture: the findings of the one list
 * (the Build view's, `superglass factory`'s and get_factory's), each numbered, by its group, with its sentence and
 * under it its fixes by name. Empty when there is nothing to fix.
 */
export function toFixText(problems: ReadonlyArray<Pick<FactoryProblemInfo, 'level' | 'group' | 'code' | 'say' | 'fixes' | 'ops'> & { at?: FactoryProblemInfo['at'] }>): string {
  if (problems.length === 0) return ''
  const count = (level: string): number => problems.filter((problem) => problem.level === level).length
  const counted = [count('error') > 0 ? `${count('error')} will not run` : '', count('warning') > 0 ? `${count('warning')} worth fixing` : '', count('hint') > 0 ? plural(count('hint'), 'idea') : ''].filter(Boolean)
  const lines = problems.flatMap((problem, index) => {
    const number = `${index + 1}. `
    const line = `  ${number}${problem.group}: ${problem.say.replace(/\s+/g, ' ').trim()} (${problem.code})`
    const under = [...(problem.fixes.length > 0 ? [`Fixes: ${problem.fixes.map((fix) => JSON.stringify(fix)).join(' · ')}`] : []), ...(problem.ops === undefined ? [] : [problem.ops])]
    return [line, ...under.map((one) => `  ${' '.repeat(number.length)}${one}`)]
  })
  const offer = explainsOffer(problems)
  return `\n\nAs a factory, to fix (${counted.join(', ')}):\n${[...lines, ...(offer === null ? [] : [`  ${offer}`])].join('\n')}`
}

/** The command that lists the factory's findings of a diagram, for a person to copy: it names the diagram as it was typed, only where a shell hands it on as it is. */
export const factoryOfIt = (diagram: string): string => commandOver('factory', diagram)

/** One diagram as the check of several says it: a clean one in a line, else with its findings under it. `fixed` stands before what is left, and `more`, how the fix goes on, after it. */
function checkSaid({ findings, checked, notChecked, layersOver }: CheckReport, fixed = '', more?: string): string {
  const all = checked.length + notChecked.length
  const levels = notChecked.length === 0 ? plural(all, 'diagram') : `${checked.length} of ${plural(all, 'diagram')}`
  if (findings.length === 0) return `${fixed === '' ? 'nothing to fix' : `${fixed}, nothing left`} (${levels})`
  const listed = describeFindings(findings, undefined, undefined, layersOver).trimEnd().split('\n').slice(1)
  return [`${fixed === '' ? '' : `${fixed}, `}${plural(findings.length, 'thing')} to look at (${levels})`, ...listed, ...(more === undefined ? [] : [more])].join('\n')
}

/** `check` over several: each as it is done, then a line that counts them, says what was fixed and how many findings the factories have, and one that names `--fix` where it cures something. */
async function checkSeveral(ctx: Context, args: Parsed, fixing: Fixing): Promise<Outcome> {
  const asked = await diagramsAsked(ctx, args)
  let clean = 0
  let findings = 0
  const cures = { fixable: 0, atLeast: false }
  const fixed: FixedOne[] = []
  const toFix: Array<{ label: string; count: number; command: string }> = []
  const items = asked.map(({ label, named, open }) => ({
    label,
    named,
    run: async (): Promise<Outcome> => {
      const handle = await open()
      const found = await handle.check()
      const typed = foundAgain(ctx, label, handle)
      const run = fixing === 'no' ? undefined : await fixFound(handle, found, {}, typedOf(typed), fixing)
      const { kept, ...report } = run?.after ?? found
      const { problems } = await handle.factory({ only: 'findings' })
      if (report.findings.length === 0) clean += 1
      findings += report.findings.length
      cures.fixable += report.fixable ?? 0
      cures.atLeast ||= report.fixableAtLeast === true
      if (run && run.fixed > 0) fixed.push({ label, fixed: run.fixed, steps: run.steps, typed })
      if (problems.length > 0) toFix.push({ label, count: problems.length, command: `${commandName()} factory ${typed.drawing}${typed.place}` })
      return {
        json: { ...identity(handle), ...report, ...(run && fixAnswer(run, fixing)), ...kept, factory: problems },
        text: checkSaid(report, run && run.before > 0 ? `${fixing === 'yes' ? 'fixed' : 'would fix'} ${run.fixed} of ${plural(run.before, 'thing')}` : undefined, run?.more),
        warnings: run?.warnings,
        kept,
        exit: report.findings.length > 0 ? EXIT.refused : EXIT.ok,
      }
    },
  }))
  return oneByOne(ctx, items, ({ done, failed, notTried }) => {
    const parts = [
      ...(clean > 0 ? [`${clean} clean`] : []),
      ...(done > clean ? [`${done - clean} with ${plural(findings, 'thing')} to look at`] : []),
      ...(failed.length > 0 ? [`${failed.length} not read (${labelsSaid(failed)})`] : []),
    ]
    const which = toFix.length === 1 ? '' : ` (${labelsSaid(toFix.map(({ label }) => label))})`
    const counted = [
      `${plural(done + failed.length, 'diagram')} checked: ${parts.join(', ')}.${notTried > 0 ? ` ${notTried} not tried.` : ''}`,
      ...(fixed.length > 0 ? [severalFixedSaid(ctx, fixed, fixing)] : []),
      ...(toFix.length > 0 ? [`Factory findings, ${toFix.reduce((sum, { count }) => sum + count, 0)} in ${plural(toFix.length, 'diagram')}${which}: ${toFix[0].command}`] : []),
    ].join(' ')
    const line = fixing === 'dry-run' ? undefined : fixLine(ctx, { fixable: cures.fixable, ...(cures.atLeast && { fixableAtLeast: true }) }, findings, typedAgain({ positionals: args.positionals, all: flag(args, 'all') }))
    return line === undefined ? counted : `${counted}\n${line}`
  })
}

const checkCommand: Command = {
  name: 'check',
  group: 'Diagrams',
  summary: 'say what is wrong with the picture (overlaps, crossed shapes, connectors that loop, labels); --fix cures what it can',
  usage: `${NAME.command} check <diagram> [<diagram> ...] | --all [options]`,
  help: `Looks at the diagram the way the picture is drawn and lists what a person would see at once: shapes that
overlap, a connector that runs through a shape or along another connector (so the picture shows a relationship
that is not there) or loops over itself, a connector label lying on a shape, a zone with nothing in it, a label
the app cannot fit on its shape, a name in a colour that cannot be told from what it stands on. Run it after
"${NAME.command} layout" and after placing things by hand; it sees what a small screenshot hides.

Then it says what is left to fix when the diagram runs as a factory, as the Build view of the app lists it:
each finding by its group (will not run, worth fixing, ideas) with its sentence and under it its fixes by
name (nothing starts work, a failed outcome with no way on, a loop without a limit, a scenario's step that
cannot happen); "${NAME.command} factory" has the rest.

It ends with what it checked: the main diagram and each diagram inside a shape, with what it found in each.
A connector that loops over itself (it doubles back, crosses itself or goes round its own end) is named with
the operation that straightens it. A label is reported only where the app cannot fit it on its shape. A name that
cannot be read is named with the operation that lets the app choose its colour; --fix leaves it, since a colour is
yours to choose.

Exits with 0 when nothing is found in the picture and with 4 when something is, so a script can stop on it;
with --fix by what is left, and with --dry-run by the picture as it stands.
What it says about the factory does not change the exit code.

Several diagrams, or --all: a line for each as it is done, the findings of a diagram under it, and a last line
that counts them. One that cannot be read is said in its place and the others are looked at all the same; the
exit code is then the one of the first that was not read (3: no such diagram). What is left to fix as a factory
is counted in the last line, and the notes are left out: check that diagram alone for both. With no server
answering where one was asked for, it stops there.

A drawing can hold look properties that this version does not know and keeps, as one written by hand or by a
newer version may. The check names them in one line on standard error, the first 50 and a count of the rest:
"Kept 2 properties this copy does not know: dapple, gloss." They are no finding: the exit code stays.

Arguments
${DIAGRAM_ARGUMENT}

Options
  --all                  every diagram of the workspace, in the order of "${NAME.command} list"
  --in <diagram>         check one diagram alone: main, or a diagram inside a shape by its id (g1) or its
                         name. The answer says which diagrams were not checked, and the factory's list
                         (which is of the whole drawing) is left out.
  --fix                  cure what can be cured with no shape moved and no word changed, on every level (with
                         --in on that one), then check again: other sides and bend points for a connector,
                         another place along its line for a label, an empty first layer taken out. It says
                         what changed, why the rest stays and how to take it back. A large drawing may
                         take up to 3 goes, each a step of "${NAME.command} undo"
  --dry-run              with --fix: say what it would change, and change nothing
  --every-level          not taken: it is what check does by itself

${GLOBAL_HELP}
                         (with --json: { findings: [{ kind, message, shapes, connectors, diagram,
                         cures: [{ say, sure, operations }], or why it stays }], fixable, operations,
                         checked: [{ diagram, name, inside, shapes, connectors, findings }], notChecked,
                         keptProperties, keptPropertiesCount,
                         factory: [{ level, group, code, title, say, at, fixes, canBeIntended }] }; for
                         several { of, done, failed, results }: an entry of results is that answer with
                         ok: true, or { id, ok: false, error, exit }; notTried where it stopped. With
                         --fix also { before, fixed: [{ kind, shapes, connectors, diagram }], steps, say,
                         left }; with --dry-run { dryRun, before, wouldFix, left })

Examples
  ${NAME.command} check checkout
  ${NAME.command} check checkout billing
  ${NAME.command} check --all --json
  ${NAME.command} check checkout --in g2
  ${NAME.command} check checkout --fix
  ${NAME.command} check --all --fix --dry-run
  ${NAME.command} check ./checkout${TECH.drawing.written} --json`,
  options: { ...SEVERAL_OPTIONS, in: { type: 'string' }, fix: { type: 'boolean' }, 'dry-run': { type: 'boolean' }, 'every-level': { type: 'boolean' } },
  positionals: [1, MOST_NAMED],
  fewerWith: Object.keys(SEVERAL_OPTIONS),
  run: async (ctx, args) => {
    const one = text(args, 'in')
    if (flag(args, 'every-level')) throw new UsageError('check looks at every level by itself.')
    const fixing: Fixing = flag(args, 'fix') !== true ? 'no' : flag(args, 'dry-run') ? 'dry-run' : 'yes'
    if (fixing === 'no' && flag(args, 'dry-run')) throw new UsageError('--dry-run goes with --fix: it says what a fix would change. A check alone changes nothing.')
    if (asksSeveral(args)) {
      if (one !== undefined) throw new UsageError('--in looks at one diagram inside one drawing: name one drawing with it.')
      return checkSeveral(ctx, args, fixing)
    }
    const written = oneAsked(args)
    const handle = await openDiagram(written, ctx.globals, ctx.io)
    const asked = readCheckAsked(one === undefined ? {} : { diagram: one })
    const typed = typedOf(asTyped(ctx, written, handle))
    const found = await handle.check(asked)
    const run = fixing === 'no' ? undefined : await fixFound(handle, found, asked, typed, fixing)
    // `kept`: the properties the drawing keeps without knowing them, named in one line. They are no finding: the exit code is the picture's alone.
    const { kept, ...report } = run?.after ?? found
    const answer = { ...identity(handle), ...report, ...(run && fixAnswer(run, fixing)), ...kept }
    const ending = { warnings: run?.warnings, kept, exit: report.findings.length > 0 ? EXIT.refused : EXIT.ok }
    if (run && run.before > 0 && fixing === 'dry-run') return { json: answer, text: triedSaid(run), ...ending }
    const said = `${run && run.before > 0 ? `${fixSaid(run, typed.undo)}\n\n` : ''}${describeCheck(report).trimEnd()}`
    const line = fixLine(ctx, report, report.findings.length, typedAgain({ positionals: [written], inside: one === undefined ? undefined : report.checked[0].diagram }))
    const last = line === undefined ? '' : `\n\n${line}`
    // The factory's list is of the whole drawing: with one diagram asked for it is left out, and a line says where it is.
    if (one !== undefined) return { json: answer, text: `${said}\n\nThe factory's findings are of the whole drawing: ${factoryOfIt(written)}.${last}`, ...ending }
    // Of the factory, the findings alone; a drawing marked as not meant to run says so where the list stands.
    const { problems, marked } = await handle.factory({ only: 'findings' })
    return { json: { ...answer, factory: problems }, text: `${said}${marked === undefined ? '' : `\n\n${notReadAsFactory(marked, factoryOfIt(written))}`}${toFixText(problems)}${last}`, ...ending }
  },
}

const undoCommand: Command = {
  name: 'undo',
  group: 'Diagrams',
  summary: 'take back the last change (a layout, a batch, an edit in the app)',
  usage: `${NAME.command} undo <diagram> [options]`,
  help: `Puts the diagram back as it was before the last change made through ${NAME.display}: a command, a batch of operations,
a layout, or an edit saved from the app. Run it again to go one more step back; the last 50 states are kept
(in a hidden .history folder next to the diagram). There is no redo.

A run kept with "${NAME.command} run --keep" is a record of what was seen, not a change: it is not a step to take back,
and it stays in the diagram whatever is undone.

Arguments
${DIAGRAM_ARGUMENT}

${GLOBAL_HELP}

Examples
  ${NAME.command} layout checkout && ${NAME.command} screenshot checkout --out look.png --view 2d   # worse than before?
  ${NAME.command} undo checkout`,
  options: {},
  positionals: [1, 1],
  run: async (ctx, args) => {
    const handle = await openDiagram(args.positionals[0], ctx.globals, ctx.io)
    const undone = await handle.undo()
    const { note, unchanged } = undone
    const now = `${handle.describe()}: ${counts(undone.summary)}${undone.revision === null ? '' : ` (revision ${undone.revision})`}`
    // An undo that wrote nothing does not say that it took a change back; a note is said after the diagram as it is now.
    const took = unchanged ? now : `Took back the last change to ${now}`
    return {
      json: { ...identity(handle), revision: undone.revision, summary: undone.summary, remaining: undone.remaining, ...(note === undefined ? {} : { note }), ...(unchanged ? { unchanged } : {}) },
      text: note === undefined ? took : `${took}. ${note}`,
    }
  },
}

/** What `status` says of a server that was named and does not answer: every command that goes to it is refused, and none falls back to a folder. Nothing where none was named. */
function refusedUntilItAnswers({ globals, io }: Context, url: string): string | undefined {
  const folder = '--dir <folder> works on a folder with no server.'
  if (globals.server !== undefined) return `Until then, a command with --server ${url} is refused. ${folder}`
  const named = globals.dir === undefined ? variableSet(io.env, 'SERVER') : undefined
  return named?.value ? `Until then, commands are refused: ${named.setAs} names this server. ${folder}` : undefined
}

export const statusCommand: Command = {
  name: 'status',
  group: 'Running',
  summary: 'say whether a server is running, and where',
  usage: `${NAME.command} status [options]`,
  help: `Says whether ${NAME.withArticle} server is answering (at --server, else ${variableWritten('SERVER')}, else the usual address, else
where "${NAME.command} start" noted the app of this folder: see --server below), which folder it serves and whether the
web app is built. Exits with 0 when one is, 5 when none is.

${GLOBAL_HELP}

Examples
  ${NAME.command} status
  ${NAME.command} status --json`,
  options: {},
  positionals: [0, 0],
  run: async (ctx) => {
    let client: ArchClient
    try {
      client = await serverLookedAt(ctx.globals, ctx.io)
    } catch (error) {
      throw new UsageError(error instanceof Error ? error.message : String(error), 'status')
    }
    const health = await client.health(5000)
    if (!health) {
      const folder = path.resolve(ctx.io.cwd, expandHome(ctx.globals.dir ?? variableValue(ctx.io.env, 'DIR') ?? 'diagrams', ctx.io.home))
      const refused = refusedUntilItAnswers(ctx, client.url)
      return {
        json: { running: false, url: client.url, folder, usedByCommandsHere: refused !== undefined },
        text: `No ${NAME.display} server is answering at ${client.url}.\nStart one with: ${commandName()} serve --background   (it returns at once; plain "${commandName()} serve" runs until interrupted)\n${refused ?? `Until then, commands work on the folder ${folder} directly.`}`,
        exit: EXIT.unavailable,
      }
    }
    const owner = health.startedBy === undefined ? {} : { startedBy: health.startedBy }
    const stamp = (iso: string | null | undefined): string => (iso ? age(iso) : '')
    // Pictures are drawn by the web app and everything else by the server: when the two were built apart, say so.
    const stale = health.built && health.appBuilt && Date.parse(health.built) - Date.parse(health.appBuilt) > 60_000
    const folder = path.resolve(ctx.io.cwd, expandHome(ctx.globals.dir ?? variableValue(ctx.io.env, 'DIR') ?? 'diagrams', ctx.io.home))
    const used = ctx.globals.server !== undefined || variableValue(ctx.io.env, 'SERVER') !== undefined || health.startedBy === undefined || (await sameFolder(health.workspace, folder))
    return {
      json: { running: true, url: client.url, workspace: health.workspace, diagrams: health.diagrams, app: health.app, api: health.api, pid: health.pid ?? null, version: health.version ?? null, ...(health.filesVersion === undefined ? {} : { filesVersion: health.filesVersion }), built: health.built ?? null, appBuilt: health.appBuilt ?? null, usedByCommandsHere: used, ...owner },
      text:
        `${runningAt(client.url)}${health.pid ? ` (process ${health.pid})` : ''}\n` +
        `  Workspace  ${health.workspace} (${plural(health.diagrams, 'diagram')})\n` +
        `  Web app    ${health.app ? `built${stamp(health.appBuilt) ? ` ${stamp(health.appBuilt)} UTC` : ''}` : webAppWords().status}` +
        (stamp(health.built) ? `\n  Server     built ${stamp(health.built)} UTC` : '') +
        (health.filesVersion === undefined ? '' : `\n             The files of this app were updated to ${showBare(String(health.filesVersion))}, and this server still runs ${showBare(String(health.version))}: stop it and start it again.`) +
        (stale ? `\n             The web app is older than the server: pictures may not show what newer exports do. ${webAppWords().old}` : '') +
        (health.startedBy === undefined
          ? `\n  Stop it with: ${stopLine(client.url, ctx.io.env)}`
          : `\n  Started by ${health.startedBy === 'mcp' ? 'an agent session (the MCP server)' : health.startedBy}: it stops with it.`) +
        (used ? '' : `\n  Commands run from this folder do NOT use it: they work on ${folder}. Add --server ${client.url} to work on its diagrams.`),
    }
  },
}

export const diagramCommands: Command[] = [listCommand, newCommand, showCommand, outlineCommand, checkCommand, threatsCommand, responseCommand, undoCommand, deleteCommand, openCommand]
