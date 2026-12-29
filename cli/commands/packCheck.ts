import { lstatSync } from 'node:fs'
import path from 'node:path'
import { cardOf, countedAtPack, lookAtPack } from '../../server/packInstall/look'
import type { PictureNotWritten } from '../../server/packInstall/look'
import { extensionFilesHeld, extensionFilesUnsaid, extensionsHeld, membersOfPack, misplacedAside } from '../../server/packInstall/packMembers'
import type { ExtensionsHeld, MembersOfPack } from '../../server/packInstall/packMembers'
import { roomTogether } from '../../server/packInstall/roomTogether'
import type { PackWeighed } from '../../server/packInstall/roomTogether'
import { bytesToWrite, tooLargeAlone } from '../../server/packInstall/write'
import { KIND_FOLDERS, pageOf, picturesNotDrawn, readPack, readStanding, standingIn } from '../../server/packs'
import type { NotDrawn, ReadPack } from '../../server/packs'
import { copiedPackPage } from '../../src/api/copiedPackPage'
import { listingOf } from '../../src/api/extensions'
import { capProblems } from '../../src/extend/format'
import { askedAtInstall } from '../../src/extend/packs/addsSaid'
import { asideLines, cardLines, memberLine } from '../../src/extend/packs/card'
import type { PackCard } from '../../src/extend/packs/card'
import { counted, foldersPassedSaid, LEFT_SAYS, MEMBER_LEFT } from '../../src/extend/packs/leftSays'
import { PACK_LIMITS } from '../../src/extend/packs/manifest'
import { cardMember } from '../../src/extend/packs/memberOnCard'
import type { PackMember } from '../../src/extend/packs/packExtensions'
import { PLAN_SAYS, planMembers } from '../../src/extend/packs/planMembers'
import { eachReadOnce } from '../../src/extend/packs/pictureReadOnce'
import { formatCount } from '../../src/factory/words'
import { fileEndWritten } from '../../src/model/fileEnds'
import { NAME as PRODUCT_NAME } from '../../src/name.mjs'
import type { Parsed } from '../args'
import type { Context, Outcome } from '../command'
import { CliError, EXIT } from '../errors'
import { folderTyped } from './packTyped'

/**
 * `superglass pack check <folder>`: the card of a pack that lies in a folder of this computer, and whether
 * the app takes it; with `--page`, the pack's page in place of the card. A look: nothing is written, no program
 * is started and no network is asked.
 */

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

export function check(ctx: Context, args: Parsed, typed: string): Outcome {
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
