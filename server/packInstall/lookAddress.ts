import { ARCHIVE_SAYS } from '../../src/extend/packs/archive'
import type { ArchiveRefusal } from '../../src/extend/packs/archive'
import { SAYS_MOST } from '../../src/extend/packs/install'
import { counted } from '../../src/extend/packs/leftSays'
import { folderOf } from '../../src/extend/packs/source'
import type { PackDownload } from '../../src/extend/packs/source'
import { readLinkAddress } from '../../src/model/linkAddress'
import { NAME } from '../../src/name.mjs'
import { getOutside, ZIP_AT_MOST_MS } from '../outside'
import type { Going, OutsideAnswer } from '../outside'
import type { Looked, MemoryPack } from './look'
import { lookAtZip } from './lookZip'

/**
 * A look at folders of one repository on GitHub, or at the repository whole, for an install by their addresses.
 *
 * - AN ADDRESS THAT NAMES NO FOLDER NAMES THE TOP OF ITS REPOSITORY (`TOP`): the look answers the one pack
 *   that the repository is, under the id that its name gives (`folderOf`), or the packs in its folders.
 * - ONE REQUEST: the zip of the repository is asked once, of the address that the reader of addresses wrote
 *   (`zipAddress`), through the server's one way out (../outside.ts). Whatever comes, nothing is asked again.
 * - THE ZIP STAYS IN MEMORY: its bytes go to the look of a zip (./lookZip.ts) and nowhere else.
 * - THE COMMIT IS THE ZIP's OWN WORD: where the address names a commit, the two are held equal as whole texts
 *   before anything of the zip is handed on.
 * - EVERY OTHER ANSWER IS A WORD OF A CLOSED LIST WITH ONE SENTENCE (`DOWNLOAD_SAYS`). Of what a host sent, a
 *   sentence holds the digits of a status and nothing else.
 */

/** The top of a repository, as the folder that an address names: the empty text, which no folder is named by. */
export const TOP = ''

/** The folders that addresses name, in their order: the top of the repository where they name none. A look answers one look for each. */
export const namedIn = ({ folders }: PackDownload): readonly string[] => (folders.length > 0 ? folders : [TOP])

/** The address of a folder of a repository, or of its top, as it can be typed again, written from the names that the reader of addresses took. */
export const addressOf = ({ owner, repo, ref }: PackDownload, folder: string): string => `${owner}/${repo}${folder === TOP ? '' : `/${folder}`}${ref === null ? '' : `@${ref}`}`

/** What is said of a pack that an install did not try, because the pack before it was not installed. */
export const NOT_TRIED = 'Not tried: the pack before it was not installed.'

/** Why nothing was looked at: what the way out answered in place of a zip, why the zip was not read, or what it does not hold. */
export type DownloadRefusal = Exclude<OutsideAnswer['came'], 'body'> | 'not-found' | ArchiveRefusal | 'missing' | 'no-pack' | 'no-id' | 'other-commit'

/** The commit that the zip was made of and a look for each folder, in the order the folders were named, one look for the top; or why nothing was looked at. */
export type AddressLook = { commit: string; looks: Looked<MemoryPack>[] } | { refused: DownloadRefusal; said: string }

const NOT_THERE = 404
/** The statuses with which GitHub answers whoever asks too often. */
const ASKED_TOO_OFTEN: ReadonlySet<number> = new Set([403, 429])

const repositoryOf = ({ owner, repo }: PackDownload): string => `${owner}/${repo}`
/** An address pasted with /tree/ is read as ONE name of a branch and a folder: a branch with a slash is written after "@". */
const WHERE_A_SLASH = 'Where the name of a branch has a slash in it, write owner/repo/folder@branch.'
/** Names in one sentence: "a", "b" and "c". */
const inMarks = (names: readonly string[]): string => [names.slice(0, -1).map((name) => `"${name}"`).join(', '), `"${names.at(-1)}"`].filter((part) => part !== '').join(' and ')

/** How the address of a pack's folder is written, in fixed words that hold no name of a repository. */
const A_FOLDER = 'owner/repo/<folder>'

/**
 * What is said of a repository that holds no pack. Where its top holds files of extensions, the sentence says how
 * many, who adds each and how, and in fixed words how a folder is written. Where it holds none, the address to
 * write is said back; with names so long that the sentence would leave the letters that the page takes of it
 * (`SAYS_MOST`), the address is said in fixed words too.
 */
export function noPackSaid(download: PackDownload, extensionFiles = 0): string {
  const holds = `The repository ${repositoryOf(download)} holds`
  if (extensionFiles > 0)
    return `${holds} ${counted(extensionFiles, 'extension file')} at its top and no pack: a person downloads ${extensionFiles === 1 ? 'it' : 'each'} from GitHub and adds it with File, Extensions, "Add from a file", or with ${NAME.command} extension add <file>. For a pack in a deeper folder, write ${A_FOLDER}.`
  const toWrite = (address: string): string => `${holds} no pack at its top, in a folder there or in a folder of its folder "packs": write the pack's folder, ${address}.`
  const saidBack = toWrite(addressOf(download, '<folder>'))
  return saidBack.length <= SAYS_MOST ? saidBack : toWrite(`${A_FOLDER}${download.ref === null ? '' : '@branch'}`)
}

/** Each refusal that is not the zip reader's own, in one sentence for the person who asked, with what to do next. */
const DOWNLOAD_SAYS = {
  'not-reached': `GitHub was not reached, or did not answer whole within ${ZIP_AT_MOST_MS / 1000} seconds. Check your connection and try again.`,
  'not-public': (host: string): string => `On this network the name ${host} does not lead to GitHub, so nothing was asked. Try again on another network.`,
  'not-found': (download: PackDownload): string =>
    `GitHub has no public repository ${repositoryOf(download)}${download.ref === null ? '' : ` with a branch, a tag or a commit ${download.ref}`}. Check the spelling; a private repository cannot be downloaded. ${WHERE_A_SLASH}`,
  'host-said': (status: number): string =>
    ASKED_TOO_OFTEN.has(status) ? `GitHub did not hand the file over (status ${status}). It does so when it is asked too often: wait a few minutes and try again.` : `GitHub answered with status ${status} and no zip file. Try again later.`,
  'sends-on': 'GitHub sent the request on to another address, and that is never followed. The repository may have moved: open it in a browser and copy its address from there.',
  'wrong-type': 'What GitHub sent is not a zip file, so nothing of it was read.',
  packed: 'GitHub sent the file packed a second time, which is not read. Try again.',
  // One sentence for a body past the bound, whether the way out or the zip reader refuses it.
  'too-large': ARCHIVE_SAYS['too-large'],
  'too-many-pieces': 'GitHub sent the file in too many small pieces, so the download was stopped. Try again.',
  missing: (download: PackDownload, folders: readonly string[]): string =>
    `The repository ${repositoryOf(download)} has no ${folders.length === 1 ? 'folder' : 'folders'} ${inMarks(folders)}${download.ref === null ? '' : ` at ${download.ref}`}. Check the ${folders.length === 1 ? 'folder\'s name' : 'folders\' names'} on GitHub. ${WHERE_A_SLASH}`,
  'no-pack': noPackSaid,
  'no-id': (download: PackDownload): string => `The repository ${repositoryOf(download)} is one pack and would be installed under its own name, but the id of a pack begins with a letter or a digit, so nothing was installed.`,
  'other-commit': (sent: string, named: string): string => `GitHub sent the commit ${sent}, not the commit ${named} that the address names, so nothing was installed.`,
} as const

const refused = (why: DownloadRefusal, said: string): AddressLook => ({ refused: why, said })

/** Why an answer of the way out hands over no zip. */
function notHandedOver(came: Exclude<OutsideAnswer, { came: 'body' }>, download: PackDownload, host: string): AddressLook {
  if (came.came === 'host-said') return came.status === NOT_THERE ? refused('not-found', DOWNLOAD_SAYS['not-found'](download)) : refused('host-said', DOWNLOAD_SAYS['host-said'](came.status))
  return refused(came.came, came.came === 'not-public' ? DOWNLOAD_SAYS['not-public'](host) : DOWNLOAD_SAYS[came.came])
}

/** What an answer of the way out holds of the folders named, or of the top of the repository. */
async function lookOf(came: OutsideAnswer, download: PackDownload, host: string): Promise<AddressLook> {
  if (came.came !== 'body') return notHandedOver(came, download, host)
  // The bytes are copied once into a buffer of their own: a Blob takes no view of a pool that other answers share.
  const zip = await lookAtZip(new Blob([new Uint8Array(came.bytes)]), download.folders, folderOf(download))
  if ('refused' in zip) return refused(zip.refused, ARCHIVE_SAYS[zip.refused])
  if (download.refIs === 'commit' && download.ref !== null && zip.commit !== download.ref) return refused('other-commit', DOWNLOAD_SAYS['other-commit'](zip.commit, download.ref))
  const looks = zip.folders.flatMap((look) => ('refused' in look ? [] : [look]))
  // Only the top is refused in a word of its own: it is the one thing looked at.
  for (const look of zip.folders) {
    if ('refused' in look && look.refused === 'no-pack') return refused('no-pack', DOWNLOAD_SAYS['no-pack'](download, look.extensionFiles))
    if ('refused' in look && look.refused === 'no-id') return refused('no-id', DOWNLOAD_SAYS['no-id'](download))
  }
  const missing = download.folders.filter((_folder, at) => 'refused' in zip.folders[at])
  return missing.length > 0 ? refused('missing', DOWNLOAD_SAYS.missing(download, missing)) : { commit: zip.commit, looks }
}

/** A look while it is under way: what it will answer, and when the next look may begin (`Going.free` of the way out). */
export interface Looking {
  answer: Promise<AddressLook>
  free: Going['free']
}

/**
 * Asks GitHub once for the zip of the repository that the addresses name and looks at every folder named, or
 * at its top where none is: the commit that the zip says and what an install would take of each, or why not.
 * One folder that the repository does not have refuses them all. `gone` ends the request early: whoever asked
 * has left.
 */
export function lookingAtAddress(download: PackDownload, gone: AbortSignal): Looking {
  const target = readLinkAddress(download.zipAddress)
  // The reader of addresses writes what the way out takes. An address that it does not take is asked nowhere.
  if ('refused' in target) return { answer: Promise.resolve(refused('not-reached', DOWNLOAD_SAYS['not-reached'])), free: Promise.resolve() }
  const going = getOutside(target, gone, undefined, 'zip')
  return { answer: going.answer.then((came) => lookOf(came, download, target.host)), free: going.free }
}

/** The answer of such a look alone, for an asker that looks once and ends. */
export async function lookAtAddress(download: PackDownload, gone: AbortSignal): Promise<AddressLook> {
  return lookingAtAddress(download, gone).answer
}
