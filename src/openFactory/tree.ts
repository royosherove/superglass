import { FACTORY_FOLDER_LIMITS } from './limits'
import type { FactoryFolderLimits } from './limits'

/**
 * Which files of a factory folder (Open Factory Spec) are read, by their paths and sizes alone: nothing here
 * opens a file or touches a disk. A door lists the folder (cli/factoryFolder.ts) and hands the list over.
 *
 * The folder may be a stranger's, so only the paths that the spec names are read, each bound is held, and what
 * is left is counted by its reason. Names are kept in lists and never as the keys of an object: a folder may be
 * called "__proto__".
 */

/** The file that makes a folder a factory folder. It stands at the folder's top. */
export const FACTORY_FILE = 'factory.yaml'

/**
 * Whether the spec names a file under a folder. `folder`: its path from the folder's top, with "/" between its
 * parts. A door enters no other folder: under `stages` and under a skill every folder may hold a file; a
 * worker's folder holds `worker.md` and `skills`, a benchmark's `suite.yaml` and `tasks`, an automation's and
 * a scorer's one file, and `runners` and `webhooks` hold files alone.
 */
export function isPlace(folder: string): boolean {
  const parts = folder.split('/')
  const [top, , third] = parts
  switch (top) {
    case 'stages':
    case 'skills':
      return true
    case 'workers':
      return parts.length <= 2 || third === 'skills'
    case 'benchmarks':
      return parts.length <= 2 || (parts.length === 3 && third === 'tasks')
    case 'automations':
    case 'scorers':
      return parts.length <= 2
    case 'runners':
    case 'webhooks':
      return parts.length === 1
    default:
      return false
  }
}

/** A name such as `.git` or `.env`: a door passes it over and never enters it. */
export const ledByADot = (name: string): boolean => name.startsWith('.')

/** A plain file as a door listed it: its path from the folder's top with "/" between its parts, and its size. */
export interface FolderFile {
  path: string
  bytes: number
  /** Set where the file may be run as a program. */
  program?: true
}

/**
 * Why something of a folder is not read. The first two are of the spec and of the person; the door finds a link, a
 * name led by a dot, a folder too deep, what is neither a file nor a folder, a name that it could not look at, a
 * folder that it could not list, a file that it could not open and a file that has more than one name; a file
 * that was opened may hold what cannot be read; the others are the bounds of `FactoryFolderLimits`.
 */
export type LeftWhy = 'notPartOfTheSpec' | 'leftOut' | 'link' | 'dot' | 'tooMany' | 'tooLarge' | 'tooMuch' | 'tooDeep' | 'longPath' | 'notAFile' | 'unseen' | 'unlisted' | 'unopened' | 'severalNames' | 'unread' | 'notLookedAt'

/** The order in which the reasons are kept and said. */
const WHY_ORDER: readonly LeftWhy[] = ['notPartOfTheSpec', 'leftOut', 'link', 'dot', 'tooMany', 'tooLarge', 'tooMuch', 'tooDeep', 'longPath', 'notAFile', 'unseen', 'unlisted', 'unopened', 'severalNames', 'unread', 'notLookedAt']

/** Why the system kept a door from something, where it says a reason that a person can act on: no permission, a path that is too long, links that lead in a circle. */
export type Because = 'noPermission' | 'tooLong' | 'linkLoop'

/** A file that a door listed and did not hand on: it could not be opened, or the system says that it has more than one name. */
export interface Unopened {
  path: string
  because?: Because
  /** Set where the file has a second name (a hard link): its bytes may stand outside the folder as well. */
  severalNames?: true
  /** Its names beside it, in its own folder, that have the form of a file under way of a write: a write that was cut left one. */
  leftover?: string[]
}

/** Why a file or a folder that the spec names was not read though nobody left it out. */
export type MissedWhy = Exclude<LeftWhy, 'notPartOfTheSpec' | 'leftOut' | 'dot' | 'notLookedAt'>

/** A file or a folder that the spec names and that was not read, though nobody left it out: what is said of the factory is said without it. */
export interface Missed {
  path: string
  why: MissedWhy
  /** Why a file could not be opened, where the system says. */
  because?: Because
  /** The names beside a file with several names that a write that was cut left, where there is one. */
  leftover?: string[]
}

/** Something that was not read. */
export interface Left {
  /** Its path from the folder's top. A name that is no text has none: the text that its bytes read as may be the path of another file. */
  path?: string
  why: Exclude<LeftWhy, 'notLookedAt' | 'unopened' | 'severalNames' | 'unread'>
}

/** What a door found under a folder without opening a file. */
export interface FolderListing {
  files: readonly FolderFile[]
  /** What the door passed over while it listed. */
  passed: readonly Left[]
  /** True where the folder holds more names than a door looks at. */
  cut: boolean
}

/**
 * Why a door did not list a folder at all: nothing stands there, it could not be looked at, it is a link, it is
 * no folder, it could not be listed, or it changed while it was looked at. Where the system says why it could
 * not be looked at or listed, the reason follows the word.
 */
export type NotListed = 'missing' | 'link' | 'notAFolder' | 'changed' | 'unseen' | 'unlisted' | `${'unseen' | 'unlisted'}:${Because}`

/** The most paths that a group of what was left keeps. */
const MOST_PATHS = 5

/** What was left for one reason: how many (null where nobody counted: the names that were not looked at) and the first paths, fewer than that many where something was left without a path. */
export interface LeftGroup {
  why: LeftWhy
  count: number | null
  paths: string[]
}

export interface FactoryTree {
  /** The files that are read: factory.yaml first, then by path. */
  files: FolderFile[]
  /** Their bytes together. */
  bytes: number
  /** What was not read: a group for each reason that left something. */
  left: LeftGroup[]
  /** Each file and folder of the spec among them that nobody left out: a worker's first, then what stands under `stages`, then by path. */
  missed: Missed[]
  /** The path of each name that a door passed over because it begins with a dot, in order: nobody looked at what stands there. Left away where there is none. */
  passedForADot?: string[]
}


/**
 * Why a listing is no factory folder that can be looked at. Of factory.yaml: there is none; none was met before
 * the listing was cut; it is a link; it is a folder or neither a file nor a folder; it could not be looked at;
 * it has more than one name; it is past the bound of a file.
 */
export type TreeRefused =
  | { refused: 'noFactoryFile' | 'factoryFileNotMet' | 'factoryFileIsALink' | 'factoryFileIsNoFile' | 'factoryFileUnseen' }
  | { refused: 'factoryFileHasNames'; leftover?: string[] }
  | { refused: 'factoryFileUnopened'; because?: Because }
  | { refused: 'factoryFileTooLarge'; bytes: number }
  | { refused: 'nothingLeftOut'; path: string }

/** What a path of the spec stands for: a resource by its name, a task by its benchmark's and its own, a skill by its folder. */
export type Place =
  | { kind: 'factory' }
  | { kind: 'stageFile' }
  | { kind: 'worker' | 'automation' | 'runner' | 'webhook' | 'scorer' | 'benchmark'; name: string }
  | { kind: 'task'; benchmark: string; name: string }
  | { kind: 'skill'; folder: string }

/** `linux.yaml` as `linux`; undefined for another ending, and for the ending alone. */
function yamlNamed(file: string): string | undefined {
  return file.endsWith('.yaml') && file.length > '.yaml'.length ? file.slice(0, -'.yaml'.length) : undefined
}

/** What the spec has at a path; null where it names no such file. */
export function placeOf(path: string): Place | null {
  const parts = path.split('/')
  if (parts.includes('')) return null
  const [top, name, third, fourth] = parts
  if (parts.length === 1) return top === FACTORY_FILE ? { kind: 'factory' } : null
  const oneFileOf = (kind: 'worker' | 'automation' | 'scorer' | 'benchmark', file: string): Place | null => (parts.length === 3 && third === file ? { kind, name } : null)
  switch (top) {
    case 'stages':
      return { kind: 'stageFile' }
    case 'workers':
      return third === 'skills' && parts.length > 4 ? { kind: 'skill', folder: parts.slice(0, 4).join('/') } : oneFileOf('worker', 'worker.md')
    case 'skills':
      return parts.length > 2 ? { kind: 'skill', folder: `skills/${name}` } : null
    case 'automations':
      return oneFileOf('automation', 'automation.md')
    case 'runners':
    case 'webhooks': {
      const named = parts.length === 2 ? yamlNamed(name) : undefined
      return named === undefined ? null : { kind: top === 'runners' ? 'runner' : 'webhook', name: named }
    }
    case 'scorers':
      return oneFileOf('scorer', 'scorer.md')
    case 'benchmarks': {
      const task = parts.length === 4 && third === 'tasks' ? yamlNamed(fourth) : undefined
      return task === undefined ? oneFileOf('benchmark', 'suite.yaml') : { kind: 'task', benchmark: name, name: task }
    }
    default:
      return null
  }
}

/** The one order of names and of paths: by their code units. */
export const byCodeUnit = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0)

/** A worker's file leads and a stage's follows: who the foreman is, is asked of the one, and the other is the work itself. */
const rankOf = (path: string): number => ['workers', 'stages'].indexOf(path.split('/')[0]) + 1 || 3

/** The one order of what was missed: by its rank, then by path. */
const inOrder = (missed: readonly Missed[]): Missed[] => [...missed].sort((a, b) => rankOf(a.path) - rankOf(b.path) || byCodeUnit(a.path, b.path))

/** The reasons for which nothing of the spec is missed: the spec does not name it, the person left it out, or it begins with a dot. */
const NEVER_READ: readonly LeftWhy[] = ['notPartOfTheSpec', 'leftOut', 'dot']

/** Of what was left, what the spec names: a file at one of its paths, or a folder on the way to one. A name without a path is no text and is never read. */
const missedOf = (left: readonly Left[]): Missed[] =>
  inOrder(left.flatMap(({ path, why }) => (path === undefined || NEVER_READ.includes(why) || (placeOf(path) === null && !isPlace(path)) ? [] : [{ path, why: why as MissedWhy }])))

/** What was left, a group for each reason in the one order, each with its paths in order. */
function grouped(left: readonly Left[], cut: boolean): LeftGroup[] {
  const groups = WHY_ORDER.flatMap((why): LeftGroup[] => {
    const ofIt = left.filter((one) => one.why === why)
    const paths = ofIt.flatMap((one) => (one.path === undefined ? [] : [one.path])).sort(byCodeUnit)
    return ofIt.length === 0 ? [] : [{ why, count: ofIt.length, paths: paths.slice(0, MOST_PATHS) }]
  })
  return cut ? [...groups, { why: 'notLookedAt', count: null, paths: [] }] : groups
}

/**
 * Why a listing with no file factory.yaml is refused. A listing that was cut keeps a kind of its own: whether the
 * names that were not looked at may hold the file is known to the one who listed, and the sentence is theirs.
 */
function withoutFactoryFile(listing: FolderListing): TreeRefused {
  const passed = listing.passed.find((one) => one.path === FACTORY_FILE)
  if (passed === undefined) return { refused: listing.cut ? 'factoryFileNotMet' : 'noFactoryFile' }
  return { refused: passed.why === 'link' ? 'factoryFileIsALink' : passed.why === 'unseen' ? 'factoryFileUnseen' : 'factoryFileIsNoFile' }
}

/**
 * The files of a listing that are read, and what is left. The files are taken in one order whatever the door's:
 * factory.yaml, held to the bound of one file alone, then the others by path, each held to every bound.
 * `leaveOut`: paths that are not to be read; each must be the path of a file that would be.
 */
export function factoryTree(listing: FolderListing, { limits = FACTORY_FOLDER_LIMITS, leaveOut = [] }: { limits?: FactoryFolderLimits; leaveOut?: readonly string[] } = {}): FactoryTree | TreeRefused {
  const factory = listing.files.find((file) => file.path === FACTORY_FILE)
  if (factory === undefined) return withoutFactoryFile(listing)
  if (factory.bytes > limits.fileBytes) return { refused: 'factoryFileTooLarge', bytes: factory.bytes }

  const files = [factory]
  const left: Left[] = [...listing.passed]
  let bytes = factory.bytes
  /** Why a file is not read; undefined where it is. */
  const whyNot = (file: FolderFile): Left['why'] | undefined => {
    if (placeOf(file.path) === null) return 'notPartOfTheSpec'
    if (leaveOut.includes(file.path)) return 'leftOut'
    if (file.path.length > limits.path) return 'longPath'
    if (file.bytes > limits.fileBytes) return 'tooLarge'
    if (files.length >= limits.files) return 'tooMany'
    return bytes + file.bytes > limits.bytes ? 'tooMuch' : undefined
  }
  for (const file of listing.files.filter((one) => one !== factory).sort((a, b) => byCodeUnit(a.path, b.path))) {
    const why = whyNot(file)
    if (why !== undefined) left.push({ path: file.path, why })
    else {
      files.push(file)
      bytes += file.bytes
    }
  }
  const unmet = leaveOut.find((path) => !left.some((one) => one.why === 'leftOut' && one.path === path))
  if (unmet !== undefined) return { refused: 'nothingLeftOut', path: unmet }
  const passedForADot = listing.passed.flatMap(({ path, why }) => (why === 'dot' && path !== undefined ? [path] : [])).sort(byCodeUnit)
  return { files, bytes, left: grouped(left, listing.cut), missed: missedOf(left), ...(passedForADot.length === 0 ? {} : { passedForADot }) }
}

/** A tree without the files `gone`: they are left for the reason `why`, counted and said with the rest. */
function without(tree: FactoryTree, why: 'unopened' | 'severalNames' | 'unread', gone: ReadonlyArray<Pick<Missed, 'path' | 'because' | 'leftover'>>): FactoryTree {
  if (gone.length === 0) return tree
  const sorted = gone.map((file) => file.path).sort(byCodeUnit)
  const files = tree.files.filter((file) => !sorted.includes(file.path))
  const left = [...tree.left, { why, count: sorted.length, paths: sorted.slice(0, MOST_PATHS) }]
  return {
    ...tree,
    files,
    bytes: files.reduce((sum, file) => sum + file.bytes, 0),
    left: left.sort((a, b) => WHY_ORDER.indexOf(a.why) - WHY_ORDER.indexOf(b.why)),
    missed: inOrder([...tree.missed, ...gone.map(({ path, because, leftover }) => ({ path, why, ...(because === undefined ? {} : { because }), ...(leftover === undefined ? {} : { leftover }) }))]),
  }
}

/**
 * A tree without the files that a door did not hand on: those that it could not open and those that have more
 * than one name. Where factory.yaml is one of them, nothing of the folder is read.
 */
export function withoutUnopened(tree: FactoryTree, unopened: readonly Unopened[]): FactoryTree | TreeRefused {
  const factory = unopened.find((file) => file.path === FACTORY_FILE)
  if (factory?.severalNames === true) return { refused: 'factoryFileHasNames', ...(factory.leftover === undefined ? {} : { leftover: factory.leftover }) }
  if (factory !== undefined) return { refused: 'factoryFileUnopened', ...(factory.because === undefined ? {} : { because: factory.because }) }
  const those = (severalNames: boolean): Unopened[] => unopened.filter((file) => (file.severalNames === true) === severalNames)
  return without(without(tree, 'unopened', those(false)), 'severalNames', those(true))
}

/** A tree without the files at `paths`, which were opened and could not be read. */
export const withoutUnread = (tree: FactoryTree, paths: readonly string[]): FactoryTree => without(tree, 'unread', paths.map((path) => ({ path })))

/** What a factory folder holds, by the paths of the files that are read: each kind's names in order, a skill by its folder. */
export interface FactoryHolds {
  workers: string[]
  automations: string[]
  runners: string[]
  webhooks: string[]
  skills: string[]
  scorers: string[]
  benchmarks: string[]
  /** Files under `stages`: the prompts that a stage may name. */
  stageFiles: number
}

/** The list of `FactoryHolds` that a path of the spec belongs to: a worker's skill is a skill, and whatever stands under `stages` is a file of the stages. */
function heldUnder(path: string): keyof FactoryHolds {
  const [top, , third] = path.split('/')
  return top === 'stages' ? 'stageFiles' : third === 'skills' ? 'skills' : (top as Exclude<keyof FactoryHolds, 'stageFiles'>)
}

const HOLDS_KEYS: ReadonlyArray<keyof FactoryHolds> = ['workers', 'automations', 'runners', 'webhooks', 'skills', 'scorers', 'benchmarks', 'stageFiles']

/**
 * The lists of `FactoryHolds` that miss something of the folder, in their order: all of them where names were
 * not looked at. None where every file that the spec names was read or left out by the person.
 */
export function notWhole(tree: FactoryTree): Array<keyof FactoryHolds> {
  if (tree.left.some((group) => group.why === 'notLookedAt')) return [...HOLDS_KEYS]
  const missing = new Set(tree.missed.map((one) => heldUnder(one.path)))
  return HOLDS_KEYS.filter((key) => missing.has(key))
}

export function factoryHolds(files: readonly FolderFile[]): FactoryHolds {
  const places = files.map((file) => placeOf(file.path))
  const named = (kind: 'worker' | 'automation' | 'runner' | 'webhook' | 'scorer' | 'benchmark'): string[] => places.flatMap((place) => (place?.kind === kind ? [place.name] : [])).sort(byCodeUnit)
  const skills = new Set(places.flatMap((place) => (place?.kind === 'skill' ? [place.folder] : [])))
  return {
    workers: named('worker'),
    automations: named('automation'),
    runners: named('runner'),
    webhooks: named('webhook'),
    skills: [...skills].sort(byCodeUnit),
    scorers: named('scorer'),
    benchmarks: named('benchmark'),
    stageFiles: places.filter((place) => place?.kind === 'stageFile').length,
  }
}
