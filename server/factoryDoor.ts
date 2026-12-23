import { mkdirSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { homedir, tmpdir } from 'node:os'
import path from 'node:path'
import { listFactoryFolder, readFactoryFolder } from '../cli/factoryFolder'
import { LONGEST_PATH } from '../cli/pathSaid'
import { summarize } from '../src/api'
import { drawnKeepingItsFolder, factoryDrawing, notKept } from '../src/api/openFactory'
import { showsNothing, withoutUnseen } from '../src/api/unseen'
import { breaksALine, describe, inMarks } from '../src/extend/format'
import { counted } from '../src/extend/packs/leftSays'
import { formatCount } from '../src/factory/words'
import { cutTo } from '../src/model/line'
import { cleanText, LIMITS, serializeDocument } from '../src/model/validate'
import { NAME } from '../src/name.mjs'
import { FACTORY_FILE, FACTORY_FOLDER_LIMITS, FACTORY_WITH_NO_NAME, factoryTree, filesRefusedSaid, folderNamed, keptSaid, ledByADot, linesLeftSaid, looksSecret, notListedSaid, NOTHING_MADE, notWhole, readFactory, refusedSaid, staysSaid, tooLargeSaid, unreadable, withoutUnread, wordDrawn } from '../src/openFactory'
import type { LooksSecret, NotListed, Unreadable } from '../src/openFactory'
import { nameSaid } from '../src/openFactory/words'
import { DIAGRAM_FILE_BYTES } from './diagramBytes'
import { inFolderHeld, namesAFile, namesOf, ownFolderAt, seenAt } from './keptFolder'
import type { FolderNames } from './keptFolder'
import { fromOwnPage } from './ownPage'
import { JSON_AND_NOTHING_ELSE } from './packs'

/**
 * Factory folders (Open Factory Spec) for the page of the app: the folders that a person copied into
 * `<workspace>/open-factory/`, and the two routes under `/api/open-factory` that list them and draw one.
 *
 * What is read here is a stranger's folder, so:
 * - THE SERVER LISTS THE FOLDER ITSELF AND A REQUEST NEVER NAMES A PATH. The one thing that a request names is a
 *   folder, by one name, and it is looked up among the names that this server listed for that very request.
 * - NO LINK IS FOLLOWED: not `open-factory`, not a folder in it, not its factory.yaml, not a file of a folder.
 *   `open-factory` is held open for a whole question and every folder is named beneath it (`inFolderHeld`), so
 *   what comes to stand under its name meanwhile is not looked at.
 * - A QUESTION WRITES NOTHING: no drawing is made in the workspace, nothing is laid into a folder, no folder is
 *   made. The one thing that is made is the empty `open-factory`, when the server starts (`makeOpenFactoryFolder`).
 * - ONE READER: what lies inside a folder is listed and opened by the reader of the command line
 *   (cli/factoryFolder.ts), and a folder is drawn by the steps of `new --from-open-factory`, in their order.
 * - THE READER STEPS THE PROCESS INTO THE FOLDER THAT IT LISTS and puts it back. A server may look this way
 *   only while nothing of it reads the disk by a path that is not whole. Its own paths are whole but for those
 *   that the environment gives it, so a look is made only where the temporary folder and the home are whole
 *   paths (`cannotLook`). A question is answered in one go: no other request runs between its looks. Where a
 *   look could not begin, the answer says so. Where a look fails, the process is put back in the folder that
 *   the server was started in, by the whole path that was kept at the start; where it cannot be, it is stepped
 *   to the root of the disk and this process looks at no folder again (`backWhereStarted`).
 * - THE ANSWERS ARE FOR THIS SERVER'S OWN PAGE: a page of another site or of another local port is refused
 *   before the folder is looked at. A drawing holds what the files of a stranger say, so it is answered only
 *   to a request that names the app's page as where it comes from: the page, or a program of this computer
 *   that writes that itself (`fromOwnPage`). A program that names no page draws a folder with the command line.
 * - EVERYTHING HAS A BOUND (`FACTORY_DOOR_LIMITS`, and the reader's own), and a name of a folder stands in a
 *   sentence in quotation marks that it cannot close.
 *
 * Every question reads the folder anew: a folder that was copied in or changed is there at the next one.
 */

/** The folder of a workspace that factory folders are copied into. */
export const OPEN_FACTORY_FOLDER = 'open-factory'

/**
 * Makes the folder `open-factory` of a workspace where nothing stands under that name, as the folder of packs
 * is made. One name is made, inside the workspace's own folder and nowhere else: the workspace is not made for
 * it, and what stands under the name already (a folder, a file, a link wherever it points) is left as it is,
 * so nothing is ever made through a link.
 */
export function makeOpenFactoryFolder(dir: string): void {
  try {
    mkdirSync(path.join(dir, OPEN_FACTORY_FOLDER))
  } catch {
    // The name is taken, or the workspace cannot be written: the list says where a factory folder goes either way.
  }
}

/** The address that draws a folder, after its name. */
const OPEN = 'open'

export const FACTORY_DOOR_LIMITS = {
  /** Names of `open-factory` that are looked at. */
  names: 1_000,
  /** Factory folders that one list holds. */
  folders: 40,
  /** Names that the count of one folder's files looks at: with `folders`, 40,000 names in one list in all. */
  countedNames: 1_000,
  /** Letters of a folder's name. */
  name: 80,
  /** Letters of a sentence. */
  sentence: 400,
} as const

/** A factory folder of the list. */
export interface FactoryFolderRow {
  name: string
  /** The files of it that are read; null where they were not counted, which a sentence says. */
  files: number | null
}

/** What `GET /api/open-factory` answers. */
export interface FactoryFolders {
  /** Where the folders lie, or would lie: the one path of the disk that an answer holds. */
  path: string
  /** The folders that hold a plain factory.yaml at their top, in the order of their names. */
  folders: FactoryFolderRow[]
  said: string[]
}

/** What `POST /api/open-factory/<name>/open` answers: the drawing of the folder, which keeps every file that was read. */
export interface FactoryFolderDrawn {
  /** The name of the drawing: the factory's. */
  name: string
  /** The drawing as the text of a diagram's file. */
  file: string
  shapes: number
  lines: number
  layers: number
  /** Files of the folder that the drawing keeps. */
  kept: number
  said: string[]
}

export interface FactoryDoorAsk {
  req: IncomingMessage
  res: ServerResponse
  /** The address after `open-factory`. */
  parts: string[]
  /** The workspace's folder. */
  dir: string
  send: (res: ServerResponse, status: number, body: unknown) => void
  fail: (status: number, message: string, details?: Record<string, unknown>) => never
}

const IN_THE_WORKSPACE = `"${OPEN_FACTORY_FOLDER}" in this workspace`

const NOT_FOR_OTHER_PAGES = `The factory folders of a workspace are told to programs on this computer and to the ${NAME.display} app this server serves, not to other web pages.`
const FOR_THE_APP_ALONE = `Only the ${NAME.display} app that this server serves opens a factory folder here. A program draws one with the command line.`
const NO_WHOLE_PATHS = `This server looks at no factory folder: it was started with a temporary folder or a home folder that is not a whole path. Start ${NAME.display} again with both written from the top.`
const NO_LOOK_FROM_HERE = `This server cannot look at a factory folder: the folder that it was started in cannot be entered by its own path. Start ${NAME.display} from another folder.`
const NOT_LISTED = `${IN_THE_WORKSPACE} could not be listed. Nothing in it was read.`
const LOOKS_NO_MORE = `This server looks at no factory folder any more: the folder that it was started in was moved or replaced during a look. Start ${NAME.display} again.`

/** A sentence within the bound of one: no word of a file makes an answer longer than that. */
const within = (sentence: string): string => (sentence.length <= FACTORY_DOOR_LIMITS.sentence ? sentence : `${cutTo(sentence, FACTORY_DOOR_LIMITS.sentence - 1)}…`)

/** The folder that the process stands in, by its whole path and which folder it is; null where the system does not say it. */
function standsIn(): { path: string; is: string } | null {
  try {
    const is = ownFolderAt('.')
    return is === null ? null : { path: process.cwd(), is }
  } catch {
    return null
  }
}

/** The folder that the server was started in, kept once: a look that fails is put back there, by this path and no other. */
const STARTED_IN = standsIn()

/** True from the moment that the process could not be put back in the folder that the server was started in. */
let lost = false

/** Why no folder is looked at now; null where one may be. */
function cannotLook(): string | null {
  if (lost) return LOOKS_NO_MORE
  if (STARTED_IN === null) return NO_LOOK_FROM_HERE
  return path.isAbsolute(tmpdir()) && path.isAbsolute(homedir()) ? null : NO_WHOLE_PATHS
}

/**
 * True where the process stands in the folder that the server was started in, after a look that failed: it is
 * put back there by the path that was kept at the start where the look left it elsewhere. Where it cannot be
 * put back, it is stepped to the root of the disk, out of every folder of a look, and no look is made again:
 * whatever the server asks later of the folder that it stands in, it never asks of a stranger's folder.
 */
function backWhereStarted(): boolean {
  const stands = (): boolean => STARTED_IN !== null && ownFolderAt('.') === STARTED_IN.is
  if (stands()) return true
  try {
    if (STARTED_IN !== null) process.chdir(STARTED_IN.path)
  } catch {
    // Said by the answer below: the folder is gone from its path, or may not be entered.
  }
  if (stands()) return true
  lost = true
  process.chdir(path.sep)
  return false
}

/** One of the reader's own two failures: a plain error, not the system's and not a fault of the code. */
const isTheReaders = (error: unknown): boolean => error instanceof Error && error.constructor === Error && !('code' in error)

/**
 * What a look of the reader answers. The reader fails where it cannot begin a look and where it cannot put
 * the process back: `refuse` is handed the sentence of the one or the other, and after the second no look is
 * made again.
 */
function looking<Answer>(look: () => Answer, refuse: (sentence: string) => never): Answer {
  try {
    return look()
  } catch (error) {
    const back = backWhereStarted()
    if (!isTheReaders(error)) throw error
    return refuse(back ? NO_LOOK_FROM_HERE : LOOKS_NO_MORE)
  }
}

/**
 * True where a name holds what no person sees, as far as the app knows it: a line break or a mark that turns a
 * line (`breaksALine`), a mark of the app's list of unseen ones (`withoutUnseen`: the joiners of Persian and
 * Hindi are not among them), a blank at either end, or nothing to see at all. Two such names read alike.
 */
const holdsUnseen = (name: string): boolean => breaksALine(name) || withoutUnseen(name) !== name || name.trim() !== name || showsNothing(name)

/** Why the door lists no folder under a name, in the order that a name is asked, with what a sentence says of one such folder and of several. */
const PASSED_OVER: ReadonlyArray<{ holds: (name: string) => boolean; one: string; several: string }> = [
  { holds: ledByADot, one: 'its name begins with a dot', several: 'their names begin with a dot' },
  {
    holds: holdsUnseen,
    one: `its name holds a line break or one of the other unseen marks that ${NAME.display} knows, or begins or ends with a blank`,
    several: `their names hold a line break or one of the other unseen marks that ${NAME.display} knows, or begin or end with a blank`,
  },
  { holds: (name) => name.length > FACTORY_DOOR_LIMITS.name, one: `its name is longer than ${FACTORY_DOOR_LIMITS.name} characters`, several: `their names are longer than ${FACTORY_DOOR_LIMITS.name} characters` },
]

/** What `open-factory` holds, by its names alone. */
interface Standing {
  /** The folders of their own that hold a plain factory.yaml at their top and are passed over for nothing of their names, in the order of their names: `FACTORY_DOOR_LIMITS.folders` at the most. */
  names: string[]
  said: string[]
}

/**
 * The factory folders beneath `at`, the folder `open-factory` as it is held open. Each name is asked what it
 * is itself, and its factory.yaml too: a link is no folder and no file. A factory folder that is passed over
 * for its name is counted and said by its reason, never by its name.
 */
function standingBeneath(at: string): Standing {
  let read: FolderNames
  try {
    read = namesOf(at, FACTORY_DOOR_LIMITS.names)
  } catch {
    return { names: [], said: [NOT_LISTED] }
  }
  const factories = read.names.filter((name) => namesAFile(name) && ownFolderAt(path.join(at, name)) !== null && isPlainFile(path.join(at, name, FACTORY_FILE)))
  const passedOverFor = (name: string) => PASSED_OVER.find((why) => why.holds(name))
  const holding = factories.filter((name) => passedOverFor(name) === undefined)
  const past = holding.length - FACTORY_DOOR_LIMITS.folders
  return {
    names: holding.slice(0, FACTORY_DOOR_LIMITS.folders),
    said: [
      ...(read.more ? [`${IN_THE_WORKSPACE} holds more than ${formatCount(FACTORY_DOOR_LIMITS.names)} names: what is past them was not looked at.`] : []),
      ...PASSED_OVER.flatMap((why) => {
        const many = factories.filter((name) => passedOverFor(name) === why).length
        return many === 0 ? [] : [`${counted(many, 'factory folder')} ${many === 1 ? `is not listed: ${why.one}` : `are not listed: ${why.several}`}.`]
      }),
      ...(past > 0 ? [`${counted(past, 'more factory folder')} ${past === 1 ? 'is' : 'are'} not listed: one list holds ${FACTORY_DOOR_LIMITS.folders} at the most.`] : []),
    ],
  }
}

/** True where a plain file stands at the path itself. */
function isPlainFile(file: string): boolean {
  const seen = seenAt(file)
  return seen !== undefined && seen !== 'unseen' && seen.isFile()
}

/** Why nothing of `open-factory` is read: a sentence, or null where nothing stands there. Undefined where it is a folder of its own. */
function notRead(folder: string): string | null | undefined {
  const there = seenAt(folder)
  if (there === undefined) return null
  if (there === 'unseen') return `${IN_THE_WORKSPACE} could not be looked at. Nothing in it was read.`
  if (there.isDirectory()) return undefined
  return `${IN_THE_WORKSPACE} is ${there.isSymbolicLink() ? 'a link' : 'a file'}, not a folder of its own. Nothing in it was read.`
}

/**
 * What a step answers of `open-factory`, held open while the step lasts; else why nothing of it is read (null
 * where nothing stands there). A folder that goes or becomes a link before it is held is not listed.
 */
function inOpenFactory<Answer>(folder: string, step: (at: string) => Answer): Answer | { not: string | null } {
  const not = notRead(folder)
  if (not !== undefined) return { not }
  let begun = false
  try {
    return inFolderHeld(folder, (at) => {
      begun = true
      return step(at)
    })
  } catch (error) {
    // What the step fails with is its own: only a folder that could not be held is said here.
    if (begun) throw error
    return { not: NOT_LISTED }
  }
}

/** True where a folder that was listed is no folder of its own when it is looked at: it went, or a link or a file stands under its name. */
const isGone = (why: NotListed): boolean => why === 'missing' || why === 'link' || why === 'notAFolder'

/**
 * How many files of the folder `name` beneath `at` are read, by a listing of its own within the door's bound
 * of names; else why they were not counted, as the end of a sentence: the folder went or changed after it was
 * listed, it holds more names than a count looks at, or its factory.yaml is one that is not read.
 */
function filesCounted(at: string, name: string, refuse: (sentence: string) => never): number | string {
  const named = inMarks(name)
  const limits = { ...FACTORY_FOLDER_LIMITS, names: FACTORY_DOOR_LIMITS.countedNames }
  const listing = looking(() => listFactoryFolder(path.join(at, name), limits), refuse)
  if (typeof listing === 'string') return isGone(listing) ? 'it was taken away or exchanged while it was listed.' : notListedSaid(listing, named)
  if (listing.cut) return `it could not be listed whole within ${formatCount(limits.names)} names.`
  const tree = factoryTree(listing, { limits })
  return 'refused' in tree ? refusedSaid(tree, named, limits) : tree.files.length
}

/** The list of a workspace's factory folders. `refuse`: answers a sentence where the server cannot look. */
function listed(dir: string, refuse: (sentence: string) => never): FactoryFolders {
  const folder = path.join(dir, OPEN_FACTORY_FOLDER)
  const whereSaid = folderNamed(folder, LONGEST_PATH)
  const read = inOpenFactory(folder, (at) => {
    const standing = standingBeneath(at)
    const counts = standing.names.map((name) => ({ name, files: filesCounted(at, name, refuse) }))
    return {
      folders: counts.map(({ name, files }): FactoryFolderRow => ({ name, files: typeof files === 'number' ? files : null })),
      said: [
        ...(counts.length === 0 && standing.said.length === 0 ? [`No factory folder in ${whereSaid} yet. Copy one there: a folder with a ${FACTORY_FILE} at its top.`] : []),
        ...standing.said,
        ...counts.flatMap(({ name, files }) => (typeof files === 'number' ? [] : [`The files of ${inMarks(name)} were not counted: ${files}`])),
      ],
    }
  })
  if (!('not' in read)) return { path: folder, folders: read.folders, said: read.said.map(within) }
  return { path: folder, folders: [], said: [within(read.not ?? `There is no folder ${whereSaid} yet. Make it and copy a factory folder there: a folder with a ${FACTORY_FILE} at its top.`)] }
}

/** Why nothing of a folder is read: one of its files looks like it holds a secret. The file and the line are named, never the value; the page leaves no file out, so the way on is the command line's. */
function secretSaid({ file, line, looks }: LooksSecret): string {
  const wayOn = file === FACTORY_FILE ? 'Take the value out.' : 'Open it with the command line and leave that file out.'
  return `${nameSaid(file)}${line === null ? ' looks like' : `, line ${line} looks like it holds`} ${looks}. A factory folder holds names of secrets, never a secret. Nothing was read. ${wayOn}`
}

/** A folder that was listed and is no factory folder of its own any more when it is read. */
const goneSaid = (named: string): string => `${named} is no longer a factory folder of its own in ${IN_THE_WORKSPACE}: it was taken away or exchanged. Nothing was read.`

/**
 * What was left of a folder that was not read whole, as the end of a sentence: the first file or folder that
 * the spec names and that was not read, with its reason as the command line says it, and how many more there
 * are; where there is none, the names past the reader's bound.
 */
function leftSaid(left: readonly Unreadable[]): string {
  const [first, ...more] = left
  if (first === undefined) return `the names past the first ${formatCount(FACTORY_FOLDER_LIMITS.names)} of the folder.`
  const said = `${nameSaid(first.path)}${first.line === null ? '' : `, line ${first.line}`}: ${first.reason}`
  return more.length === 0 ? said : `${said} ${formatCount(more.length)} more were not read either.`
}

/**
 * The drawing of the folder `name` beneath `at`, by the steps of `new --from-open-factory` in their order: the
 * listing and its refusals, the screen of secrets, the reader of the files, a folder that was not read whole,
 * one that is too large to draw, the factory's name cleaned and cut, the drawing that keeps its folder.
 */
function drawn(at: string, name: string, fail: FactoryDoorAsk['fail']): FactoryFolderDrawn {
  const named = inMarks(name)
  const refuse = (sentence: string): never => fail(422, within(sentence))
  const read = looking(
    () => readFactoryFolder(path.join(at, name)),
    (sentence) => fail(503, sentence),
  )
  if (typeof read === 'string') return isGone(read) ? fail(404, goneSaid(named)) : refuse(notListedSaid(read, named))
  if ('refused' in read.tree) return refuse(refusedSaid(read.tree, named))
  const secret = looksSecret(read.files)
  if (secret !== null) return refuse(secretSaid(secret))
  const factory = readFactory(read.files)
  if ('refused' in factory) return refuse(filesRefusedSaid(factory))
  const tree = withoutUnread(
    read.tree,
    factory.unread.map((refused) => refused.file),
  )
  if (notWhole(tree).length > 0) return refuse(`${named} was not read whole. ${NOTHING_MADE.notWhole} Not read: ${leftSaid(unreadable(tree, factory))}`)
  const drawing = factoryDrawing(factory)
  if ('tooLarge' in drawing) return refuse(tooLargeSaid(drawing.shapes, drawing.lines))

  const written = wordDrawn(factory.name ?? '', 'name').replace(/\s+/g, ' ').trim() || FACTORY_WITH_NO_NAME
  const kept = drawnKeepingItsFolder(cutTo(cleanText(written, 'name'), LIMITS.name), drawing, factory)
  const file = serializeDocument(kept.doc)
  if (Buffer.byteLength(file) > DIAGRAM_FILE_BYTES) return refuse(`Nothing was drawn: the drawing of ${named} with its files would be larger than a diagram's file may be.`)
  const unkept = notKept(factory).length
  const keptFiles = factory.files.length - unkept
  const { shapes, connectors, layers } = summarize(kept.doc)
  return { name: kept.doc.name, file, shapes, lines: connectors, layers, kept: keptFiles, said: [...linesLeftSaid(drawing.linesLeft), ...staysSaid(drawing.stays), keptSaid(keptFiles, unkept)].map(within) }
}

/** The drawing of the folder that a request names, where this server lists it; else a refusal. */
function opened(dir: string, name: string, fail: FactoryDoorAsk['fail']): FactoryFolderDrawn {
  const noSuch = (): never => fail(404, `There is no factory folder ${describe(name)} in ${IN_THE_WORKSPACE}.`)
  const read = inOpenFactory(path.join(dir, OPEN_FACTORY_FOLDER), (at) => (standingBeneath(at).names.includes(name) ? drawn(at, name, fail) : noSuch()))
  return 'not' in read ? noSuch() : read
}

/**
 * The two routes under `/api/open-factory`: `GET /api/open-factory` and `POST /api/open-factory/<name>/open`.
 * False where the address is neither, for the server to say that no route stands there, as it says of every
 * address; a page of another site is refused before that.
 */
export function factoryDoorRoute({ req, res, parts, dir, send, fail }: FactoryDoorAsk): boolean {
  // Laid before anything is answered, so that a refusal carries them as an answer does.
  for (const [name, value] of Object.entries(JSON_AND_NOTHING_ELSE)) res.setHeader(name, value)
  if (!fromOwnPage(req)) return fail(403, NOT_FOR_OTHER_PAGES)
  const draws = parts.length === 2 && parts[1] === OPEN
  if (parts.length > 0 && !draws) return false
  const method = req.method ?? 'GET'
  const takes = draws ? 'POST' : 'GET'
  if (method !== takes) return fail(405, `${method} is not supported here. Use ${takes}.`, { allow: [takes] })
  if (draws && req.headers.origin === undefined) return fail(403, FOR_THE_APP_ALONE)
  const cannot = cannotLook()
  if (cannot !== null) return fail(503, cannot)
  send(res, 200, draws ? opened(dir, parts[0], fail) : listed(dir, (sentence) => fail(503, sentence)))
  return true
}
