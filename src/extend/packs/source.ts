import { show } from '../../api/fields'
import { canNameShapes } from '../../packs/id'

/**
 * The address of a pack's repository on GitHub, read by its text alone.
 *
 * Taken: `owner/repo`, or the address a browser shows (`https://github.com/owner/repo`, with or without
 * `https://`), each with `@` and a tag, a branch or a commit's 40 digits after it. `.git` and one slash are
 * taken off its end. Nothing is asked of the network and no program is started here.
 *
 * What is typed is a stranger's text: it may have come with a page, a message or a file. So:
 * - ITS LENGTH IS ASKED FIRST, and a text past the bound is refused before one character of it is looked at.
 * - EVERY CHARACTER IS A PLAIN ONE: a letter, a digit or a sign of ASCII. A space, a line break, a terminal's
 *   escape, a character nobody sees and a letter that only looks like another are all refused by that one rule.
 * - EACH PART IS HELD TO A LIST of the characters it may have, and what is handed on (`remoteOf`, `sourceSaid`,
 *   `folderOf`) is made from the parts that passed, never from the text that was typed.
 * - A REFUSAL SAYS THE TYPED TEXT as a message says any text (`show`): sixty characters of it, on one line,
 *   with whatever is not seen written out.
 *
 * AN OWNER'S NAME, as GitHub's own page says it: letters, digits and single hyphens, with an underscore and a
 * short code at the end of a managed account's, 39 characters in all. The list here is wider (a hyphen or an
 * underscore in any place) and takes every such name. A REPOSITORY'S NAME: its bound and its list are from
 * memory, not from a page of GitHub's. No pattern is asked of the text.
 */

/** The longest address taken, in UTF-16 units. */
export const SOURCE_MOST = 200

const HOST = 'github.com'
/** What a repository's address may end in, and what the app writes at the end of the one it hands to git. */
const GIT = '.git'
const OWNER_MOST = 39
const REPO_MOST = 100
/** The digits of a commit's name. */
const COMMIT_DIGITS = 40
/** The longest name of a pack's folder under which a drawing keeps its shapes (src/packs/id.ts). */
const FOLDER_MOST = 30

/** The signs of a list, by their numbers: a character is looked at once and asked of the list. */
const signs = (list: string): ReadonlySet<number> => new Set([...list].map((sign) => sign.charCodeAt(0)))

const OWNER_SIGNS = signs('-_')
const REPO_SIGNS = signs('.-_')
/** Narrower than git's own rule for a ref: none of these means anything to a shell, a terminal or git itself. */
const REF_SIGNS = signs('.-_/+@')
const ENDS_A_HOST = signs('/?#')
const ENDS_A_PATH = signs('?#')
const BEGINS_A_LOCAL_PATH = signs('/\\.~')

/** Why an address is not taken, in the order the rules are asked. */
export type SourceRule = 'too-long' | 'unseen' | 'local-path' | 'ssh' | 'not-https' | 'credentials' | 'port' | 'other-host' | 'query' | 'fragment' | 'page' | 'folder' | 'form' | 'owner' | 'repo' | 'ref'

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
  ref: 'After @ stands a tag, a branch or a commit\'s 40 digits: letters, digits and . - _ / + @, with no hyphen or plus first, no two dots, and no part between slashes that is empty, begins or ends with a dot, or ends in .lock. Name any other tag or branch by its commit\'s 40 digits.',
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
function afterHost(typed: string): { path: string; shown: boolean } | { refused: SourceRule } {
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

/**
 * The source that an address names, or the first rule that refuses it. It never throws, and it looks at no
 * character of a text that is longer than `SOURCE_MOST`.
 */
export function readPackSource(typed: string): PackSource | { refused: SourceRule } {
  if (typed.length > SOURCE_MOST) return { refused: 'too-long' }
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
  if (parts.length > 2) return { refused: shown ? 'page' : 'folder' }
  const [owner, last] = parts
  const repo = last.length > GIT.length && last.endsWith(GIT) ? last.slice(0, -GIT.length) : last
  if (owner.length > OWNER_MOST || !madeOf(owner, OWNER_SIGNS)) return { refused: 'owner' }
  if (repo.length > REPO_MOST || !madeOf(repo, REPO_SIGNS) || repo === '.' || repo === '..') return { refused: 'repo' }
  const ref = refOf(at < 0 ? null : path.slice(at + 1))
  return ref ? { host: HOST, owner, repo, ...ref } : { refused: 'ref' }
}

/** A refusal for the person who typed the address: what they typed, as a message says a text, and the rule's sentence. */
export function refusalSaid(typed: string, rule: SourceRule): string {
  return `${show(typed)} is not taken as the address of a pack. ${SOURCE_SAYS[rule]}`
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
