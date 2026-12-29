import { lstatSync, statSync } from 'node:fs'
import path from 'node:path'
import { extensionsAreLinked, heldForPlan } from '../../server/packInstall/heldForPlan'
import type { HeldForPlan } from '../../server/packInstall/heldForPlan'
import { cardOf, countedAtPack, inWorkspace, lookAtPack, lookHeld } from '../../server/packInstall/look'
import type { Looked, PictureNotWritten } from '../../server/packInstall/look'
import { NOT_TRIED, TOP, addressOf, lookAtAddress, namedIn } from '../../server/packInstall/lookAddress'
import type { DownloadRefusal } from '../../server/packInstall/lookAddress'
import { packOfTheApp } from '../../server/packInstall/ownPack'
import { extensionFilesHeld, extensionFilesUnsaid, extensionsHeld, membersOfPack, misplacedAside } from '../../server/packInstall/packMembers'
import type { ExtensionsHeld, MembersOfPack } from '../../server/packInstall/packMembers'
import { roomTogether } from '../../server/packInstall/roomTogether'
import type { PackWeighed } from '../../server/packInstall/roomTogether'
import { bytesToWrite, planInstall, removePack, startInstall, tooLargeAlone, withRoom, writePack } from '../../server/packInstall/write'
import type { CameFrom, Planned, ShownPack } from '../../server/packInstall/write'
import { KIND_FOLDERS, packNamed, pageOf, PACKS_FOLDER, picturesNotDrawn, readListed, readPack, readStanding, standingIn } from '../../server/packs'
import type { NotDrawn, ReadPack } from '../../server/packs'
import { copiedPackPage, setThemeSaid } from '../../src/api/copiedPackPage'
import { listingOf } from '../../src/api/extensions'
import { show } from '../../src/api/fields'
import { registerBuiltInKinds } from '../../src/extend/builtInKinds'
import { EXTRA_SHAPES_TYPED } from '../../src/extend/exampleTable'
import { capProblems, describe } from '../../src/extend/format'
import { workOf } from '../../src/extend/kinds'
import { addsList, addsQuestion, askedAtInstall, standSaid, withoutThem } from '../../src/extend/packs/addsSaid'
import { ADDRESS_SAYS as FOLDER_SAYS, readPackAddress } from '../../src/extend/packs/address'
import { asideLines, cardLines, cardLinesToInstall, idSaid, memberLine } from '../../src/extend/packs/card'
import type { PackCard } from '../../src/extend/packs/card'
import { counted, foldersPassedSaid, LEFT_SAYS, MEMBER_LEFT } from '../../src/extend/packs/leftSays'
import { PACK_FILE, PACK_LIMITS, PACK_ROWS_MOST } from '../../src/extend/packs/manifest'
import type { PackRow } from '../../src/extend/packs/manifest'
import { cardMember } from '../../src/extend/packs/memberOnCard'
import { originSaid } from '../../src/extend/packs/origin'
import type { PackMember } from '../../src/extend/packs/packExtensions'
import { PLAN_SAYS, planMembers, planMembersOfInstall } from '../../src/extend/packs/planMembers'
import type { MemberPlanned } from '../../src/extend/packs/planMembers'
import { eachReadOnce } from '../../src/extend/packs/pictureReadOnce'
import { readPackAddresses, sourceSaid } from '../../src/extend/packs/source'
import type { AddressRule } from '../../src/extend/packs/source'
import { kindsWithRow } from '../../src/extend/ways'
import { formatCount } from '../../src/factory/words'
import { fileEndWritten } from '../../src/model/fileEnds'
import { NAME as PRODUCT_NAME } from '../../src/name.mjs'
import type { Parsed } from '../args'
import { typedLine } from '../ask'
import type { Command, Context, Outcome } from '../command'
import { CliError, EXIT, UsageError } from '../errors'
import type { ExitCode } from '../errors'
import { choiceOf } from '../host/choice'
import { onThisComputer } from '../host/found'
import { numberSaid } from '../host/list'
import { atTerminal } from '../io'
import { newPackFolder, packStarterIn } from '../packNewFolder'
import type { NewPackRefused } from '../packNewFolder'
import { packageRoot } from '../paths'
import { pathInMarks } from '../pathSaid'
import { expandHome, resolveWhere } from '../where'
import type { Where as Place } from '../where'
import { addsAny, bringsMembers, byHandWithout, membersAdded, membersShown, NOT_ADDED_SAYS, noneAdded, standWithout } from './packMembersAdded'
import type { MemberJson, MembersShown } from './packMembersAdded'

/**
 * `superglass pack new <folder>`: the files of the starter pack of this copy of the app, written into one folder
 * that was not there (`newPackFolder`). The folder's name is the id of the pack and stands in no file. Nothing
 * is installed, no workspace is read, no program is started and no network is asked.
 *
 * `superglass pack check <folder>`: the card of a pack that lies in a folder of this computer, and whether
 * the app takes it; with `--page`, the pack's page in place of the card. A look: nothing is written, no program
 * is started and no network is asked.
 *
 * `superglass pack install <folder>`: the packs of a folder, each with its card and what an install does with
 * it, then one question, then each pack written whole into `packs/` of the workspace (`writePack`). Nothing is
 * written before the yes: not by the list, a dry run, a typed no or a refusal. Where standard input is no
 * terminal, nothing is read from it and nothing is installed unless `--yes` is given. A pack that would replace
 * one that stands is left out unless `--replace` is given. The command writes on this computer only.
 *
 * Where the packs bring views and rules there is one question more, before anything is written: it names
 * each that is added, changed or left, and a y adds them once the packs stand (./packMembersAdded.ts). Any other
 * line, or nobody at a terminal, installs the packs without them.
 *
 * `superglass pack install <address> ...`: the same for one folder of a repository on GitHub, by its address, or
 * for several folders of one repository at one branch, an address each, or for a whole repository, by its
 * address with no folder: then every pack in it is listed, each that an install would write under a number,
 * and the one question takes a y for all of them or the numbers of some. It is the one thing here that asks a
 * network: one request for the zip of the repository however many folders are named (`lookAtAddress`), after
 * every refusal that needs none, and never for a name that stands in the folder where the command runs. The zip
 * stays in memory, and what is shown, asked and written goes the road of a folder: one list, one question.
 * Each pack that is written keeps where it came from: the writer is handed the repository, the folder and the
 * commit as the reader of addresses and the look answered them, and writes the note beside the packs.
 *
 * `superglass pack list`: the packs in `packs/` of the workspace, a line each, as the app's own list reads
 * them, and under a pack that was installed from an address one line that says where it came from, while its
 * files are the ones that were installed (`readListed`). Nothing is written.
 *
 * `superglass pack remove <id>`: one question, as an install asks it, then the pack's folder moved whole into
 * `packs/.removed` of the workspace (`removePack`). Nothing is deleted. The id is a name of that list: any other
 * text is no pack, and no path is made of it.
 *
 * The pack is read by the reader of the app's server (`readPack`, `lookAt`), so the answer is the app's own. The
 * folder is a stranger's: a link is not followed, and every text of it is printed inside quotation marks, on one line.
 */

const NAME = 'pack'
const VERBS = ['new', 'check', 'install', 'list', 'remove'] as const
/** The verbs that each option of the command goes with. */
const GOES_WITH: Record<string, readonly (typeof VERBS)[number][]> = { page: ['check'], only: ['install'], 'dry-run': ['install'], yes: ['install', 'remove'], replace: ['install'] }

function usage(message: string): never {
  throw new UsageError(message, NAME)
}

/**
 * A path that was typed, as a refusal says it: whole where it is short, else by the name of the folder that is
 * meant, which is its last part. The beginning of that name is said, as of every text that a command is handed.
 */
const shown = (typed: string): string => describe(typed.length > SHOWN ? `…/${path.basename(typed)}` : typed)
/** As many characters as `describe` shows of a text before it cuts it. */
const SHOWN = 40

/** The folder that was typed, as a folder of its own; refuses a path that is not there, a file and a link, each in a sentence. */
function folderTyped(typed: string, cwd: string): string {
  const folder = path.resolve(cwd, typed)
  let there
  try {
    there = lstatSync(folder)
  } catch {
    throw new CliError(`There is no folder ${shown(typed)}.`, EXIT.notFound)
  }
  if (there.isSymbolicLink()) throw new CliError(`${shown(typed)} is a link. Give the path of the real folder.`)
  if (!there.isDirectory()) throw new CliError(`${shown(typed)} is a file, and a pack is a folder.`)
  return folder
}

const SAYS = {
  more: (count: number): string => `${formatCount(count)} more ${count === 1 ? 'folder was' : 'folders were'} not looked at: a workspace holds ${PACK_LIMITS.packs} packs.`,
  /** Of a pack in a folder that is named as one of a pack's own: `folder` is that name. */
  packPassed: (folder: string): string => `The pack in the folder "${folder}" was passed over: an install takes a folder of this name for a part of the folder around it. Give the folder another name, or check and install it by its own path.`,
  onePage: (packs: number): string => `"--page" makes the page of one pack, and this folder holds ${packs}. Give the folder of one of them.`,
} as const

/**
 * The packs in a folder, as the app's list reads `packs/` of a workspace: the first by name are read, a link and
 * a name that the list refuses are packs with that fault, and a sentence each says what the list has no row for.
 * A folder that bears the name of one of a pack's own is none of them, whatever it holds: an install takes it for a
 * part of the folder around it. One with a small file is said, with the way to install it, and a link of such a
 * name is said as an install says one that it passes over. `ofAPack` is whether the folder holds one,
 * and `links` are the packs that are links: an install does not enter them.
 */
function packsInside(folder: string, extensionsAt: Parameters<typeof readPack>[4]): { packs: ReadPack[]; loose: number; more: number; said: string[]; ofAPack: boolean; links: ReadonlySet<ReadPack> } {
  const { packs, left, loose, passed, beyond } = standingIn(folder)
  const looked = packs.filter((standing) => !standing.past)
  const more = packs.length - looked.length + beyond
  const read = looked.map((standing) => readStanding(folder, standing, undefined, undefined, extensionsAt, misplacedAside))
  const [ofPacks, packsRead] = [read.filter(({ row }) => KIND_FOLDERS.includes(row.id)), read.filter(({ row }) => !KIND_FOLDERS.includes(row.id))]
  const links = new Set(read.filter((_, at) => looked[at].fault !== null))
  const linksPassed = ofPacks.filter((pack) => links.has(pack)).length
  return { packs: packsRead, links, ofAPack: ofPacks.length > 0, loose, more, said: [...left, ...(linksPassed > 0 ? [LEFT_SAYS.links(linksPassed)] : []), ...ofPacks.filter(({ small }) => small).map(({ row }) => SAYS.packPassed(row.id)), ...(more > 0 ? [SAYS.more(more)] : []), ...(passed > 0 ? [foldersPassedSaid(passed)] : [])] }
}

/** The file of the drawing that a pack may bring as its example, by the name the page says. */
const EXAMPLE = `example${fileEndWritten('drawing')}`

/** Whether a file of the example's name lies at the top of a pack's folder: a link and a folder of that name are not one. */
function holdsExample(folder: string): boolean {
  try {
    return lstatSync(path.join(folder, EXAMPLE)).isFile()
  } catch {
    return false
  }
}

/** What is said of the pictures of a pack where none is looked at. */
const NO_LOOK: NotDrawn = { icons: [], shapes: [], left: [], redrawn: [] }

/** A pack as a check says it: its card, and the names of its pictures that the card counts. */
interface Checked {
  card: PackCard
  icons: string[]
  weighed: PackWeighed
}

/**
 * A pack's card as a check says it: with what a look at each of its pictures found. A picture of which the app
 * surely makes no shape is said as left out and is not counted. One that an install leaves (`notWritten`) is not
 * counted either, and a plain line says it in the sentence of the install: copied by hand the app may draw it. One that the look cannot judge is counted and
 * said apart: it is not left out.
 *
 * Of a pack that is taken and says that it brings extensions, the files of its folder of them are read too,
 * through `held`, the one holding of that folder that the pack's reader counted by: the card names each view
 * and rule and says how many there are, and what was left of them stands first in what was left out, then how
 * many names of that folder are no plain file. One that no install adds, whatever the workspace holds, is left
 * out too, in the sentence of the plan of an install (`leftAnywhere`). Of a pack that does not say that it
 * brings extensions, `unsaid` is how many files of them its folder holds. Nothing of a pack with a fault is
 * opened. The reader's own line, that so many files were not added, is of a pack that stands: a check does not say it.
 *
 * `noRoom` is why no install has room for the pack (`ofInstall`): such a pack has that fault, and is not taken.
 * Its pictures are not looked at once more: the card says nothing of one of them.
 * `refused` is the card of an install that writes nothing of the pack for another reason: the check says that card.
 * Files of extensions that lie beside the small file, or among the pictures or the shapes (`misplaced`), are said
 * in one line with where they belong.
 */
function checked(pack: ReadPack, held: ExtensionsHeld | undefined, unsaid: number, { refused, noRoom, misplaced, notWritten }: OfInstall): Omit<Checked, 'weighed'> {
  const misplacedLine = misplaced > 0 && pack.small ? [MEMBER_LEFT.misplaced(misplaced, held !== undefined)] : []
  if (refused) return { card: { ...refused, left: [...misplacedLine, ...refused.left] }, icons: [] }
  const card = cardOf(pack)
  const { left, redrawn, words, ...notDrawn } = noRoom === null ? picturesNotDrawn(pack) : NO_LOOK
  // A picture that is not drawn has a line already. One that is drawn and that an install leaves is not brought either.
  const leftAtInstall = notWritten.filter(({ of, name }) => !notDrawn[of].includes(name))
  const [icons, shapes] = (['icons', 'shapes'] as const).map((of) => [...notDrawn[of], ...leftAtInstall.filter((one) => one.of === of).map(({ name }) => name)])
  const members = held && card.faults.length === 0 ? membersOfPack(held) : null
  const { adds, never } = leftAnywhere((members?.members ?? []).map(({ member }) => member))
  const notAddedLine = held && members ? LEFT_SAYS.extensionsNotAdded(held.counted().files.length) : null
  const ownPictures = [...pack.shapes.files.values()].filter(({ picture }) => picture !== null).length - shapes.length
  return {
    card: {
      ...card,
      icons: card.icons - icons.length,
      ...(ownPictures > 0 && { ownPictures }),
      ...(words !== undefined && { picturesWords: words }),
      // Of a pack with no shape the samples are its pictures: one that is not drawn is no sample.
      samples: card.samples.filter(({ id }) => card.shapes > 0 || !icons.includes(id)),
      notes: [...card.notes, ...(leftAtInstall.length > 0 ? [LEFT_SAYS.notWritten(leftAtInstall)] : []), ...capProblems(members?.notes ?? [])],
      ...(members && { extensions: adds.map((member) => cardMember(member)) }),
      ...(adds.length > 0 && { extensionsSaid: askedAtInstall(adds.map((member) => member.extension.kind)) }),
      left: [...(members?.left ?? []), ...never, ...(unsaid > 0 ? [MEMBER_LEFT.notSaid(unsaid)] : []), ...misplacedLine, ...notFilesSaid(members?.notFiles), ...card.left.filter((line) => line !== notAddedLine), ...capProblems(left)],
      ...(redrawn.length > 0 && { redrawn: capProblems(redrawn) }),
      ...(noRoom !== null && { faults: [noRoom] }),
    },
    icons: pack.row.icons.filter((name) => !icons.includes(name)),
  }
}

/** What the look of an install says of a pack that a check has read. */
interface OfInstall {
  /** The card of the install where it finds a fault that the pack's reader does not: every picture is one that it leaves, and nothing else is there. Null where it finds none. */
  refused: PackCard | null
  /** Why an install writes nothing of the pack for want of room, in the sentence of the install; null where it has room. */
  noRoom: string | null
  /** How many files of extensions lie outside the pack's folder of them. */
  misplaced: number
  /** The pictures that an install leaves of a pack that it writes. */
  notWritten: readonly PictureNotWritten[]
  /** What it takes of an install that takes others too. */
  weighed: PackWeighed
}

/** Of a pack that has a fault as it was read: nothing is asked of an install but `reads`, what it takes from the packs after it. */
const notAsked = (reads: number): OfInstall => ({ refused: null, noRoom: null, misplaced: 0, notWritten: [], weighed: { name: null, reads, writes: null } })

/**
 * What the look of an install finds of the pack in `folder` where it is installed alone. The look and the count of an install are asked, so a check and an install never
 * count apart: the look says a pack whose files are more than one install reads, and what it takes of the room of one install. `held` is the holding of the
 * pack's folder of extensions, still open: that folder is listed once and no file of it is opened here.
 */
function ofInstall(folder: string, held: ExtensionsHeld | undefined): OfInstall {
  const { look: { packs: [pack], said: [tooLargeToRead], notLookedAt }, misplaced, reads } = lookAtPack(folder, held)
  const [refused, noRoom] = pack ? (pack.row.faults.length > 0 ? [pack.card, null] : [null, tooLargeAlone(pack)]) : [null, notLookedAt > 0 ? tooLargeToRead : null]
  const written = pack && refused === null && noRoom === null ? pack : null
  return { refused, noRoom, misplaced, notWritten: written?.notWritten ?? [], weighed: { name: written && written.row.id, reads, writes: written && bytesToWrite(written) } }
}

/** Of the members of one pack: those that an install into a workspace that holds none adds, and a line for each other with why it adds it in no workspace. */
function leftAnywhere(members: readonly PackMember[]): { adds: PackMember[]; never: string[] } {
  const plan = planMembers(members, listingOf([], []), [], false)
  return {
    adds: members.filter((_, at) => plan[at].does !== 'left'),
    never: members.flatMap(({ extension: { id, kind, name } }, at) => (plan[at].does === 'left' ? [memberLine({ id, kind, name, says: plan[at].why ?? PLAN_SAYS.unknown })] : [])),
  }
}

/** What a check says of the names of a pack's folder of extensions that are no plain file: the links, then the others, each by its count. */
function notFilesSaid({ links, others }: NonNullable<MembersOfPack['notFiles']> = { links: 0, others: 0 }): string[] {
  return [...(links > 0 ? [MEMBER_LEFT.links(links)] : []), ...(others > 0 ? [MEMBER_LEFT.notPlain(others)] : [])]
}

/**
 * The card of a pack as an install shows it: with the views and rules that the look read of its folder of
 * extensions, where it read them, each with what the workspace keeps under its id where the plan was asked.
 */
const cardShown = ({ card, members }: Pick<ShownPack, 'card' | 'members'>, planned?: readonly MemberPlanned[]): PackCard => (members ? { ...card, extensions: members.map(({ member }, at) => cardMember(member, planned?.[at])) } : card)

/**
 * What an install would do with the views and rules of each pack that has one, by what the workspace holds
 * today. The packs that the install would write (`written`) and those that are installed already and have one
 * to add or to change (of `standing`, answered as `without`) are planned as one install, in the order of the
 * list: a later one is told of an id and of a place that an earlier one takes. Every other pack is planned
 * alone: it adds nothing, so it takes no id and no place from another. The shelf of the workspace is asked
 * once, and not at all where no pack has a member; what it answered is handed on. The list says what the
 * workspace keeps today, so the plan is asked with no replace, whatever the line says.
 */
async function membersPlanned(workspace: string, packs: readonly ShownPack[], written: ReadonlySet<ShownPack>, standing: readonly ShownPack[], replace: boolean, asks: boolean): Promise<{ today: Map<ShownPack, MemberPlanned[]>; held: HeldForPlan | null; without: ReadonlySet<ShownPack> }> {
  const withMembers = packs.flatMap((pack) => (pack.members && pack.members.length > 0 ? [{ pack, members: pack.members.map(({ member }) => member) }] : []))
  if (withMembers.length === 0) return { today: new Map(), held: null, without: new Set() }
  const held = await heldForPlan(workspace, withMembers.flatMap(({ members }) => members.map((member) => member.extension.id)))
  const { listing, read } = held
  const without = new Set(standWithout(standing, held, replace, asks))
  const ofInstall = withMembers.filter(({ pack }) => written.has(pack) || without.has(pack))
  const asOne = planMembersOfInstall(ofInstall.map(({ members }) => members), listing, read, false)
  const alone = withMembers.filter(({ pack }) => !ofInstall.some((one) => one.pack === pack))
  return { today: new Map([...ofInstall.map(({ pack }, at) => [pack, asOne[at]] as const), ...alone.map(({ pack, members }) => [pack, planMembers(members, listing, read, false)] as const)]), held, without }
}

/** How many lines of these cards say that something was left out. */
const leftOutIn = (cards: readonly PackCard[]): number => cards.reduce((sum, card) => sum + card.left.length, 0)

/**
 * The last line: whether the app takes what was looked at, and whether it takes all of it. A folder that was read
 * as a folder of packs is never called "this pack" (the app would not take the folder itself), and a folder of
 * which some packs were not looked at gets no yes: `more` is how many.
 */
function verdict(cards: readonly PackCard[], inside: boolean, more: number): string {
  const refused = cards.filter((card) => card.faults.length > 0)
  const left = leftOutIn(cards)
  const whole = (them: string): string => (left === 0 ? '.' : `, but not everything in ${them}: see the ${counted(left, 'line')} that ${left === 1 ? 'begins' : 'begin'} with Left out.`)
  if (cards.length === 1) {
    const faults = refused[0]?.faults.length ?? 0
    const which = inside ? 'the 1 pack in this folder' : 'this pack'
    return faults === 0 ? `${PRODUCT_NAME.display} takes ${which}${whole('it')}` : `${PRODUCT_NAME.display} does not take ${which}: ${faults} ${faults === 1 ? 'fault' : 'faults'}.`
  }
  if (refused.length > 0) return `${PRODUCT_NAME.display} does not take ${refused.length} of these ${cards.length} packs.`
  if (more > 0) return `${PRODUCT_NAME.display} takes the ${cards.length} packs it looked at, not the whole folder: ${formatCount(more)} more ${more === 1 ? 'was' : 'were'} not looked at.`
  return `${PRODUCT_NAME.display} takes these ${cards.length} packs${whole('them')}`
}

/** What a verb that asks first says where nobody can be asked: whose the question is, and no option of the command. */
const noTerminalSays = (done: string): string => `Nothing was ${done}: there is no terminal to ask at.\nThe question needs a person at a terminal: run the command there.`

/** What stands under a name in a folder. */
type Standing = 'folder' | 'file' | 'link'

/** What every command says last after a dry run: the one sentence of it. */
export const NOTHING_INSTALLED = 'Nothing was installed: this was a dry run.'

/** What was looked at for packs, as a sentence names it: with what it holds, and with what stands for it in the next sentence. */
type Where = 'folder' | 'folders' | 'repository'
const HOLDS: Record<Where, readonly [string, string]> = { folder: ['This folder holds', 'It holds'], folders: ['These folders hold', 'They hold'], repository: ['This repository holds', 'It holds'] }

const INSTALL_SAYS = {
  from: (folder: string): string => `From ${pathInMarks(folder)}:`,
  fromAddress: (repository: string, folder: string, commit: string): string => `From ${repository}, folder ${pathInMarks(folder)}, commit ${commit}:`,
  fromAddresses: (repository: string, commit: string): string => `From ${repository}, commit ${commit}:`,
  /** The line over the packs and the sentences of one folder, where several were named. */
  folder: (folder: string): string => `Folder ${pathInMarks(folder)}:`,
  downloading: (repository: string, host: string): string => `Downloading ${repository} as one zip file from ${host}.`,
  standsHere: (typed: string, standing: Standing): string => `${shown(typed)} is the name of a ${standing} in this folder. For a folder of this computer, put ./ before its path. For a pack on GitHub, paste the address that GitHub shows for the folder.`,
  neither: `${FOLDER_SAYS.noFolder} For a pack on GitHub, write owner/repo/folder, or paste the address that GitHub shows for the folder.`,
  sameBranch: 'Where one address has @ and a branch, write the same after every address.',
  folderBeside: (typed: string): string => `${shown(typed)} is a folder of this computer, and the other words are addresses on GitHub. Run the command once for the folder and once for the addresses.`,
  twoFolders: (one: string, other: string): string => `One install takes one folder of this computer, and ${shown(one)} and ${shown(other)} are two. Run the command once for each.`,
  same: 'Installed already: nothing would change.',
  /** Of a pack that is installed already and has a view or a rule to add or to change: what is asked is of those alone. */
  sameFiles: 'Installed already: its files stay as they are.',
  replaces: (stands: string): string => `Replaces the pack ${describe(stands)} in ${PACKS_FOLDER}/. That one is moved to ${PACKS_FOLDER}/.removed.`,
  stands: (stands: string): string => `A pack ${describe(stands)} is already in ${PACKS_FOLDER}/. Add --replace to replace it.`,
  /** The pack's folder is named as the card over the line names the pack: no sign of the id reaches the line that the card does not show. */
  writes: (files: number, id: string): string => `Writes ${counted(files, 'file')} into ${idSaid(id, `${PACKS_FOLDER}/`)}.`,
  /** A pack of a workspace and a pack of the app never meet: they lie in two folders, and a drawing keeps their shapes under ids of two kinds. */
  besideOwn: (own: string): string => `${PRODUCT_NAME.display} comes with a pack ${describe(own)} of its own. This one is installed beside it, in ${PACKS_FOLDER}/, and changes nothing of it.`,
  question: (count: number, into: string): string => `Install ${count === 1 ? 'this pack' : `these ${count} packs`} into ${pathInMarks(into)}?\nType y and Enter (anything else: nothing is installed).`,
  /** The question under a list whose packs have numbers: what a y does, what numbers do, and what any other line does. */
  choose: (count: number, into: string): string => `Install ${count === 2 ? 'both' : `all ${count}`} into ${pathInMarks(into)}? Type y and Enter.\nOnly some: type their numbers and Enter.\nAnything else: nothing is installed.`,
  nothing: 'Nothing was installed.',
  dryRun: NOTHING_INSTALLED,
  /** A line for a shell: fixed words, addresses that the reader of addresses wrote, and no text of an option or of a pack. */
  exactly: (addresses: readonly string[], replace: boolean): string => `To install exactly this: ${PRODUCT_NAME.command} pack install ${addresses.join(' ')}${replace ? ' --replace' : ''} --yes`,
  /** A sentence for a person, and no command: the same addresses, to put into the line that was typed, which then shows its list and asks. */
  inPlace: (addresses: readonly string[]): string => `To install from the commit that was shown, run your line again without --dry-run and with ${addresses.length === 1 ? 'this address' : 'these addresses'} in place of yours: ${addresses.join(' ')}`,
  noTerminal: noTerminalSays('installed'),
  allStand: 'Nothing to install: every pack is installed already.',
  noPack: 'No pack was installed.',
  nothingAdded: 'Nothing was added or changed.',
  installed: (id: string): string => `Installed ${describe(id)}.`,
  /** The pack stands, and the note of where it came from could not be written. */
  originNotKept: '  Where it came from was not kept: the list of packs will not say it.',
  replaced: (where: string): string => `  The pack it replaced is now in ${pathInMarks(where)}.`,
  failed: (id: string, why: string): string => `${describe(id)} was not installed: ${why}`,
  notTried: (ids: readonly string[]): string => `Not tried after it: ${ids.map(describe).join(', ')}.`,
  afterFailure: NOT_TRIED,
  done: (count: number): string => `${counted(count, 'pack')} installed. If the app is open, go back to its window: it shows the ${count === 1 ? 'pack' : 'packs'}.`,
  /** Why the command ends 4 after it installed the packs of the list: said last, on standard error. */
  unseen: (count: number): string => `${counted(count, 'folder')} ${count === 1 ? 'was passed over because its name' : 'were passed over because their names'} cannot be shown on one line, so the command ends with exit code 4.`,
  elsewhere: (address: string): string => `The app at ${address} keeps its workspace on another computer. Run the command there, or give a workspace folder with --dir.`,
  noWorkspace: (folder: string): string => `There is no workspace folder ${pathInMarks(folder)}.`,
  noSuchPack: (id: string, held: readonly string[], where: Where): string => `${HOLDS[where][0]} no pack ${describe(id)}.${held.length > 0 ? ` ${HOLDS[where][1]}: ${held.map(describe).join(', ')}.` : ''}`,
} as const

/** A workspace folder that stands, and the place that it was resolved from. */
interface WorkspaceStands {
  dir: string
  where: Place
}

/** Whether a folder stands under a path, also where the path is a link to one: a workspace may be. */
function isFolder(folder: string): boolean {
  try {
    return statSync(folder).isDirectory()
  } catch {
    return false
  }
}

/**
 * The workspace folder that an install writes into: the folder of `--dir`, or the one that a command works on
 * with no server; of a server, its workspace only where the server is on this computer and that folder stands
 * here. The folder itself is never made: where a command with no server works on a folder that does not stand,
 * `missing` names it. `where` is the place as it was resolved, for whoever opens the shelf of its extensions.
 */
async function workspaceAsked(ctx: Context): Promise<WorkspaceStands | { missing: string }> {
  const where = await resolveWhere(ctx.globals, ctx.io)
  if (where.kind === 'server') {
    if (!onThisComputer(where.client.url) || !isFolder(where.health.workspace)) throw new CliError(INSTALL_SAYS.elsewhere(where.client.url), EXIT.refused)
    return { dir: where.health.workspace, where }
  }
  return isFolder(where.workspace.dir) ? { dir: where.workspace.dir, where } : { missing: where.workspace.dir }
}

/** How a command ends where its workspace folder does not stand. */
const noWorkspace = (folder: string): CliError => new CliError(INSTALL_SAYS.noWorkspace(folder), EXIT.notFound)

/** The answer of `workspaceAsked`; a command that can say nothing without a workspace ends where it does not stand. */
async function workspaceStanding(ctx: Context): Promise<WorkspaceStands> {
  const asked = await workspaceAsked(ctx)
  if ('missing' in asked) throw noWorkspace(asked.missing)
  return asked
}

/** The workspace folder of `workspaceStanding`. */
export const workspaceHere = async (ctx: Context): Promise<string> => (await workspaceStanding(ctx)).dir

/**
 * The packs that `--only` names of those that were looked at, in the order of the list; all of them without the
 * option. An id is looked up among the ids that the list holds: where it is not one of them, the refusal ends
 * with what was not read. `where` says what was looked at.
 */
function packsAsked<P extends ShownPack>({ packs, said }: Pick<Looked<P>, 'packs' | 'said'>, only: unknown, where: Where): readonly P[] {
  if (typeof only !== 'string') return packs
  const ids = only.split(',').map((id) => id.trim()).filter((id) => id !== '')
  if (ids.length === 0) usage(`"--only" needs the ids of packs, with commas between them: --only uml,bpmn`)
  const held = packs.map((pack) => pack.row.id)
  const unknown = ids.find((id) => !held.includes(id))
  if (unknown !== undefined) throw new CliError([INSTALL_SAYS.noSuchPack(unknown, held, where), ...said].join(' '), EXIT.notFound)
  return packs.filter((pack) => ids.includes(pack.row.id))
}

/** What a remove says of a pack whose icon set the app takes, and a replace by a pack that brings none: a drawing keeps the id of the set, and the app's own tiles stand in for its pictures. */
const SET_GOES_TOO = 'Its icon set goes with it: a drawing that uses the set is drawn with Icon tiles until the pack is back.'

/** Whether a replace takes an icon set away: the pack that stands brings one that the app takes, and the pack that replaces it brings none. */
const setGoes = (workspace: string, pack: ShownPack, stands: string): boolean => pack.row.iconSet === undefined && packNamed(workspace, stands)?.row.iconSet !== undefined

/**
 * What the list says under a pack's card of what an install into this workspace does with it, a line each;
 * nothing for a pack that is installed as it is, and for one whose card says its fault. A replace that takes an
 * icon set away says so in the words of a remove. `without`: the pack stands and has a view or a rule to add or to change.
 */
function planSaid(workspace: string, pack: ShownPack, planned: Planned, without: boolean): string[] {
  if (planned.does === 'same') return [without ? INSTALL_SAYS.sameFiles : INSTALL_SAYS.same]
  if (planned.does === 'replace') return [INSTALL_SAYS.replaces(planned.replaces), ...(setGoes(workspace, pack, planned.replaces) ? [SET_GOES_TOO] : [])]
  return planned.does === 'left-out' && pack.row.faults.length === 0 ? [`Not installed. ${planned.why}`] : []
}

/** Where the packs of one install come from. */
interface Source {
  /** What was looked at: one folder, or each folder that was named, in the order of the list. `under` is the line over a folder's packs where there are several, and `cameFrom` where the packs of a folder of a repository came from. */
  parts: readonly { look: Looked<ShownPack>; under?: string; cameFrom?: CameFrom }[]
  /** The line over the list. */
  head: string
  /** What `--json` says of where the packs come from. */
  from: { from: string; commit?: string }
  /** The workspace, where it was asked for before the look. */
  workspace?: WorkspaceStands
  /** The addresses that name the commit that was looked at, as they can be typed: only of addresses, and only where the zip named a commit by its 40 digits. */
  exactly?: readonly string[]
  /** True where the top of a repository was looked at: its packs are chosen by their numbers. */
  top?: boolean
}

/**
 * The list of an install: the line over it, then each folder's packs with its sentences under them; a folder of
 * which nothing is shown gets no line of its own. `lines` says a pack, and nothing of one that is not shown.
 */
function listSaid(head: string, parts: Source['parts'], lines: (pack: ShownPack) => readonly string[]): string {
  const of = ({ look, under }: Source['parts'][number]): string[] => {
    const said = [...look.packs.flatMap(lines), ...look.said]
    return under !== undefined && said.length > 0 ? [under, ...said] : said
  }
  return [head, ...parts.flatMap(of)].join('\n')
}

/** The packs of a folder of this computer. The folders that the look opened stay held, so that what is written is read through them: `holds` is handed what lets them go. */
function fromFolder(typed: string, folder: string, io: Context['io'], holds: (close: () => void) => void): Source {
  const from = folderTyped(expandHome(folder, io.home), io.cwd)
  const { look, close } = lookHeld(from)
  holds(close)
  if ('refused' in look) throw new CliError(`There is no folder ${shown(typed)}.`, EXIT.notFound)
  return { parts: [{ look }], head: INSTALL_SAYS.from(from), from: { from } }
}

/** What stands under a typed name in the folder that the command runs in, asked without following a link; null where nothing does. */
function standingHere(typed: string, cwd: string): Standing | null {
  try {
    const there = lstatSync(path.resolve(cwd, typed))
    if (there.isSymbolicLink()) return 'link'
    return there.isDirectory() ? 'folder' : 'file'
  } catch {
    return null
  }
}

/** The rules of the reader of addresses whose sentence is not true here, where a folder of this computer is installed too: the command says its own. */
const SAID_HERE: readonly AddressRule[] = ['local-path', 'form']

/** How the command ends where a look by an address is refused. A refusal that is not named here ends as everything that was refused. */
const DOWNLOAD_EXIT: Partial<Record<DownloadRefusal, ExitCode>> = { 'not-found': EXIT.notFound, missing: EXIT.notFound, 'no-pack': EXIT.notFound, 'not-reached': EXIT.unavailable, 'not-public': EXIT.unavailable, 'host-said': EXIT.unavailable }

/** What the command says where the reader of addresses refuses the words: the reader's sentence, but for the rules that the command says itself. */
function addressRefusal(typed: readonly string[], rule: AddressRule, said: string): string {
  if (rule === 'mixed') return `${said} ${INSTALL_SAYS.sameBranch}`
  if (!SAID_HERE.includes(rule)) return said
  // The reader names no word for these rules: the first word that it refuses so when it stands alone is the one.
  const refused = typed.find((word) => { const alone = readPackAddresses([word]); return 'refused' in alone && alone.refused === rule })
  return `${shown(refused ?? typed[0])}: ${INSTALL_SAYS.neither}`
}

/**
 * The packs of the folders of one repository on GitHub that the typed addresses name, or of the repository
 * whole where they name no folder. Before the one request:
 * a name that stands in the folder where the command runs is never asked of GitHub, the addresses are read
 * together, and the workspace is asked for, so that no request leaves for a line that is refused anyway. What
 * is asked, printed and written is made of what the reader of addresses answered, never of a text that was typed.
 */
async function fromAddress(ctx: Context, typed: readonly string[]): Promise<Source> {
  for (const word of typed) {
    const standing = standingHere(word, ctx.io.cwd)
    if (standing !== null) usage(INSTALL_SAYS.standsHere(word, standing))
  }
  const download = readPackAddresses(typed)
  if ('refused' in download) usage(addressRefusal(typed, download.refused, download.said))
  const workspace = await workspaceStanding(ctx)
  const folders = namedIn(download)
  const top = folders[0] === TOP
  const repository = sourceSaid(download)
  // With `--json` this line is not printed: it is for a person who reads.
  if (!ctx.json) ctx.io.err(INSTALL_SAYS.downloading(repository, new URL(download.zipAddress).host))
  // Nobody ends the request early: the command ends as any command ends, and nothing is written before the answer.
  const answer = await lookAtAddress(download, new AbortController().signal)
  if ('refused' in answer) throw new CliError(answer.said, DOWNLOAD_EXIT[answer.refused] ?? EXIT.refused)
  const several = folders.length > 1
  // The commit is the zip's word: it is written into a line only where the reader of addresses takes it for the 40 digits of a commit.
  const pinned = readPackAddresses(folders.map((folder) => addressOf({ ...download, ref: answer.commit }, folder)))
  return {
    parts: answer.looks.map((look, at) => ({ look, cameFrom: { from: download, folder: folders[at], commit: answer.commit }, ...(several && { under: INSTALL_SAYS.folder(folders[at]) }) })),
    head: several || top ? INSTALL_SAYS.fromAddresses(repository, answer.commit) : INSTALL_SAYS.fromAddress(repository, folders[0], answer.commit),
    from: { from: folders.map((folder) => addressOf(download, folder)).join(' '), commit: answer.commit },
    workspace,
    ...(!('refused' in pinned) && pinned.refIs === 'commit' && { exactly: namedIn(pinned).map((folder) => addressOf(pinned, folder)) }),
    top,
  }
}

/** `pack install`: the folders that its look of a folder holds are let go when the command ends, on every road out of it. */
async function install(ctx: Context, args: Parsed, words: readonly string[]): Promise<Outcome> {
  const held: (() => void)[] = []
  try {
    return await installHolding(ctx, args, words, (close) => held.push(close))
  } finally {
    for (const close of held) close()
  }
}

async function installHolding(ctx: Context, args: Parsed, words: readonly string[], holds: (close: () => void) => void): Promise<Outcome> {
  const [typed] = words
  if (typed === undefined) usage(`"pack install" needs the folder of a pack, a folder of packs, or the address of a folder or a repository on GitHub: ${PRODUCT_NAME.command} pack install ./my-pack`)
  const [dryRun, yes, replace] = [args.values['dry-run'] === true, args.values.yes === true, args.values.replace === true]
  if (ctx.json && !yes && !dryRun) usage('"--json" needs --yes or --dry-run.')
  const read = words.map((word) => readPackAddress(word))
  // Only a text that is no folder's path is read as an address: a path that is refused for another reason stays refused.
  for (const [at, address] of read.entries()) if ('refused' in address && address.refused !== FOLDER_SAYS.noFolder) usage(`${shown(words[at])}: ${address.refused}`)
  // One install is of one folder of this computer, or of addresses: a folder never stands beside another word.
  const folders = words.filter((_word, at) => 'folder' in read[at])
  if (folders.length > 1) usage(INSTALL_SAYS.twoFolders(folders[0], folders[1]))
  if (folders.length === 1 && words.length > 1) usage(INSTALL_SAYS.folderBeside(folders[0]))
  const [address] = read
  const source = 'folder' in address ? fromFolder(typed, address.folder, ctx.io, holds) : await fromAddress(ctx, words)
  const said = source.parts.flatMap(({ look }) => look.said)
  const asked = packsAsked({ packs: source.parts.flatMap(({ look }) => look.packs), said }, args.values.only, source.top === true ? 'repository' : source.parts.length > 1 ? 'folders' : 'folder')
  // Every pack that was asked for: with no `--only`, the packs of every folder, also those that one look does not
  // take, and a folder that was passed over for a name that cannot be shown: nobody saw what it is.
  const allLookedAt = args.values.only !== undefined || source.parts.every(({ look }) => look.notLookedAt === 0 && look.unseen === 0)
  const here = source.workspace ?? (await workspaceAsked(ctx))
  if ('missing' in here) {
    // Outside a workspace the list still stands on the screen before the sentence that ends the command: each pack
    // by its card alone, since what an install does with a pack is said of a workspace.
    if (!ctx.json) ctx.io.out(listSaid(source.head, source.parts, (pack) => (asked.includes(pack) ? cardLinesToInstall(cardShown(pack)) : [])))
    throw noWorkspace(here.missing)
  }
  const workspace = here.dir
  // Each pack as it lands in this workspace: an icon set whose id the shelf of its extensions holds is left, and the list says so before the question.
  const landing = new Map(asked.map((pack) => [pack, inWorkspace(workspace, pack)]))
  const parts = source.parts.map((part) => ({ ...part, look: { ...part.look, packs: part.look.packs.map((pack) => landing.get(pack) ?? pack) } }))
  const packs = [...landing.values()]
  const into = path.join(workspace, PACKS_FOLDER)
  const plan = planInstall(workspace, packs)
  if ('refused' in plan) throw new CliError(plan.refused, EXIT.refused)

  // A pack that would replace one is written only where the line says so: the plan with what `--replace` allows.
  // Then the packs that this install has no room for are left, so that nothing is asked for that is not written.
  const does = withRoom(packs, plan.map((planned): Planned => (planned.does === 'replace' && !replace ? { does: 'left-out', why: INSTALL_SAYS.stands(planned.replaces) } : planned)))
  const offered = packs.flatMap((pack, at) => (does[at].does === 'install' || does[at].does === 'replace' ? [{ pack, planned: does[at] }] : []))
  const { today: membersDo, held, without } = await membersPlanned(workspace, packs, new Set(offered.map(({ pack }) => pack)), packs.filter((_pack, at) => does[at].does === 'same'), replace, !yes)
  // What the install would do with the views and rules of the packs that it would write, and of those that stand without theirs: the list says the hand's way for none of them where a yes, or a line with --yes at a terminal, adds them, and for none at all where the folder of extensions is a link: nothing is added there by hand either.
  const shownWith = (written: readonly { pack: ShownPack }[]): MembersShown => membersShown(packs.filter((pack) => without.has(pack) || written.some((one) => one.pack === pack)), held, replace, !yes)
  const wouldAdd = shownWith(offered)
  const canAdd = !dryRun && atTerminal(ctx.io) && addsAny(wouldAdd)
  const linked = extensionsAreLinked(workspace)
  const cardListed = (pack: ShownPack): PackCard => {
    const planned = membersDo.get(pack)
    const card = cardShown(pack, planned)
    const added = planned?.filter(({ does }) => does === 'same').length ?? 0
    return { ...card, left: byHandWithout(card.left, linked || (canAdd && wouldAdd.has(pack)) ? Infinity : added) }
  }
  // The packs of a whole repository were found by the look and named by nobody: where an install would write two
  // or more of them, each has a number in the list, and the question takes the numbers of some.
  const numbered = source.top === true && args.values.only === undefined && offered.length > 1
  let toWrite = offered
  const notInstalled = packs.flatMap((pack, at) => { const planned = does[at]; return planned.does === 'left-out' ? [{ id: pack.row.id, why: planned.why }] : [] })
  const installed: string[] = []
  const replaced: { id: string; to: string }[] = []
  const originNotKept: string[] = []
  // The files that an install of a pack writes are those that the writer is handed; none of a pack that is not written.
  const written = new Map(offered.map(({ pack }) => [pack, pack.files.length]))
  // Only of an install that takes a pack with views or rules: what became of them. None is added before the packs stand.
  let members: { added: MemberJson[]; notAdded: MemberJson[] } | null = packs.some(bringsMembers) ? { added: [], notAdded: noneAdded(wouldAdd, null) } : null
  const answer = (asked: 'yes' | 'no' | 'no-terminal' | 'dry-run', last: readonly string[], exit: Outcome['exit']): Outcome => ({
    json: { ...source.from, folder: into, asked, said, packs: packs.map((pack, at) => ({ ...cardListed(pack), ...does[at], files: written.get(pack) ?? 0 })), installed, replaced, notInstalled, originNotKept, ...members },
    text: last.join('\n'),
    exit,
  })
  // The list stands on the screen before the question: it is printed here, and what the command says after the answer is its result.
  const listed = (pack: ShownPack): string[] => {
    const planned = planSaid(workspace, pack, does[packs.indexOf(pack)], without.has(pack))
    const files = written.get(pack)
    // The packs that come with the app are read only where a pack is written.
    const own = files === undefined ? undefined : packOfTheApp(pack.row.id)
    const [head, ...under] = cardLinesToInstall(cardListed(pack))
    const number = numbered && files !== undefined ? `${numberSaid(offered.findIndex((offer) => offer.pack === pack))}. ` : ''
    return [`${number}${head}`, ...under, ...planned.map((line) => `  ${line}`), ...(files === undefined ? [] : [`  ${INSTALL_SAYS.writes(files, pack.row.id)}`]), ...(own === undefined ? [] : [`  ${INSTALL_SAYS.besideOwn(own)}`])]
  }
  if (!ctx.json) ctx.io.out(listSaid(source.head, parts, (pack) => (packs.includes(pack) ? listed(pack) : [])))

  if (dryRun) {
    // After a dry run of addresses that would write a pack: how to install the commit that was shown. The line for a shell
    // holds no option that chooses the packs or the workspace, so it is said only where none was given: it installs what
    // was shown, where it was shown for. After --server, --dir or --only the addresses are said for the line that was typed.
    const given = [ctx.globals.server, ctx.globals.dir, args.values.only].some((option) => option !== undefined)
    const again = source.exactly === undefined || offered.length === 0 ? [] : [given ? INSTALL_SAYS.inPlace(source.exactly) : INSTALL_SAYS.exactly(source.exactly, replace)]
    return answer('dry-run', [INSTALL_SAYS.dryRun, ...again], EXIT.ok)
  }
  const everyStands = offered.length === 0 && notInstalled.length === 0 && packs.length > 0 && allLookedAt
  const nothingWritten = everyStands ? INSTALL_SAYS.allStand : INSTALL_SAYS.nothing
  if (offered.length === 0 && without.size === 0) return answer(yes ? 'yes' : 'no', [nothingWritten], everyStands ? EXIT.ok : EXIT.refused)
  if (!yes && offered.length > 0) {
    // Standard input that is no terminal is not read: a line that a pipe hands is nobody's yes. And the question is
    // asked only where a person reads it: on standard error that is a terminal.
    if (!atTerminal(ctx.io)) return answer('no-terminal', [INSTALL_SAYS.noTerminal], EXIT.refused)
    ctx.io.err((numbered ? INSTALL_SAYS.choose : INSTALL_SAYS.question)(offered.length, into))
    const line = (await typedLine()).trim()
    // Under a list with numbers the line is read as the list at start reads its own; under any other list a y alone is a yes.
    const choice = numbered ? choiceOf(line, offered) : null
    if (choice === null ? line.toLowerCase() !== 'y' : choice.is !== 'setUp') return answer('no', [INSTALL_SAYS.nothing], EXIT.refused)
    if (choice?.is === 'setUp') toWrite = choice.chosen
  }
  // A line of numbers that leaves a pack out names its packs as --only does: the command ends by them alone.
  const byNumbers = toWrite.length < offered.length

  // The views and rules of the packs that were chosen, and of those that stand without theirs, all in one question before anything is written. With --yes at a terminal the same lines are printed and nothing is asked; where no person can be asked, none is added.
  const adds = shownWith(toWrite)
  const membersAnswer = addsAny(adds) ? await membersAsked(ctx, adds, { stand: [...without], written: toWrite.map(({ pack }) => pack), standSaidAbove: !ctx.json && packs.length === 1 }, yes) : 'nothing-to-ask'

  const installing = startInstall(workspace)
  const last: string[] = []
  let failure: string[] | null = null
  for (const [at, { pack, planned }] of toWrite.entries()) {
    const { id } = pack.row
    // A pack of an address keeps where it came from: the folder that was named for the look that holds it.
    const cameFrom = parts.find(({ look }) => look.packs.includes(pack))?.cameFrom ?? null
    const written = await writePack(installing, pack, planned.does === 'replace' ? planned.replaces : null, new Date(), cameFrom)
    if (!written.ok) {
      const after = toWrite.slice(at + 1).map((left) => left.pack.row.id)
      notInstalled.push({ id, why: written.said }, ...after.map((left) => ({ id: left, why: INSTALL_SAYS.afterFailure })))
      failure = [INSTALL_SAYS.failed(id, written.said), ...(after.length > 0 ? [INSTALL_SAYS.notTried(after)] : [])]
      break
    }
    installed.push(id)
    if (written.moved !== null) replaced.push({ id, to: written.moved })
    if (written.originNotKept) originNotKept.push(id)
    last.push(INSTALL_SAYS.installed(id), ...(written.moved === null ? [] : [INSTALL_SAYS.replaced(written.moved)]), ...(written.originNotKept ? [INSTALL_SAYS.originNotKept] : []))
  }
  // The packs that stand now: those that did before, and those that were written, also before one that could not be.
  const standing = new Set([...without, ...toWrite.slice(0, installed.length).map(({ pack }) => pack)])
  const notAdded: string[] = []
  let everyAdded = true
  if (membersAnswer === 'yes') {
    // The packs stand: that is said before their views and rules are tried, since a server may take its time over each.
    if (!ctx.json && last.length > 0) ctx.io.out(last.splice(0).join('\n'))
    const became = await membersAdded({ where: here.where, workspace, shown: adds, held, standing, replace })
    members = { added: became.added, notAdded: became.notAdded }
    last.push(...became.lines)
    everyAdded = became.every
  } else if (members !== null) {
    members = { added: [], notAdded: noneAdded(adds, NOT_ADDED_SAYS.nobodyAsked, standing) }
    const left = [...adds].flatMap(([pack, ofPack]) => (standing.has(pack) ? ofPack : []))
    if (left.some(({ does }) => does === 'add' || does === 'change')) notAdded.push(withoutThem(left, membersAnswer === 'no'))
  }
  if (failure !== null) return answer('yes', [...last, ...failure, ...notAdded], EXIT.failed)
  // A folder that was passed over because nobody can be shown its name ends the command 4, unless --only named the packs: the reason is said once more, last.
  const unseen = args.values.only === undefined && !byNumbers ? parts.reduce((sum, { look }) => sum + look.unseen, 0) : 0
  if (toWrite.length === 0) {
    // No pack was to be written: what became of the views and rules of those that stand is all there is to say.
    const said = { yes: everyStands ? last : [...last, INSTALL_SAYS.noPack], no: [INSTALL_SAYS.nothingAdded, ...notAdded], nobody: [nothingWritten, ...notAdded], 'nothing-to-ask': [nothingWritten] }[membersAnswer]
    return answer(yes || membersAnswer === 'yes' ? 'yes' : 'no', said, everyAdded && everyStands ? EXIT.ok : EXIT.refused)
  }
  return { ...answer('yes', [...last, INSTALL_SAYS.done(installed.length), ...notAdded], everyAdded && (byNumbers || (notInstalled.length === 0 && allLookedAt)) ? EXIT.ok : EXIT.refused), ...(unseen > 0 && { warnings: [INSTALL_SAYS.unseen(unseen)] }) }
}

/** The packs of a question for views and rules: those that are installed already and have one to add or to change, and those that are written. */
interface PacksOfQuestion {
  stand: readonly ShownPack[]
  written: readonly ShownPack[]
  /** True where the list right above holds one pack: where that one is installed already, the list has just said so. */
  standSaidAbove: boolean
}

/** Asks once for the views and rules that these packs bring, or with `yes` says what is added and asks nothing; "nobody" where no person sits at a terminal. */
async function membersAsked(ctx: Context, adds: MembersShown, { stand, written, standSaidAbove }: PacksOfQuestion, yes: boolean): Promise<'yes' | 'no' | 'nobody'> {
  if (!atTerminal(ctx.io)) return 'nobody'
  const shown = [...adds.values()].flat()
  const head = stand.length === 0 || standSaidAbove ? [] : [standSaid(stand.map((pack) => pack.row.id))]
  if (yes) {
    // With `--json` too: what is added is said to the person at the terminal before it is.
    ctx.io.err([...head, ...addsList(shown)].join('\n'))
    return 'yes'
  }
  // The packs that are installed without them on any other answer: of those that are written, the ones that bring some.
  const bringing = written.filter((pack) => adds.has(pack)).length
  ctx.io.err([...head, addsQuestion(shown, bringing === 0 ? written.length : bringing)].join('\n'))
  return (await typedLine()).trim().toLowerCase() === 'y' ? 'yes' : 'no'
}

const LIST_SAYS = {
  in: (folder: string): string => `Packs in ${pathInMarks(folder)}:`,
  none: (folder: string): string => `There is no pack in ${pathInMarks(folder)}.`,
  beyond: (count: number): string => `${formatCount(count)} more ${count === 1 ? 'folder is' : 'folders are'} not listed: a list has ${PACK_ROWS_MOST} rows at the most.`,
} as const

/**
 * A pack of a workspace as the list says it: the first line of its card with what it brings. Under it: where
 * it came from, for a pack that was installed from an address; the shape theme that its icon set is, as the
 * catalogue of packs says it; then, as its card says them, what was left out of it; of a pack that the app does
 * not read, why.
 */
function listed(card: PackCard, from: PackRow['from']): string[] {
  const [head, ...under] = cardLines(card)
  if (card.faults.length > 0) return [head, ...under]
  const set = setThemeSaid(card)
  // A card ends with what was left out, a line each.
  return [`${head}, ${counted(card.shapes, 'shape')} and ${counted(card.icons, 'picture')}`, ...(from === null ? [] : [`  ${originSaid(from)}`]), ...(set === null ? [] : [`  ${set}.`]), ...under.slice(under.length - card.left.length)]
}

/** The packs of the workspace, read as `GET /api/packs` reads them: its rows are the JSON, and their cards the lines. */
async function list(ctx: Context, typed: string | undefined): Promise<Outcome> {
  if (typed !== undefined) usage('"pack list" takes nothing after it: it lists the packs of the workspace.')
  const folder = path.join(await workspaceHere(ctx), PACKS_FOLDER)
  const { packs, left, unread, beyond } = standingIn(folder)
  const read = packs.map((standing) => readListed(folder, standing))
  const json = { folder, packs: read.map((pack) => pack.row), left, unread }
  if (unread !== null) return { json, text: unread, exit: EXIT.failed }
  const lines = read.length === 0 ? [LIST_SAYS.none(folder)] : [LIST_SAYS.in(folder), ...read.flatMap((pack) => listed(cardOf(pack), pack.row.from))]
  return { json, text: [...lines, ...left, ...(beyond > 0 ? [LIST_SAYS.beyond(beyond)] : [])].join('\n'), exit: EXIT.ok }
}

const REMOVE_SAYS = {
  /** `set`: the pack brings an icon set that the app takes. */
  question: (id: string, from: string, set: boolean): string => `Remove the pack ${describe(id)} from ${pathInMarks(from)}? It is moved to ${PACKS_FOLDER}/.removed, not deleted.${set ? `\n${SET_GOES_TOO}` : ''}\nType y and Enter (anything else: nothing is removed).`,
  nothing: 'Nothing was removed.',
  noTerminal: noTerminalSays('removed'),
  /** `set`: the pack brought an icon set, and no question said so. */
  removed: (id: string, where: string, set: boolean): string => `Removed ${describe(id)}. It was moved, not deleted: it is now in ${pathInMarks(where)}.${set ? `\n${SET_GOES_TOO}` : ''}\nIf the app is open, go back to its window: it no longer lists the pack.`,
  listThem: `Run "${PRODUCT_NAME.command} pack list" to see its packs.`,
  failed: (id: string, why: string): string => `${describe(id)} was not removed: ${why}`,
} as const

async function remove(ctx: Context, args: Parsed, typed: string | undefined): Promise<Outcome> {
  if (typed === undefined) usage(`"pack remove" needs the id of a pack, as "${PRODUCT_NAME.command} pack list" prints it: ${PRODUCT_NAME.command} pack remove hello`)
  const yes = args.values.yes === true
  if (ctx.json && !yes) usage('"--json" needs --yes.')
  const workspace = await workspaceHere(ctx)
  const folder = path.join(workspace, PACKS_FOLDER)
  const answer: { asked: 'yes' | 'no' | 'no-terminal' } = { asked: 'yes' }
  // Asked before anything moves: the pack is read as the list of packs reads it.
  const bringsSet = packNamed(workspace, typed)?.row.iconSet !== undefined
  // Asked where `atTerminal` says yes: only where a person reads the question and types the answer, and a typed y alone is a yes.
  const sure = async (id: string): Promise<boolean> => {
    if (yes) return true
    answer.asked = 'no-terminal'
    if (!atTerminal(ctx.io)) return false
    answer.asked = 'no'
    ctx.io.err(REMOVE_SAYS.question(id, folder, bringsSet))
    return (await typedLine()).trim().toLowerCase() === 'y'
  }
  const removed = await removePack(workspace, typed, sure)
  if (removed.ok) return { json: { folder, id: removed.id, removed: removed.moved }, text: REMOVE_SAYS.removed(removed.id, removed.moved, bringsSet && yes), exit: EXIT.ok }
  if (removed.why === 'no') return { json: { folder, id: typed, removed: null }, text: answer.asked === 'no' ? REMOVE_SAYS.nothing : REMOVE_SAYS.noTerminal, exit: EXIT.refused }
  if (removed.why === 'none') throw new CliError(`${removed.said} ${REMOVE_SAYS.listThem}`, EXIT.notFound)
  throw removed.why === 'refused' ? new CliError(removed.said, EXIT.refused) : new CliError(REMOVE_SAYS.failed(typed, removed.said), EXIT.failed)
}

const NEW_SAYS = {
  needs: `"pack new" needs the path of a folder that is not there yet: ${PRODUCT_NAME.command} pack new ./my-pack`,
  wrote: (files: number, folder: string): string => `Wrote ${counted(files, 'file')} into ${pathInMarks(folder)}.`,
  stopped: (typed: string, left: string): string => `An empty folder stands at ${shown(typed)} and the folder ${pathInMarks(left)} beside it, as a "pack new" that was stopped before its end leaves them: remove both, then run the command again.`,
  next: `The pack is not installed. To check it, type ${PRODUCT_NAME.command} pack check and the path of this folder, then change its files: name, author and license in ${PACK_FILE} are still the starter's.`,
} as const

/** Why no new pack was made at the path that was typed, with the exit code of the refusal. */
function newRefused(typed: string, refusal: NewPackRefused): CliError {
  switch (refusal.refused) {
    case 'name':
      return new CliError(`No pack was made at ${shown(typed)}. ${refusal.why}`, EXIT.refused)
    case 'no-holder':
      return new CliError(`The folder that would hold ${shown(typed)} is not there: "pack new" makes one folder, never the folders on the way to it.`, EXIT.notFound)
    case 'holder-is-a-file':
      return new CliError(`What would hold ${shown(typed)} is a file, and a pack is made in a folder.`, EXIT.refused)
    case 'in-packs':
      return new CliError(`${shown(typed)} would lie in a folder named ${PACKS_FOLDER}, where every folder is an installed pack: make the pack elsewhere, then install it with "${PRODUCT_NAME.command} pack install".`, EXIT.refused)
    case 'stands':
      if (refusal.left !== undefined) return new CliError(NEW_SAYS.stopped(typed, refusal.left), EXIT.refused)
      return new CliError(`A ${refusal.what} stands at ${shown(typed)} already: "pack new" writes into a folder that is not there yet.`, EXIT.refused)
    case 'no-starter':
      return new CliError(`This copy of ${PRODUCT_NAME.display} has no starter pack to write (examples/packs/hello).`, EXIT.unavailable)
    case 'disk':
      return new CliError(`The pack could not be written, and nothing of it was left: ${refusal.said}`, EXIT.failed)
  }
}

function makeNew(ctx: Context, typed: string | undefined): Outcome {
  if (typed === undefined || typed === '') usage(NEW_SAYS.needs)
  const made = newPackFolder(path.resolve(ctx.io.cwd, expandHome(typed, ctx.io.home)), packStarterIn(packageRoot()))
  if ('refused' in made) throw newRefused(typed, made)
  return { json: made, text: [NEW_SAYS.wrote(made.files.length, made.folder), NEW_SAYS.next].join('\n') }
}

/**
 * The packs of a folder as a check reads them. The folder of extensions of a pack that says that it brings them
 * is held once, from the count in the pack's row to the last file that is read of it, and every holding is let
 * go on every road.
 */
function packsChecked(folder: string): { several: boolean; packs: ReadPack[]; looked: Checked[]; said: string[]; more: number } {
  const holdings = new Map<string, ExtensionsHeld>()
  const extensionsAt = (packFolder: string): ReturnType<typeof extensionFilesHeld> => {
    const held = extensionsHeld(packFolder)
    holdings.set(packFolder, held)
    return extensionFilesHeld(held)
  }
  try {
    const own = readPack(folder, path.basename(folder), undefined, undefined, extensionsAt, misplacedAside)
    // A folder with a pack file is one pack. Without one it is a folder of packs where a folder inside holds a pack file,
    // or brings a picture while no picture lies at the top; in every other case it is one pack, as the app reads a folder in packs/.
    const inside = own.small ? null : packsInside(folder, extensionsAt)
    const several = inside !== null && inside.packs.some((pack) => pack.small || (inside.loose === 0 && pack.pictures.size > 0))
    const packs = several ? inside.packs : [own]
    const looked = packs.map((pack) => eachReadOnce(() => {
      const at = several ? path.join(folder, pack.row.id) : folder
      const held = holdings.get(at)
      const taken = pack.row.faults.length === 0
      // Of a folder with a pack's own folders and no small file an install says more than the pack's reader: how many files lie in them and are not taken.
      const asked = taken || (!several && inside?.ofAPack === true)
      const found = asked ? ofInstall(at, held) : notAsked(several ? countedAtPack(at, held) : 0)
      return { ...checked(pack, held, held === undefined && pack.small && taken ? extensionFilesUnsaid(at) : 0, found), weighed: found.weighed }
    }))
    const together = several ? roomTogether(looked.flatMap(({ weighed }, at) => (inside.links.has(packs[at]) ? [] : [weighed])), inside.more) : null
    return { several, packs, looked, said: several ? [...inside.said, ...(together === null ? [] : [together])] : [], more: several ? inside.more : 0 }
  } finally {
    for (const held of holdings.values()) held.close()
  }
}

function check(ctx: Context, args: Parsed, typed: string | undefined): Outcome {
  if (typed === undefined) usage(`"pack check" needs the folder of a pack, or a folder of packs: ${PRODUCT_NAME.command} pack check ./my-pack`)
  const folder = folderTyped(typed, ctx.io.cwd)
  const { several, packs, looked, said, more } = packsChecked(folder)
  const cards = looked.map(({ card }) => card)
  const taken = more === 0 && cards.every((card) => card.faults.length === 0)
  // The exit code is 0 for what the app takes whole, as far as a look without a browser can judge: a pack of which
  // something was left out is taken, and is not done.
  const exit = taken && leftOutIn(cards) === 0 ? EXIT.ok : EXIT.failed
  const json = { folder, taken, ...(several && { notLookedAt: more }), said, packs: cards.map((card) => ({ ...card, taken: card.faults.length === 0 })) }
  // A page is made of one pack that the app takes. What is not taken is answered as without the option: its card says why.
  if (args.values.page === true && taken) {
    if (cards.length > 1) throw new CliError(SAYS.onePage(cards.length))
    // The page counts and names the pictures as the card of the check does. Of an icon set that was taken it says what the files of the set hold.
    const set = packs[0].iconSet?.files
    const page = copiedPackPage(cards[0], pageOf(packs[0]).shapes, {
      icons: looked[0].icons,
      ...(set && { iconSet: { pictures: set.pictures.length, grammar: set.grammar !== null } }),
      ...(holdsExample(several ? path.join(folder, cards[0].id) : folder) && { example: EXAMPLE }),
    })
    // The page ends with a line break, as a file does; the terminal's own ends the last line that is printed.
    return { json: { ...json, page }, text: page.trimEnd(), warnings: [...cards[0].notes, ...asideLines(cards[0]), ...said], exit }
  }
  return {
    json,
    text: [...cards.flatMap(cardLines), ...said, verdict(cards, several, more)].join('\n'),
    exit,
  }
}

async function run(ctx: Context, args: Parsed): Promise<Outcome> {
  const [verb, ...words] = args.positionals
  const [typed] = words
  if (!VERBS.some((known) => known === verb)) usage(`"pack" needs ${VERBS.join(', ')}, not ${show(verb)}.`)
  const other = Object.keys(GOES_WITH).find((option) => args.values[option] !== undefined && !GOES_WITH[option].some((goes) => goes === verb))
  if (other !== undefined) usage(`"--${other}" goes with ${GOES_WITH[other].map((goes) => `"pack ${goes}"`).join(' and ')}.`)
  // A check and the list before an install read the views and rules of a pack by the door of an extension: the kinds with a row and their work stand before either.
  if (verb === 'check' || verb === 'install') {
    registerBuiltInKinds()
    await Promise.all(kindsWithRow().map((kind) => workOf(kind.id)))
  }
  if (verb === 'install') return install(ctx, args, words)
  if (verb === 'list') return list(ctx, typed)
  if (words.length > 1) usage(`"pack ${verb}" takes one ${verb === 'remove' ? 'id' : 'folder'}: ${shown(words[1])} is one too many.`)
  if (verb === 'remove') return remove(ctx, args, typed)
  if (verb === 'new') return makeNew(ctx, typed)
  return check(ctx, args, typed)
}

const HELP = `Starts a new pack, checks or installs a pack of shapes or pictures from a folder of this computer,
installs one from a folder of a repository on GitHub, and lists or removes the packs of a workspace.

  new <folder>           writes the files of the starter pack into a new folder, to change from there. The
                         folder's name is the id of the pack. Nothing is installed.
  check <folder>         prints the card of the pack and says whether ${PRODUCT_NAME.display} takes it, as the app
                         would when the folder is copied into packs/ of a workspace. Nothing is written.
  install <folder>       prints the card of each pack, asks once, and writes each pack whole into packs/ of the
                         workspace. An open app shows them when you go back to its window.
                         For the views and rules of those packs it asks a second time: a y adds them,
                         anything else installs the packs without them. Of a pack that is installed
                         already, it asks for those that are not there, and with --replace also for
                         those that differ.
  install <address>...   does the same for a folder of a repository on GitHub, or for several folders of one
                         repository, an address each. It downloads the repository once, as one zip file, and
                         installs only the folders you name. It needs no git. For a whole repository
                         (owner/repo), it lists every pack in it with a number: type y for all of them, or
                         the numbers of the ones you want.
  list                   prints the packs in packs/ of the workspace, a line each: the pack's id, its name and
                         release, and how many shapes and pictures it brings. Under a pack that you installed
                         from a GitHub address: the repository, the folder, the commit and the day. Nothing
                         is written.
  remove <id>            asks once, then moves the pack out of packs/ into packs/.removed/. It is never deleted.

<folder> is the folder of one pack, or a folder that holds several. For install, start its path with ./, / or ~
(./my-pack, not my-pack). For new, it is a folder that is not there yet, in a folder that is and is not named
packs; its name is lower-case letters, digits and hyphens, 30 at most. <address> is owner/repo/folder, or
owner/repo for the whole repository, or the address that GitHub shows for either. To name a branch, a tag or
a commit, add @ and its name or the commit's 40 digits: owner/repo/folder@v2.
One line takes up to 12 addresses of one repository. If one names a branch, write the same after each.
<id> is the first word of a pack's line in the list: its folder's name.

Options of check
  --page                 print the pack's page in place of its card: a README in Markdown, made from the pack's files

Options of install
  --dry-run              print the list and install nothing; for an address that would install something,
                         it ends with how to install the commit that was shown: a line to copy, or after
                         --dir, --only or --server the addresses to put into your own line
  --yes                  install without the questions; views and rules are added only at a terminal
  --only <ids>           install only these packs, by their folders' names, with commas between them
  --replace              replace a pack of the same name in packs/: the old one is moved to packs/.removed/,
                         never deleted; also change a view or a rule that is kept and differs

Options of remove
  --yes                  remove without the question

Everywhere
  --json                 print the same as JSON (install: with --yes or --dry-run; remove: with --yes)
  -h, --help             show this help

Install writes nothing before your yes, and remove moves nothing. Install, list and remove work on the folder
of --dir, else on the workspace of the app that runs on this computer, else on ./diagrams. To bring a removed
pack back, install it from where remove says it is.
The packs that come with ${PRODUCT_NAME.display} are not in the list: "${PRODUCT_NAME.command} catalogue --packs" prints those.

Exit code of new: 0 when the folder was written; 1 when the disk refused, and nothing of the pack is left; 2
when the command line is wrong; 3 when the folder that would hold the new one is not there; 4 when the name
cannot be the id of a pack, something stands at the path, or the folder that would hold it is a file or is
named packs; 5 when this copy of ${PRODUCT_NAME.display} has no starter pack.
Exit code of check: 0 when the app takes everything of every pack that the check can judge, 1 when one has a
fault or something was left out, when packs of the folder were not looked at, or when the folder is a link or a
file, 3 when the folder is not there. A line that begins with To look at names a picture that the check cannot
judge: one that the app redraws, one written in the artwork format that says more than the format reads, which
the app reads its own way, or one that is drawn without a word that it holds. It does not turn the exit code.
Exit code of install: 0 when every pack you asked for is installed, and after a dry run; 1 when a write failed,
or the folder is a link or a file; 2 when the command line is wrong; 3 when the folder, the workspace or a pack
of --only is not there, GitHub has no such repository, branch or folder, or the repository holds no pack; 4
when you said no to the packs, nobody could be asked for them, a pack was left out, a view or a rule was not
added after your yes to it, a folder was passed over because its name cannot be shown on one line, a repository
that is one pack has a name that cannot be the id of a pack, or what GitHub sent was not taken; 5 when GitHub
was not reached or answered with an error.
Exit code of list: 0 when packs/ was read, also with no pack in it; 1 when packs/ is a link or a file, or
cannot be listed; 3 when the workspace is not there.
Exit code of remove: 0 when the pack was moved; 1 when the disk refused; 2 when the command line is wrong; 3
when the pack or the workspace is not there; 4 when you said no, nobody could be asked, or a link or a file is
where a folder should be.

Examples
  ${PRODUCT_NAME.command} pack new ./my-pack
  ${PRODUCT_NAME.command} pack check examples/packs/hello
  ${PRODUCT_NAME.command} pack check examples/packs/hello --page > examples/packs/hello/README.md
  ${PRODUCT_NAME.command} pack install ./examples/packs/hello --dir ./diagrams
  ${PRODUCT_NAME.command} pack install ${EXTRA_SHAPES_TYPED}/uml --dir ./diagrams
  ${PRODUCT_NAME.command} pack install ${EXTRA_SHAPES_TYPED}/uml ${EXTRA_SHAPES_TYPED}/bpmn
  ${PRODUCT_NAME.command} pack install ${EXTRA_SHAPES_TYPED} --dir ./diagrams
  ${PRODUCT_NAME.command} pack list --dir ./diagrams
  ${PRODUCT_NAME.command} pack remove hello --dir ./diagrams`

const packCommand: Command = {
  name: NAME,
  group: 'Reference',
  summary: 'packs of shapes: start one in a new folder, check one in a folder, install it, list the packs of a workspace, remove one',
  usage: `${PRODUCT_NAME.command} pack <new|check|install|list|remove> [<folder>|<address>...|<id>] [options]`,
  help: HELP,
  options: { page: { type: 'boolean' }, only: { type: 'string' }, 'dry-run': { type: 'boolean' }, yes: { type: 'boolean' }, replace: { type: 'boolean' } },
  // The verb and the words after it. An install reads up to 13, so that one address over the 12 of one install is answered by the reader of addresses.
  positionals: [1, 14],
  verbs: { at: 0, names: VERBS },
  run,
}

export const packCommands: readonly Command[] = [packCommand]
