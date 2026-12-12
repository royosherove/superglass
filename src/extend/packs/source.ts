import { show } from '../../api/fields'
import { canNameShapes } from '../../packs/id'

/**
 * The address of a pack's repository on GitHub, read by its text alone.
 *
 * Taken: `owner/repo`, or the address a browser shows (`https://github.com/owner/repo`, with or without
 * `https://`), each with `@` and a tag, a branch or a commit's 40 digits after it. `.git` and one slash are
 * taken off its end. Nothing is asked of the network and no program is started here.
 *
 * TWO READERS STAND ON ONE CUT OF THE TEXT (`cutOf`, then `namesOf` and `refOf`). `readPackSource` reads the
 * address of a repository alone, for the note of where a pack came from. `readPackAddresses` reads what an
 * install is asked for: one address or several, each of a repository or of a folder in it
 * (`owner/repo/folder`, or the address a browser shows for the folder, with `/tree/branch/` in it), and
 * answers the one zip to download and the folders to take of it.
 *
 * What is typed is a stranger's text: it may have come with a page, a message or a file. So:
 * - ITS LENGTH IS ASKED FIRST, and a text past the bound is refused before one character of it is looked at.
 * - EVERY CHARACTER IS A PLAIN ONE: a letter, a digit or a sign of ASCII. A space, a line break, a terminal's
 *   escape, a character nobody sees and a letter that only looks like another are all refused by that one rule.
 * - EACH PART IS HELD TO A LIST of the characters it may have, and what is handed on (`remoteOf`, `sourceSaid`,
 *   `folderOf`, the address of the zip) is made from the parts that passed, never from the text that was typed.
 * - A REFUSAL SAYS THE TYPED TEXT as a message says any text (`show`): sixty characters of it, on one line,
 *   with whatever is not seen written out.
 *
 * AN OWNER'S NAME, as GitHub's own page says it: letters, digits and single hyphens, with an underscore and a
 * short code at the end of a managed account's, 39 characters in all. The list here is wider (a hyphen or an
 * underscore in any place) and takes every such name. A REPOSITORY'S NAME: its bound and its list are from
 * memory, not from a page of GitHub's. No pattern is asked of the text.
 */

/** The longest address of a repository taken, in UTF-16 units. */
export const SOURCE_MOST = 200
/** The longest address taken where it may name a folder: room for four more names. */
export const ADDRESS_MOST = 300
/** The most addresses one install is given: as many as it takes packs. */
export const ADDRESSES_MOST = 12

const HOST = 'github.com'
/** Where GitHub hands out a repository as one zip, and the word before the branch in that address. */
const ZIP_HOST = 'codeload.github.com'
const ZIP = 'zip'
/** What the zip is asked at where no branch is named: the branch GitHub shows first. */
const NO_REF = 'HEAD'
/** The word GitHub writes before the branch in the address of a folder. */
const TREE = 'tree'
/** What a repository's address may end in, and what the app writes at the end of the one it hands to git. */
const GIT = '.git'
const OWNER_MOST = 39
const REPO_MOST = 100
/** The digits of a commit's name. */
const COMMIT_DIGITS = 40
/** The longest name of a pack's folder under which a drawing keeps its shapes (src/packs/id.ts). */
const FOLDER_MOST = 30
/** How deep a folder may lie in its repository, and the longest name on the way to it. */
const DEPTH_MOST = 4
const PART_MOST = 80

/** The signs of a list, by their numbers: a character is looked at once and asked of the list. */
const signs = (list: string): ReadonlySet<number> => new Set([...list].map((sign) => sign.charCodeAt(0)))

const OWNER_SIGNS = signs('-_')
const REPO_SIGNS = signs('.-_')
/** Narrower than git's own rule for a ref: none of these means anything to a shell, a terminal or git itself. */
const REF_SIGNS = signs('.-_/+@')
const ENDS_A_HOST = signs('/?#')
const ENDS_A_PATH = signs('?#')
const BEGINS_A_LOCAL_PATH = signs('/\\.~')

/** Why the address of a repository is not taken, in the order the rules are asked. */
export type SourceRule = 'too-long' | 'unseen' | 'local-path' | 'ssh' | 'not-https' | 'credentials' | 'port' | 'other-host' | 'query' | 'fragment' | 'page' | 'folder' | 'form' | 'owner' | 'repo' | 'ref'

/** What a tag, a branch or a commit is written with, after the words that say where it stands. */
const REF_IS = 'stands a tag, a branch or a commit\'s 40 digits: letters, digits and . - _ / + @, with no hyphen or plus first, no two dots, and no part between slashes that is empty, begins or ends with a dot, or ends in .lock. Name any other tag or branch by its commit\'s 40 digits.'

/** Each rule in a sentence for the person who typed the address, with what to write where that helps. */
export const SOURCE_SAYS: Record<SourceRule, string> = {
  'too-long': `The address is longer than ${SOURCE_MOST} characters.`,
  unseen: 'The address has a space, a line break or a character that is not a plain letter, digit or sign; a character that cannot be seen is one of those. Type the address again.',
  'local-path': 'This is a path of this computer. Copy such a folder into the folder "packs" of your workspace; an address names a repository on GitHub, as owner/repo.',
  ssh: 'This is an address for ssh. Write owner/repo, or the address a browser shows: https://github.com/owner/repo.',
  'not-https': 'The address of a repository begins with https://github.com/, or is owner/repo alone.',
  credentials: 'The address carries a name or a password before its host. Write it without them: https://github.com/owner/repo.',
  port: 'The address names a port. Write it without one: https://github.com/owner/repo.',
  'other-host': 'The address names another host. A pack is taken from github.com alone.',
  query: 'The address has a question mark and what follows it. Write the address of the repository alone: https://github.com/owner/repo.',
  fragment: 'The address has a # and what follows it. Write the address of the repository alone; a tag or a branch with a # in its name is named by its commit\'s 40 digits.',
  page: 'This is the address of a page inside a repository. Write the address of the repository, and @ with the branch or the tag after it: owner/repo@branch.',
  folder: 'This names a folder inside a repository. A repository is taken whole: write owner/repo.',
  form: 'The address of a pack is owner/repo or https://github.com/owner/repo, with @ and a tag, a branch or a commit\'s 40 digits after it where one is meant.',
  owner: `The owner's name is not one GitHub gives: 1 to ${OWNER_MOST} letters, digits, hyphens or underscores.`,
  repo: `The repository's name is not one GitHub gives: 1 to ${REPO_MOST} letters, digits, dots, hyphens or underscores, and more than dots alone.`,
  ref: `After @ ${REF_IS}`,
}

/** The rules of both readers: all of a repository's address but the two that refuse a folder. */
type SharedRule = Exclude<SourceRule, 'page' | 'folder'>

/** Why an address that may name a folder is not taken: the rules of both readers, and its own. */
export type AddressRule = SharedRule | 'not-a-folder' | 'tree-at' | 'tree-branch' | 'too-deep' | 'folder-name' | 'too-many' | 'mixed'

const { page: _page, folder: _folder, ...SAID_OF_BOTH } = SOURCE_SAYS

/** Each rule in a sentence for the person who typed the addresses, with what to write where that helps. */
export const ADDRESS_SAYS: Record<AddressRule, string> = {
  ...SAID_OF_BOTH,
  'too-long': `The address is longer than ${ADDRESS_MOST} characters.`,
  query: 'The address has a question mark and what follows it. Write it without them.',
  fragment: 'The address has a # and what follows it. Write it without them; a tag or a branch with a # in its name is named by its commit\'s 40 digits.',
  form: 'Write owner/repo or owner/repo/folder, with @ and a branch, a tag or a commit\'s 40 digits after it where one is meant, or paste the address GitHub shows for the repository or for the folder.',
  'not-a-folder': 'This is the address of a page that is not a folder. Open the folder on GitHub and copy its address, which has /tree/ in it, or write owner/repo/folder.',
  'tree-at': 'This address has /tree/ and an @, so it names a branch twice. Write owner/repo/folder@branch, which also takes a branch with a slash in its name.',
  'tree-branch': `After /tree/ ${REF_IS}`,
  'too-deep': `This folder lies more than ${DEPTH_MOST} folders deep in its repository. A pack is taken from a folder that lies ${DEPTH_MOST} folders deep at the most.`,
  'folder-name': `The name of a folder in an address is 1 to ${PART_MOST} letters, digits, dots, hyphens or underscores, and does not begin with a dot.`,
  'too-many': `One install takes ${ADDRESSES_MOST} addresses at the most.`,
  mixed: 'These addresses name more than one repository or branch. One install takes folders of one repository at one branch.',
}

/** Where a pack's repository is, and what of it was asked for. */
export interface PackSource {
  host: typeof HOST
  owner: string
  repo: string
  /** What stands after "@": a tag's or a branch's name, or a commit's 40 digits in lower case; null where nothing does. */
  ref: string | null
  refIs: 'none' | 'name' | 'commit'
}

/** What one install asks of GitHub: one repository at one branch, as one zip, and the folders to take of it. */
export interface PackDownload extends PackSource {
  /** Each folder as its names with a slash between, in the order they were first named. None: the top of the repository. */
  folders: readonly string[]
  /** The one address to ask for the zip. */
  zipAddress: string
}

/** A refusal with its sentence for the person who typed: the address that was refused, where it is one, and what to write. */
export interface AddressRefused {
  refused: AddressRule
  said: string
}

const isDigit = (unit: number): boolean => unit >= 0x30 && unit <= 0x39
const isLetterOrDigit = (unit: number): boolean => isDigit(unit) || (unit >= 0x41 && unit <= 0x5a) || (unit >= 0x61 && unit <= 0x7a)
const isHexDigit = (unit: number): boolean => isDigit(unit) || (unit >= 0x41 && unit <= 0x46) || (unit >= 0x61 && unit <= 0x66)

/** Whether a text is hexadecimal digits alone, in any capitals. */
export function isHex(text: string): boolean {
  for (let at = 0; at < text.length; at += 1) if (!isHexDigit(text.charCodeAt(at))) return false
  return true
}

const has = (text: string, sign: string): boolean => text.indexOf(sign) >= 0

/** Whether every character is a letter or a digit of ASCII, or one of a list. */
function madeOf(text: string, list: ReadonlySet<number>): boolean {
  for (let at = 0; at < text.length; at += 1) {
    const unit = text.charCodeAt(at)
    if (!isLetterOrDigit(unit) && !list.has(unit)) return false
  }
  return true
}

/** Whether every character is one that is seen and typed on any keyboard: ASCII, from "!" to "~". */
function isPlain(text: string): boolean {
  for (let at = 0; at < text.length; at += 1) {
    const unit = text.charCodeAt(at)
    if (unit < 0x21 || unit > 0x7e) return false
  }
  return true
}

/** Where the first sign of a list stands in a text, or the text's length where none does. */
function firstOf(text: string, list: ReadonlySet<number>): number {
  for (let at = 0; at < text.length; at += 1) if (list.has(text.charCodeAt(at))) return at
  return text.length
}

/** A folder or a file of this computer, as any system writes one: from the root, from here, from the home, on a drive, or as `file:`. */
function isLocalPath(lower: string): boolean {
  return BEGINS_A_LOCAL_PATH.has(lower.charCodeAt(0)) || lower.startsWith('file:') || lower.startsWith(':', 1)
}

/**
 * What follows the host in an address a browser shows, or the rule that refuses it. A first part with a dot in
 * it is a host's name, with or without `https://` before it: no owner's name has a dot.
 */
function afterHost(typed: string): { path: string; shown: boolean } | { refused: SharedRule } {
  const lower = typed.toLowerCase()
  if (isLocalPath(lower)) return { refused: 'local-path' }
  if (lower.startsWith('git@') || lower.startsWith('ssh:')) return { refused: 'ssh' }
  const colon = lower.indexOf(':')
  const hasScheme = colon >= 0 && lower.startsWith('://', colon)
  if (hasScheme && lower.slice(0, colon) !== 'https') return { refused: 'not-https' }
  const rest = hasScheme ? typed.slice(colon + 3) : typed
  const end = firstOf(rest, ENDS_A_HOST)
  const first = rest.slice(0, end)
  if (!hasScheme && !has(first, '.')) return { path: typed, shown: false }
  if (has(first, '@')) return { refused: 'credentials' }
  if (has(first, ':')) return { refused: 'port' }
  if (first.toLowerCase() !== HOST) return { refused: 'other-host' }
  return { path: rest[end] === '/' ? rest.slice(end + 1) : rest.slice(end), shown: true }
}

/**
 * Whether a ref is not taken: git's own rule for a name, of the characters in `REF_SIGNS` alone. A hyphen first
 * would read as an option where a command is handed it, and a plus first as "overwrite" where git fetches.
 */
function refRefused(ref: string): boolean {
  if (ref === '' || ref === '@' || !madeOf(ref, REF_SIGNS) || ref.startsWith('-') || ref.startsWith('+') || has(ref, '..')) return true
  return ref.split('/').some((part) => part === '' || part.startsWith('.') || part.endsWith('.') || part.endsWith('.lock'))
}

function refOf(written: string | null): Pick<PackSource, 'ref' | 'refIs'> | null {
  if (written === null) return { ref: null, refIs: 'none' }
  if (refRefused(written)) return null
  return written.length === COMMIT_DIGITS && isHex(written) ? { ref: written.toLowerCase(), refIs: 'commit' } : { ref: written, refIs: 'name' }
}

/** An address cut at its slashes and at its first "@", before one name of it is held to its rule. */
interface Cut {
  /** The names between the slashes: two at the least, none empty. */
  parts: string[]
  /** What stands after "@"; null where nothing does. */
  ref: string | null
  /** Whether the address names the host, as a browser shows it. */
  shown: boolean
}

/** An address in its parts, or the first rule that refuses it. It looks at no character of a text that is longer than `most`. */
function cutOf(typed: string, most: number): Cut | { refused: SharedRule } {
  if (typed.length > most) return { refused: 'too-long' }
  if (!isPlain(typed)) return { refused: 'unseen' }
  const after = afterHost(typed)
  if ('refused' in after) return after
  const { path, shown } = after
  const cut = firstOf(path, ENDS_A_PATH)
  if (cut < path.length) return { refused: path[cut] === '?' ? 'query' : 'fragment' }

  const at = path.indexOf('@')
  const named = at < 0 ? path : path.slice(0, at)
  const parts = (named.endsWith('/') ? named.slice(0, -1) : named).split('/')
  if (parts.length < 2 || parts.some((part) => part === '')) return { refused: 'form' }
  return { parts, ref: at < 0 ? null : path.slice(at + 1), shown }
}

/** The two names of a repository, `.git` taken off the second, or the rule that refuses one of them. */
function namesOf(owner: string, last: string): Pick<PackSource, 'owner' | 'repo'> | { refused: 'owner' | 'repo' } {
  const repo = last.length > GIT.length && last.endsWith(GIT) ? last.slice(0, -GIT.length) : last
  if (owner.length > OWNER_MOST || !madeOf(owner, OWNER_SIGNS)) return { refused: 'owner' }
  if (repo.length > REPO_MOST || !madeOf(repo, REPO_SIGNS) || repo === '.' || repo === '..') return { refused: 'repo' }
  return { owner, repo }
}

/**
 * The source that an address names, or the first rule that refuses it. It never throws, and it looks at no
 * character of a text that is longer than `SOURCE_MOST`.
 */
export function readPackSource(typed: string): PackSource | { refused: SourceRule } {
  const cut = cutOf(typed, SOURCE_MOST)
  if ('refused' in cut) return cut
  if (cut.parts.length > 2) return { refused: cut.shown ? 'page' : 'folder' }
  const names = namesOf(cut.parts[0], cut.parts[1])
  if ('refused' in names) return names
  const ref = refOf(cut.ref)
  return ref ? { host: HOST, ...names, ...ref } : { refused: 'ref' }
}

/** Whether a name on the way to a folder is not taken. No name begins with a dot, so none climbs out of its repository. */
function partRefused(part: string): boolean {
  return part.length > PART_MOST || part.startsWith('.') || !madeOf(part, REPO_SIGNS)
}

/** A repository at a branch and one folder of it ("" for its top), or the first rule that refuses the address. */
function folderNamed(typed: string): { source: PackSource; folder: string } | { refused: AddressRule } {
  const cut = cutOf(typed, ADDRESS_MOST)
  if ('refused' in cut) return cut
  const names = namesOf(cut.parts[0], cut.parts[1])
  if ('refused' in names) return names
  const rest = cut.parts.slice(2)
  // After the host GitHub writes "tree" and ONE name of a branch before a folder; after owner/repo every part is a folder.
  const byTree = cut.shown && rest.length > 0
  if (byTree && rest[0] !== TREE) return { refused: 'not-a-folder' }
  if (byTree && rest.length < 2) return { refused: 'form' }
  if (byTree && cut.ref !== null) return { refused: 'tree-at' }
  const folder = byTree ? rest.slice(2) : rest
  if (folder.length > DEPTH_MOST) return { refused: 'too-deep' }
  if (folder.some(partRefused)) return { refused: 'folder-name' }
  const ref = refOf(byTree ? rest[1] : cut.ref)
  if (!ref) return { refused: byTree ? 'tree-branch' : 'ref' }
  return { source: { host: HOST, ...names, ...ref }, folder: folder.join('/') }
}

/** Whether two addresses name one repository at one branch. GitHub reads its names in any capitals, and a branch to the letter. */
function sameZip(one: PackSource, other: PackSource): boolean {
  return one.owner.toLowerCase() === other.owner.toLowerCase() && one.repo.toLowerCase() === other.repo.toLowerCase() && one.ref === other.ref
}

/** The folders to take: each once, none that lies inside another, and none at all where the top is named. */
function widest(folders: readonly string[]): string[] {
  if (folders.includes('')) return []
  return folders.filter((folder, at) => folders.indexOf(folder) === at && !folders.some((other) => folder.startsWith(`${other}/`)))
}

/** The address of the zip, written from the names that passed. The branch is written in this ONE place. */
function zipAddressOf(source: PackSource): string {
  return `https://${ZIP_HOST}/${source.owner}/${source.repo}/${ZIP}/${source.ref ?? NO_REF}`
}

const notTaken = (typed: string, sentence: string): string => `${show(typed)} is not taken as the address of a pack. ${sentence}`

function addressRefused(rule: AddressRule, typed?: string): AddressRefused {
  return { refused: rule, said: typed === undefined ? ADDRESS_SAYS[rule] : notTaken(typed, ADDRESS_SAYS[rule]) }
}

/**
 * What the addresses typed for one install ask of GitHub: the zip of ONE repository at ONE branch, and the
 * folders to take of it. Or the first refusal, in a sentence for the person who typed. The count is asked
 * before one address is read, and of an address longer than `ADDRESS_MOST` no character is read.
 */
export function readPackAddresses(typed: readonly string[]): PackDownload | AddressRefused {
  if (typed.length > ADDRESSES_MOST) return addressRefused('too-many')
  let source: PackSource | null = null
  const folders: string[] = []
  for (const address of typed) {
    const named = folderNamed(address)
    if ('refused' in named) return addressRefused(named.refused, address)
    if (source && !sameZip(source, named.source)) return addressRefused('mixed')
    source ??= named.source
    folders.push(named.folder)
  }
  return source ? { ...source, folders: widest(folders), zipAddress: zipAddressOf(source) } : addressRefused('form')
}

/** A refusal for the person who typed the address: what they typed, as a message says a text, and the rule's sentence. */
export function refusalSaid(typed: string, rule: SourceRule): string {
  return notTaken(typed, SOURCE_SAYS[rule])
}

/** The address git is handed, written by the app from the two names. */
export function remoteOf(source: PackSource): string {
  return `https://${source.host}/${source.owner}/${source.repo}${GIT}`
}

/** The source in one line, as it can be typed again. */
export function sourceSaid(source: PackSource): string {
  return `${source.host}/${source.owner}/${source.repo}${source.ref === null ? '' : `@${source.ref}`}`
}

/**
 * The name of the folder a pack from this source goes into, which is the pack's id: the two names in lower
 * case with a hyphen between them, every other sign a hyphen, `FOLDER_MOST` characters at the most. Null where
 * no drawing could keep a shape under it. Pure, so nothing is looked up: it can make the name of a pack that
 * comes with the app (`ci/cd` makes "ci-cd"), and two repositories can make one name; whoever writes a folder
 * asks what stands there first.
 */
export function folderOf(source: PackSource): string | null {
  const joined = `${source.owner}-${source.repo}`.toLowerCase().slice(0, FOLDER_MOST)
  let name = ''
  for (let at = 0; at < joined.length; at += 1) name += isLetterOrDigit(joined.charCodeAt(at)) ? joined[at] : '-'
  return canNameShapes(name) ? name : null
}
