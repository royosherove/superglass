import path from 'node:path'
import { variableWritten } from '../../src/api/variables.mjs'
import { NAME } from '../../src/name.mjs'

/**
 * Which folders no turn is started in (docs/agent.md, "The folder the agent works in"), asked by what a folder
 * IS and not by its name alone. A real path is one name of a folder, and a folder can have more: a Mac's disk
 * stands a second time under `/System/Volumes/Data` with no link between the two, a file system that ignores
 * case takes another spelling, a folder can be mounted twice. Under every name a folder keeps its device and its
 * inode, so each folder is held against the refused places by those as well as by its path.
 *
 * Nothing here asks the file system: `folder.ts` does, and hands in what it was told.
 */

/** A folder as the file system knows it: the path it is compared by, and its device and inode where it gave them. */
export interface FolderIs {
  path: string
  dev?: bigint
  ino?: bigint
}

/** The places no turn is started in, each as the file system knows it. */
export interface RefusedPlaces {
  /** The home folder first, then each folder above it up to the root: none of them is taken, what lies in them may be. */
  home: readonly FolderIs[]
  /** Where programs keep keys and settings: not taken, nor anything inside. */
  keys: readonly FolderIs[]
  /** The system's own places: none is taken, nor anything inside one, but for a folder inside a place where projects are kept too (`HOLD_PROJECTS`). */
  system: readonly FolderIs[]
}

/**
 * Why a folder is not taken. 'library' is 'keys' for the home folder's Library and what is inside: refused alike,
 * and told apart because a Mac's cloud folders stand there too, so its sentence says another thing. 'appdata' is
 * 'keys' for the home folder's AppData on Windows and what is inside: its sentence names it.
 */
export type RefusedAs = 'holds-home' | 'keys' | 'library' | 'appdata' | 'system'

/**
 * The system's own places that are refused with everything inside them: where what running programs hold can be
 * read (a process's environment under `/proc`, a session's sockets and keys under `/run`), and where the system
 * keeps its settings and its programs. `/private/etc` is the folder that `/etc` leads to on a Mac; the last two
 * are of Windows. A system that has none of a name loses nothing by it.
 */
const WITH_ALL_INSIDE: readonly string[] = ['/proc', '/sys', '/dev', '/run', '/etc', '/private/etc', '/usr', '/bin', '/sbin', '/lib', '/boot', 'C:\\Windows', 'C:\\Program Files']
/** The system's own places where projects are kept too: each is refused itself, and a folder inside it is a folder like any other. `/private/var` is the folder that `/var` leads to on a Mac. */
const HOLD_PROJECTS: readonly string[] = ['/var', '/private/var', '/var/www', '/opt', '/srv']
/** Every place of the system's own, by the names the disk is asked for. */
export const SYSTEM_PLACES: readonly string[] = [...WITH_ALL_INSIDE, ...HOLD_PROJECTS]

/** The second name a Mac has for its disk: what stands under it stands at the root too, and no link says so. */
const DATA_VOLUME = '/System/Volumes/Data'
/** The folder of a Mac's home folder, beside the ones whose names begin with a dot, where programs keep keys and settings. */
const SETTINGS_FOLDER = 'Library'
/** The folder of a home folder on Windows where programs keep keys and settings. Windows takes any capitals for it. */
const APP_DATA = 'AppData'

/** True on Windows for the name of that folder, however its capitals are written. */
function isAppData(name: string, platform?: NodeJS.Platform): boolean {
  return platform === 'win32' && name.toLowerCase() === APP_DATA.toLowerCase()
}

/** The last name of a path as its system writes paths: Windows has a drive letter and a separator of its own, on whichever machine this is asked. */
function lastName(folder: string, platform?: NodeJS.Platform): string {
  return (platform === 'win32' ? path.win32 : path).basename(folder)
}

/** A real path with a Mac's second name of the disk taken off its front; on every other system the path as it is. */
export function withoutDataVolume(real: string, platform: NodeJS.Platform): string {
  if (platform !== 'darwin') return real
  if (real === DATA_VOLUME) return '/'
  return real.startsWith(`${DATA_VOLUME}/`) ? real.slice(DATA_VOLUME.length) : real
}

/** A folder and each folder above it, up to the root. */
export function withThoseAbove(folder: string): string[] {
  const above = path.dirname(folder)
  return above === folder ? [folder] : [folder, ...withThoseAbove(above)]
}

/**
 * True for the name of a folder directly in the home folder in which programs keep keys and settings. `platform`
 * is the system the folder is on: with none handed, the names of every system alone are known.
 */
export function keepsKeys(name: string, platform?: NodeJS.Platform): boolean {
  return name.startsWith('.') || name === SETTINGS_FOLDER || isAppData(name, platform)
}

/** True when two are one folder: one path, or one device and inode (an inode of 0 is a file system that gave none). */
function same(one: FolderIs, other: FolderIs): boolean {
  if (one.path === other.path) return true
  return one.ino !== undefined && one.ino !== 0n && one.ino === other.ino && one.dev === other.dev
}

/** The device and inode the file system gave for a folder, or null where it gave none (an inode of 0 is none). */
function numbersOf(folder: FolderIs): { dev: bigint | undefined; ino: bigint } | null {
  return folder.ino === undefined || folder.ino === 0n ? null : { dev: folder.dev, ino: folder.ino }
}

/**
 * True when a later look finds the very folder an earlier look took, and not another that stands at its path
 * by then (another folder moved there, a link to one): the same device and inode. Where the file system gave
 * no numbers at either look, the path decides; numbers at one look and none at the other are not one folder.
 */
export function veryFolder(first: FolderIs, now: FolderIs): boolean {
  const [was, is] = [numbersOf(first), numbersOf(now)]
  if (was === null || is === null) return was === is && first.path === now.path
  return was.ino === is.ino && was.dev === is.dev
}

function among(folder: FolderIs, places: readonly FolderIs[]): boolean {
  return places.some((place) => same(folder, place))
}

/**
 * Why a folder is not taken, or null where it is. `chain` is the folder first, then each folder above it up to
 * the root, in that order; a folder directly in the home folder whose name keeps keys (`keepsKeys`, on the
 * system `platform`) is refused by its name too, whether or not `places` lists it.
 */
export function refusedAs(chain: readonly FolderIs[], places: RefusedPlaces, platform?: NodeJS.Platform): RefusedAs | null {
  const [folder] = chain
  const [home] = places.home
  if (folder === undefined || among(folder, places.home)) return 'holds-home'
  // By the name a place is listed under: one that holds projects refuses the folder that it is, and no folder inside it.
  if (among(folder, places.system) || chain.some((part) => among(part, places.system.filter((place) => !HOLD_PROJECTS.includes(place.path))))) return 'system'
  // Directly in the home folder: the folder above it in the chain is the home folder, under whichever name.
  const inHome = (part: FolderIs, index: number): boolean => home !== undefined && index + 1 < chain.length && same(chain[index + 1], home) && keepsKeys(lastName(part.path, platform), platform)
  const kept = chain.find((part, index) => among(part, places.keys) || inHome(part, index))
  if (kept === undefined) return null
  // By the name the place is listed under: on a disk that ignores case the folder may be spelled otherwise.
  const listed = places.keys.find((place) => same(kept, place)) ?? kept
  const name = lastName(listed.path, platform)
  if (isAppData(name, platform)) return 'appdata'
  return name === SETTINGS_FOLDER ? 'library' : 'keys'
}

/**
 * Why a folder is not taken where the user has more than one home folder (what `HOME` says, and the system's own
 * record of the user, where they differ): the first reason the places of any of them give, or null.
 */
export function refusedByAny(chain: readonly FolderIs[], each: readonly RefusedPlaces[], platform?: NodeJS.Platform): RefusedAs | null {
  for (const places of each) {
    const refused = refusedAs(chain, places, platform)
    if (refused !== null) return refused
  }
  return null
}

/**
 * What the launcher of a turn in a folder is handed (./startInFolder.ts): the folder as the check last saw it,
 * and the places the check held it against. The launcher stands in a folder when it reads this, and holds where
 * it stands against both.
 */
export interface Checked {
  folder: FolderIs
  places: readonly RefusedPlaces[]
}

/**
 * True when a process stands where the check was made: `chain` is the folder it stands in, then each folder
 * above it up to the root; that folder is the very one the check took (`veryFolder`), and the rule takes it as
 * it stands now. No system is handed to the rule: the launcher is never used on Windows (`becomesProgram`).
 */
export function standsWhereChecked(chain: readonly FolderIs[], checked: Checked): boolean {
  const [stands] = chain
  return stands !== undefined && veryFolder(checked.folder, stands) && refusedByAny(chain, checked.places) === null
}

/** A device and an inode are numbers too long for JSON: each is written as its digits. */
const LONG_NUMBERS: ReadonlySet<string> = new Set(['dev', 'ino'])

/** What the launcher is handed, as one argument of its command. */
export function checkedAsText(checked: Checked): string {
  return JSON.stringify(checked, (_key, value: unknown) => (typeof value === 'bigint' ? String(value) : value))
}

/** The argument read back; text that is not what `checkedAsText` writes throws. */
export function checkedFromText(text: string): Checked {
  const read: unknown = JSON.parse(text, (key, value: unknown) => (LONG_NUMBERS.has(key) && typeof value === 'string' ? BigInt(value) : value))
  if (typeof read !== 'object' || read === null || !('folder' in read) || !('places' in read) || !Array.isArray(read.places)) throw new Error('not what the check hands over')
  return read as Checked
}

/** What the launcher needs to know of the `node` that runs it: the server's own `process` says it, since the launcher is run by the same `node`. */
export interface NodeIs {
  platform: NodeJS.Platform
  /** `process.execve`, by which a process becomes another program: a call Node marks experimental, and never there on Windows. */
  execve?: unknown
  versions: {
    /** This Node's version as three numbers, "26.13.1". */
    node?: unknown
  }
  features: {
    /** Whether this `node` runs a `.ts` file by itself: 'strip' or 'transform' where it does. */
    typescript?: unknown
  }
}

/**
 * The oldest Node on which the launcher is used. `process.execve` is older (22.15), but it changed on the way
 * here: before 22.21.1, 24.10.0 and 25.0.0 a call with no environment handed the program an EMPTY one, and
 * before 26.1.0 a call the system refused ended Node itself instead of answering. Node's own page says that
 * from 26.1.0 on a refused call throws. The launcher was run on Linux with Node 26.13 alone: nobody of this
 * project has run it on a Mac.
 */
const TRIED_FROM = { major: 26, minor: 1 } as const

/** True for a Node from 26.1.0 on. A version that is not three plain numbers (a nightly, a release candidate, text that cannot be read) is not one. */
function triedOn(version: unknown): boolean {
  const read = typeof version === 'string' ? /^(\d+)\.(\d+)\.\d+$/.exec(version) : null
  if (read === null) return false
  const major = Number(read[1])
  return major > TRIED_FROM.major || (major === TRIED_FROM.major && Number(read[2]) >= TRIED_FROM.minor)
}

/**
 * True where the launcher (the script at `launcher`) is used, so that the server starts a turn in a folder
 * through it and it becomes the agent's program. On macOS and Linux with a Node from 26.1.0 on and nowhere
 * else: on no other system (Windows among them), not with an older Node, a nightly or a release candidate,
 * not with a Node that has no `process.execve`, and, where the launcher is the source file itself (a server
 * run from its sources), not with a Node that does not run a `.ts` file by itself. Where it is false the
 * server starts the program itself, on the folder's path: there is no third way, the launcher starts no
 * process.
 */
export function becomesProgram(node: NodeIs, launcher: string): boolean {
  const namedSystem = node.platform === 'darwin' || node.platform === 'linux'
  if (!namedSystem || typeof node.execve !== 'function' || !triedOn(node.versions.node)) return false
  return !launcher.endsWith('.ts') || node.features.typescript === 'strip' || node.features.typescript === 'transform'
}

/**
 * The name under which the server hands the launcher what the turn's `NODE_OPTIONS` holds. The launcher is
 * run by `node` standing in the person's folder, and a `node` reads `NODE_OPTIONS` before its first line: a
 * `--require ./x.js` there would have it load a file of that folder before it has asked where it stands. So
 * the launcher's own `node` is started without the variable, and the program it becomes gets it back.
 */
export const NODE_OPTIONS_CARRIED = variableWritten('LAUNCHER_NODE_OPTIONS')

/** An environment with the variable `from` under the name `to`, in its own place among the others; what stood under `to` is not in it. */
const renamed = (environment: NodeJS.ProcessEnv, from: string, to: string): NodeJS.ProcessEnv =>
  Object.fromEntries(
    Object.entries(environment)
      .filter(([name]) => name !== to)
      .map(([name, value]) => [name === from ? to : name, value]),
  )

/** The environment the server starts the launcher with: the turn's, with what `NODE_OPTIONS` holds under the carrying name where the turn has one, and no `NODE_OPTIONS`. */
export function launcherEnvironment(turn: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  return renamed(turn, 'NODE_OPTIONS', NODE_OPTIONS_CARRIED)
}

/** The environment the launcher hands the program it becomes: the turn's again, `NODE_OPTIONS` as it was and where it was, and nothing under the carrying name. */
export function programEnvironment(launcher: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  return launcher[NODE_OPTIONS_CARRIED] === undefined ? launcher : renamed(launcher, NODE_OPTIONS_CARRIED, 'NODE_OPTIONS')
}

/** How the launcher ends when it does not stand where the check was made: this code, and this line alone on standard error. */
export const NOT_WHERE_CHECKED = { code: 113, says: `${NAME.failure}nothing was started: this is not the folder that was checked.` } as const
/** How the launcher ends when it could not become the program: this code, and on standard error this, then the system's own words for why. */
export const NOT_STARTED = { code: 114, says: `${NAME.failure}the program could not be started: ` } as const

/**
 * What the end of a turn's process says of the launcher itself: 'elsewhere' when it did not stand where the
 * check was made, the system's words when it could not become the program, null when the end is the program's
 * own (the launcher became it). Each is known by its code AND by the last thing on standard error, so that a program which happens to
 * end with one of the codes is not taken for it.
 */
export function launcherEnded(code: number | null, wrote: string): 'elsewhere' | { cannotStart: string } | null {
  const said = wrote.trim()
  if (code === NOT_WHERE_CHECKED.code && said.endsWith(NOT_WHERE_CHECKED.says)) return 'elsewhere'
  const why = said.lastIndexOf(NOT_STARTED.says)
  return code === NOT_STARTED.code && why >= 0 ? { cannotStart: said.slice(why + NOT_STARTED.says.length) } : null
}
