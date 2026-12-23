import { randomUUID } from 'node:crypto'
import { constants, unlinkSync } from 'node:fs'
import { access, copyFile, link, lstat, mkdir, open, readdir, realpath, stat, unlink } from 'node:fs/promises'
import type { BigIntStats, Dirent } from 'node:fs'
import type { FileHandle } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { NOTICES_FILE } from '../../src/embed/block/besideNames'
import { BLOCK_CONTRACT, VIEWER_FILE } from '../../src/embed/block/blockAddress.mjs'
import { NAME as PRODUCT_NAME } from '../../src/name.mjs'
import { CliError, EXIT } from '../errors'
import { throughALink } from '../files'
import { bytes } from '../format'
import { installedAs, makeWhole } from '../host/installed'
import type { Installed } from '../host/installed'
import { pathSaid } from '../pathSaid'
import { appDir, packageRoot, rootFrom } from '../paths'

/**
 * The viewer beside a page: `embed --out <page> --offline` writes the viewer's file of this copy of the app
 * and the file of its licences into the folder of the page, so the page shows its diagram with no network.
 * The person typed neither name, so neither is ever written over: a file that stands under a name is left
 * where it holds the same bytes, and the command refuses where it holds anything else. The page is written
 * in place, as every page of --out is. Every look comes
 * before the first byte, and the page is written last, so no page stands whose script names a file that is
 * not there.
 */

/** A copy of the app as the option reads it: the folder of its built app, how the copy came here, and whether the folder that was taken for the copy is its own. */
export interface AppCopy {
  folder: string
  kind: Installed
  ownRoot: boolean
}

/**
 * Whether a folder that was taken for a copy of the app is that copy's own: its package.json says the app,
 * and the code lies where a copy keeps it: a built copy in one folder under its root, the sources of this
 * file in cli/commands. A folder further above that says the app is not the copy.
 */
export function rootIsTheCopysOwn(root: string, code: string): boolean {
  const down = path.relative(root, code)
  const oneFolderUnder = down !== '' && down !== '..' && !down.includes(path.sep) && !path.isAbsolute(down)
  return (oneFolderUnder || down === path.join('cli', 'commands')) && rootFrom(root) === root
}

/** The copy that this command runs from. */
export const thisCopy = (): AppCopy => ({ folder: appDir(), kind: installedAs(), ownRoot: rootIsTheCopysOwn(packageRoot(), path.dirname(fileURLToPath(import.meta.url))) })

/** One of the two files: its name, what a sentence calls it, and the most bytes that one is read of. */
interface KeptFile {
  name: string
  what: string
  most: number
}

/** The two files in the order they are written. The build keeps the viewer under a budget of its own; these bounds stand well over it, so that a file of the app is never read without one. */
export const BESIDE_THE_PAGE: readonly KeptFile[] = [
  { name: VIEWER_FILE, what: 'the viewer', most: 16 * 1024 * 1024 },
  { name: NOTICES_FILE, what: 'the licences file of the viewer', most: 4 * 1024 * 1024 },
]

/** Where a copy of the app keeps one of the two files. */
export const keptAt = (app: AppCopy, name: string): string => path.join(app.folder, BLOCK_CONTRACT, name)

/** Why a file gave no bytes. */
type NoBytes = 'gone' | 'not plain' | 'too large' | 'unreadable'

/** Opens to read, follows no link at the name and does not wait on a pipe; a system without those flags reads them as nothing. */
const READ_THE_FILE_ITSELF = constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK

const codeOf = (error: unknown): string | undefined => (error as NodeJS.ErrnoException).code

/** At most `size` bytes of an open file, from its start. */
async function firstBytes(handle: FileHandle, size: number): Promise<Uint8Array> {
  const buffer = new Uint8Array(size)
  let have = 0
  while (have < size) {
    const { bytesRead } = await handle.read(buffer, have, size - have, have)
    if (bytesRead === 0) break
    have += bytesRead
  }
  return buffer.subarray(0, have)
}

/**
 * The bytes of a plain file of `most` bytes at the most, or why there are none. What is no plain file (a
 * link, a folder, a pipe, a device) is never opened, and a file is held against the size before it is read.
 */
async function plainBytes(file: string, most: number): Promise<Uint8Array | NoBytes> {
  let found
  try {
    found = await lstat(file)
  } catch (error) {
    return codeOf(error) === 'ENOENT' || codeOf(error) === 'ENOTDIR' ? 'gone' : 'unreadable'
  }
  if (!found.isFile()) return 'not plain'
  if (found.size > most) return 'too large'
  const handle = await open(file, READ_THE_FILE_ITSELF).catch(() => undefined)
  if (handle === undefined) return 'unreadable'
  try {
    const opened = await handle.stat()
    if (!opened.isFile()) return 'not plain'
    return opened.size > most ? 'too large' : await firstBytes(handle, opened.size)
  } finally {
    await handle.close()
  }
}

/** What is wrong with a file of the app that gave no bytes or none to use, or nothing where it can be used. */
function unusable(got: Uint8Array | NoBytes, most: number): string | undefined {
  if (got instanceof Uint8Array) return got.byteLength === 0 ? 'is empty' : undefined
  return { gone: 'is not there', 'not plain': 'is not a plain file', 'too large': `is larger than ${bytes(most)}`, unreadable: 'cannot be read' }[got]
}

/**
 * The bytes of the two files as a copy of the app keeps them, in the order of the table.
 * @throws CliError (exit 5) where either is not there, is no plain file, is empty or is past its bound
 */
async function keptByTheApp(app: AppCopy): Promise<Uint8Array[]> {
  const kept: Uint8Array[] = []
  for (const { name, what, most } of BESIDE_THE_PAGE) {
    const file = keptAt(app, name)
    const got = await plainBytes(file, most)
    const why = unusable(got, most)
    if (why !== undefined || !(got instanceof Uint8Array)) {
      throw new CliError(`--offline writes the viewer of this copy of ${PRODUCT_NAME.display} beside the page, and ${what} ${why} (${pathSaid(file)}), so nothing was written. ${makeWhole(app.kind)}`, EXIT.unavailable)
    }
    kept.push(got)
  }
  return kept
}

/** One of the two files as it goes beside a page: where, its bytes, and whether a file with those bytes stands there already. */
export interface ToLay {
  name: string
  at: string
  bytes: Uint8Array
  there: boolean
}

/**
 * Whether a file with the same bytes stands under a name already.
 * @throws CliError (exit 4) where anything else stands there: other bytes, a link, a folder, a pipe, a device
 */
async function sameStandsAt(at: string, expected: Uint8Array, what: string): Promise<boolean> {
  const got = await plainBytes(at, expected.byteLength)
  if (got === 'gone') return false
  if (got instanceof Uint8Array && Buffer.compare(got, expected) === 0) return true
  throw new CliError(
    `${pathSaid(at)} is there already and is not ${what} of this copy of ${PRODUCT_NAME.display}. --offline never writes over a file, so nothing was written: move it away, or give --out a page in another folder.`,
    EXIT.refused,
  )
}

/** Said where the folder of the page takes no file. The exit is the one that a page of --out alone gets there. */
const cannotBeWritten = (folder: string): CliError => new CliError(`The folder ${pathSaid(folder)} cannot be written to, so nothing was written: give --out a page in a folder that can.`, EXIT.failed)

/**
 * Refuses a folder that stands and takes no file. One that is not there yet is made later, as for every page.
 * @throws CliError (exit 1)
 */
async function folderTakesFiles(folder: string): Promise<void> {
  const found = await stat(folder).catch(() => undefined)
  if (found === undefined) return
  const taken = found.isDirectory() && (await access(folder, constants.W_OK | constants.X_OK).then(() => true, () => false))
  if (!taken) throw cannotBeWritten(folder)
}

/** Where a folder really is, one that is not there yet too: the real path of the nearest folder that is there, and the rest under it. */
async function reallyAt(folder: string): Promise<string> {
  const rest: string[] = []
  let at = path.resolve(folder)
  for (;;) {
    const real = await realpath(at).catch(() => undefined)
    if (real !== undefined) return path.join(real, ...rest)
    const above = path.dirname(at)
    if (above === at) return path.join(at, ...rest)
    rest.unshift(path.basename(at))
    at = above
  }
}

/**
 * Refuses a folder of the page that is the built app of the copy or lies in it, by where both really are:
 * the built app is served and handed on as it is, so it is no place for a page.
 * @throws CliError (exit 4)
 */
async function folderIsNotOfTheBuiltApp(folder: string, app: AppCopy): Promise<void> {
  const down = path.relative(await reallyAt(app.folder), await reallyAt(folder))
  const outside = down === '..' || down.startsWith(`..${path.sep}`) || path.isAbsolute(down)
  if (outside) return
  throw new CliError(
    `The folder ${pathSaid(folder)} is part of the built app of this copy of ${PRODUCT_NAME.display} (${pathSaid(app.folder)}), so nothing was written: choose a folder of your own for the page.`,
    EXIT.refused,
  )
}

/**
 * Refuses a name of the page under which something stands that is no plain file, or a plain file that has
 * more than one name: a page is written into the file that is there, and so into every name of that file.
 * @throws CliError (exit 4)
 */
async function pageNameTakesAPage(page: string): Promise<void> {
  const found = await lstat(page).catch(() => undefined)
  if (found === undefined) return
  if (found.isFile() && found.nlink > 1) throw new CliError(`${pathSaid(page)} is one file under more than one name, and a page is written into the file that is there, so nothing was written: give --out another name.`, EXIT.refused)
  if (found.isFile()) return
  if (found.isSymbolicLink()) throw throughALink(page)
  throw new CliError(`${pathSaid(page)} is there and is not a plain file, so no page can be written under that name and nothing was written: give --out another name.`, EXIT.refused)
}

/**
 * Every look that the option takes, and nothing written: the two files of the app, the folder of the page,
 * the name of the page, and the two names beside it.
 * @throws CliError (exit 5) for a copy of the app without its viewer or without a package.json of its own, (exit 1) for a folder that takes no file, (exit 4) for a folder in the built app, a page of several names, and a name that holds anything but the same file
 */
export async function lookedBeside(page: string, app: AppCopy): Promise<ToLay[]> {
  if (!app.ownRoot) {
    // How the copy came here was read from a folder that is not the copy's, so the way out is the one of any copy that lacks a file.
    throw new CliError(`--offline writes the viewer of this copy of ${PRODUCT_NAME.display} beside the page, and the folder of this copy holds no package.json of ${PRODUCT_NAME.display}, so nothing was written. ${makeWhole('other')}`, EXIT.unavailable)
  }
  const kept = await keptByTheApp(app)
  const folder = path.dirname(page)
  await folderIsNotOfTheBuiltApp(folder, app)
  await folderTakesFiles(folder)
  await pageNameTakesAPage(page)
  const toLay: ToLay[] = []
  for (const [index, { name, what }] of BESIDE_THE_PAGE.entries()) {
    const at = path.join(folder, name)
    toLay.push({ name, at, bytes: kept[index], there: await sameStandsAt(at, kept[index], what) })
  }
  return toLay
}

/** What a disk says that takes no second name for a file. */
const NO_SECOND_NAME = new Set(['EPERM', 'ENOTSUP', 'EOPNOTSUPP', 'ENOSYS'])

/** The name of its own under which a run writes one of the two files, in the folder of the page. */
const ownName = (name: string): string => `.${name}.${randomUUID()}.part`

/** What stands between the two ends of such a name: the form of a random UUID. */
const BETWEEN = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/

const hasTheFormOfAnOwnName = (found: string): boolean =>
  found.endsWith('.part') && BESIDE_THE_PAGE.some(({ name }) => found.startsWith(`.${name}.`) && BETWEEN.test(found.slice(name.length + 2, -'.part'.length)))

/** How many of such files a run names: the rest are counted. */
export const PARTS_NAMED = 5

/** The files beside a page that have the form of a run's own name: the first of them by their names, and how many there are. */
export interface PartsLeft {
  named: string[]
  count: number
}

/**
 * The plain files beside a page that have the form of a run's own name: a run that was stopped by force can
 * leave one, and a run that writes there at this moment has one. They are found by one listing of the
 * folder, never opened and never removed, and what is no plain file is not among them. Asked before this
 * run writes, so its own are not among them.
 */
export async function partsLeftBeside(page: string): Promise<PartsLeft> {
  const folder = path.dirname(page)
  const listed = await readdir(folder, { withFileTypes: true }).catch(() => [] as Dirent[])
  const names = listed.filter((found) => found.isFile() && hasTheFormOfAnOwnName(found.name)).map((found) => found.name).sort()
  return { named: names.slice(0, PARTS_NAMED).map((name) => path.join(folder, name)), count: names.length }
}

/** The ways a person stops the command: an interrupt from the keyboard, an asked end, a hang-up. */
const STOPS = ['SIGINT', 'SIGTERM', 'SIGHUP'] as const

/** The file of its own name that a run has on the disk at this moment, where it has one. */
interface Held {
  own: string | undefined
}

/** Takes the file of the run's own name off, where one is on the disk. */
function takenOff(held: Held): void {
  if (held.own === undefined) return
  try {
    unlinkSync(held.own)
  } catch {
    // Gone already: there is nothing of this run to take off.
  }
}

/**
 * Runs the steps of a run that write beside a page. A stop in that while first takes off the file of its own
 * name that the run has on the disk at that moment, then ends the command the way that stop ends one that
 * listens for none. The listeners are laid once and stand from the first step to the last, so a stop is
 * heard between two steps too.
 */
async function withItsFileTakenOffAtAStop<Done>(held: Held, steps: () => Promise<Done>): Promise<Done> {
  const noLonger = (): void => STOPS.forEach((stop) => process.off(stop, stopped))
  function stopped(stop: NodeJS.Signals): void {
    takenOff(held)
    noLonger()
    process.kill(process.pid, stop)
  }
  STOPS.forEach((stop) => process.on(stop, stopped))
  try {
    return await steps()
  } finally {
    noLonger()
  }
}

/**
 * Looks at a name again once it is laid: it holds a plain file with the bytes that this run wrote, and where
 * the name was given as a second name, that file is the very one that this run wrote (`wrote`). Anything
 * else under the name is left as it is: the run removes a file only by the name that it made up for itself.
 * @throws CliError (exit 4)
 */
async function standsAsLaid(at: string, content: Uint8Array, wrote: BigIntStats | undefined): Promise<void> {
  const found = await lstat(at, { bigint: true }).catch(() => undefined)
  const own = found !== undefined && wrote !== undefined && found.isFile() && found.dev === wrote.dev && found.ino === wrote.ino
  const got = await plainBytes(at, content.byteLength)
  const same = got instanceof Uint8Array && Buffer.compare(got, content) === 0
  if (same && (own || wrote === undefined)) return
  throw new CliError(`${pathSaid(at)} does not hold what this run wrote. Whatever stands under that name now was left as it is.`, EXIT.refused)
}

/**
 * Lays a file under a name that nothing holds: whole or not at all, and never over what appeared since the
 * look. The bytes go to a file of a name of its own in the same folder, which then gets the name as a second
 * name: that step fails where the name stands. A disk that takes no second name gets a copy that fails the
 * same way. The name is then looked at again. The file of the own name is removed again; while it is on the
 * disk `held` names it, for a stop of the command.
 */
async function laidWhole(at: string, content: Uint8Array, held: Held): Promise<void> {
  const own = path.join(path.dirname(at), ownName(path.basename(at)))
  try {
    const handle = await open(own, 'wx')
    held.own = own
    let wrote: BigIntStats
    try {
      await handle.writeFile(content)
      wrote = await handle.stat({ bigint: true })
    } finally {
      await handle.close()
    }
    const second = await link(own, at).then(
      () => true,
      async (error: unknown) => {
        if (!NO_SECOND_NAME.has(codeOf(error) ?? '')) throw error
        await copyFile(own, at, constants.COPYFILE_EXCL)
        return false
      },
    )
    await standsAsLaid(at, content, second ? wrote : undefined)
  } finally {
    if (held.own !== undefined) {
      await unlink(own).catch(() => undefined)
      held.own = undefined
    }
  }
}

/** A step that failed after the looks, said with what this run wrote before it. */
function stoppedAt(error: unknown, at: string, wrote: readonly string[]): CliError {
  const appeared = codeOf(error) === 'EEXIST'
  const said =
    error instanceof CliError
      ? error.message
      : appeared
        ? `${pathSaid(at)} appeared while the files were being written, and --offline never writes over a file.`
        : `${pathSaid(at)} could not be written (${codeOf(error) ?? (error instanceof Error ? error.message : String(error))}).`
  const stands = wrote.length === 0 ? 'No file was written before it.' : `Written before it, and still there: ${wrote.map(pathSaid).join(', ')}.`
  return new CliError(`${said} The page was not written. ${stands}`, error instanceof CliError ? error.exit : appeared ? EXIT.refused : EXIT.failed)
}

/** What became of one of the two files: its name, where it stands, its bytes, and whether this run wrote it or left the same file that stood there. */
export interface Beside {
  file: string
  out: string
  bytes: number
  written: boolean
}

/**
 * Lays the files that are not there yet, then writes the page, last. The folder is made where it is not there.
 * A stop of the command is listened for the whole while, from the first file to the page.
 * @throws CliError where a step fails: it says what this run wrote before it, and removes none of it
 */
export async function laidThenPage<Page>(page: string, toLay: readonly ToLay[], writePage: () => Promise<Page>): Promise<{ wrote: Page; beside: Beside[] }> {
  const folder = path.dirname(page)
  await mkdir(folder, { recursive: true }).catch(() => {
    throw cannotBeWritten(folder)
  })
  const held: Held = { own: undefined }
  return withItsFileTakenOffAtAStop(held, async () => {
    const wrote: string[] = []
    for (const { at, bytes: content } of toLay.filter(({ there }) => !there)) {
      await laidWhole(at, content, held).catch((error: unknown) => {
        throw stoppedAt(error, at, wrote)
      })
      wrote.push(at)
    }
    const pageWrote = await writePage().catch((error: unknown) => {
      throw stoppedAt(error, page, wrote)
    })
    return { wrote: pageWrote, beside: toLay.map(({ name, at, bytes: content, there }) => ({ file: name, out: at, bytes: content.byteLength, written: !there })) }
  })
}
