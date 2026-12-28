import { formatCount } from '../../factory/words'
import { NAME } from '../../name.mjs'
import { breaksALine, describe, inMarks } from '../format'
import { SET_WAITS } from '../icons/kind'
import { kindOf } from '../kinds'
import { addFromAFile, counted } from './leftSays'
import { AN_ICON_SET, NO_MANIFEST, PACK_FILE, PACK_LIMITS } from './manifest'
import type { PackRow, PackSaid } from './manifest'
import { isDevice, nameLeft, UNWRITABLE } from './packPath'
import { boundedTo, setSaid } from './sentence'

/**
 * The card of a pack: what a person reads of it before they take it. One place for its facts and its words,
 * whoever shows it.
 *
 * Every text of the pack is a stranger's: the card's lines say each in quotation marks that it cannot close,
 * on one line, and the author and the licence as what the pack says of itself, never as what the app knows.
 *
 * Pure: it reads no folder. Whoever read the pack hands what was read.
 */

/** A shape of the pack that was taken: its id, the name its file gives, and its place among the pack's shapes where the file says one. */
export interface CardShape {
  id: string
  name: string
  order?: number
}

/** One thing the card shows as an example of the pack: a shape by its id and name, or a picture by its name. */
export interface CardSample {
  id: string
  name: string
}

/** A view or a rule that a pack brings, as its card says it: what its file says of it, then that it is not added and what it does once it is, in the words of its kind. */
export interface CardMember {
  id: string
  kind: string
  name: string
  says: string
}

export interface PackCard {
  id: string
  name: string
  about: string
  release: string
  /** The pack's own word for who made it; not there where it gives none. */
  author?: string
  license?: string
  use?: string
  together?: string
  /** How many shapes and how many pictures were taken. */
  shapes: number
  icons: number
  /** What its icon set holds, in a sentence; not there where it brings none that was taken. */
  iconSet?: string
  /** What became of the words in the pictures of its icon set, in a sentence; not there where they hold none. */
  iconSetWords?: string
  /** How many of its shapes bring a picture of their own that the app draws. Only a check of a folder opens the pictures and says it; not there where none does. */
  ownPictures?: number
  /** What became of the words in the pictures of its shapes and in its pictures to place, in a sentence. Only a look before an install and a check of a folder open the pictures and say it; not there where they hold none. */
  picturesWords?: string
  samples: CardSample[]
  /** The views and rules in its folder of extensions, as their files were read. Only a check of a folder opens them and says it; not there where the pack does not say that it brings extensions, or has a fault. */
  extensions?: CardMember[]
  /** How many of each there are and what an install does with them, in a sentence. Only a check of a folder says it; not there where none was read. */
  extensionsSaid?: string
  /** What was left out, and why: a sentence each. */
  left: string[]
  /** The pictures that the check cannot judge (the app redraws them or reads them its own way), so that only a look in the app shows what comes of them: a sentence each. Only a check of a folder opens the pictures and says it; not there where it has none. */
  redrawn?: string[]
  /** What a person should know before they trust the card: a sentence each. */
  notes: string[]
  /** Why the pack is not taken: a sentence each; none where it is taken. */
  faults: string[]
}

/** What a pack's small file says beyond its row in a list. */
export type CardWords = Pick<PackSaid, 'author' | 'license' | 'use' | 'together' | 'samples'>

export const CARD_SAYS = {
  dot: 'A folder whose name begins with a dot is not read as a pack.',
  unseen: 'This folder\'s name holds a character that is not seen or that breaks a line, so it is not read as a pack.',
  long: (length: number): string => `This folder's name has ${length} characters; ${PACK_LIMITS.fileName} is the most a pack's folder may have.`,
  device: 'Windows keeps this folder\'s name for a device, so a pack cannot have it.',
  noName: 'This folder has no name of its own, so it cannot be a pack.',
  signs: `This folder's name holds one of ${[...UNWRITABLE].join(' ')}, which not every disk can keep, so a pack cannot have it.`,
  ending: 'This folder\'s name ends in a dot or a blank, which not every disk can keep, so a pack cannot have it.',
  appsName: `${NAME.display} is the app's own name. Give your pack another name.`,
  lookAlike: 'The name or the author has letters that can look like other letters. Check where the pack comes from.',
  noSmallFile: `No ${PACK_FILE} here: read as a folder of pictures.`,
  nothing: 'This pack brings no shape and no picture.',
  extensionFiles: (count: number): string => `This folder holds ${counted(count, 'extension file')} and no pack: ${addFromAFile(count)}`,
  noSuchSample: (count: number): string => `${counted(count, 'id')} under "samples" ${count === 1 ? 'is not a shape' : 'are not shapes'} of this pack.`,
} as const

const ASCII_LETTER_OR_DIGIT = /[a-z0-9]/i
const PAST_ASCII = /[^\p{ASCII}]/u
/** A letter, or a mark that is laid on one; the selector that only picks how an emoji is drawn is no such mark. */
const LETTER_OR_ITS_MARK = /\p{L}|(?!\p{Variation_Selector})\p{M}/u

/**
 * Whether a text holds a letter outside ASCII together with a letter or a digit of ASCII: such a letter can pass
 * for another. A letter with a mark laid on it is such a letter however it is written: the text is asked in its
 * one form (NFC), and a mark that has no form together with its letter counts as a letter itself.
 */
export function looksAlike(text: string): boolean {
  return ASCII_LETTER_OR_DIGIT.test(text) && [...text.normalize('NFC')].some((letter) => PAST_ASCII.test(letter) && LETTER_OR_ITS_MARK.test(letter))
}

/**
 * Why a list of packs has no row for a folder of this name: it begins with a dot, as what a file manager and
 * the app itself lay, or it cannot be said on one line. Null where the folder has a row.
 */
export function passedOver(id: string): string | null {
  if (id.startsWith('.')) return CARD_SAYS.dot
  return breaksALine(id) ? CARD_SAYS.unseen : null
}

/**
 * Why a folder's name alone refuses a pack, whatever the folder holds: the name is too long, or it is one that
 * Windows keeps for a device. Nothing where it does not. A list of packs asks this before it reads a folder.
 */
export function refusedByFolder(id: string): string[] {
  return [...(id.length > PACK_LIMITS.fileName ? [CARD_SAYS.long(id.length)] : []), ...(isDevice(id) ? [CARD_SAYS.device] : [])]
}

/**
 * Why a pack is refused by its names alone, whatever it holds: a list passes its folder's name over, the
 * folder's name alone refuses it (`refusedByFolder`), or the name the pack goes by reads as the app's own.
 * Nothing where it is not. The reader of a pack asks this, so the app and the card say the same.
 */
export function refusedByName(id: string, name: string): string[] {
  const passed = passedOver(id)
  return [
    ...(passed === null ? [] : [passed]),
    ...refusedByFolder(id),
    ...(lettersAlone(name) === NAME.display.toLowerCase() ? [CARD_SAYS.appsName] : []),
  ]
}

/**
 * Why the app writes no pack under this id, where `refusedByName` has no word for it: the folder has no name, or
 * its name holds a sign or has an end under which the app writes no file either (`nameLeft`). Null where it may.
 * A look at a folder before an install asks this of every id; the reader of a pack that stands does not.
 */
export function notWrittenAs(id: string): string | null {
  if (id === '') return CARD_SAYS.noName
  const left = nameLeft(id)
  return left === 'signs' ? CARD_SAYS.signs : left === 'ending' ? CARD_SAYS.ending : null
}

/**
 * A name as its letters and digits alone, in their plain form and in lower case: a mark that nobody sees, a sign
 * between two letters and a letter of a wide or a mathematical form do not make it another name.
 */
export function lettersAlone(name: string): string {
  return name.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')
}

/** The order of a pack's shapes: by the place their files say, then by id. */
export const byOrderThenId = (a: CardShape, b: CardShape): number => (a.order ?? Number.POSITIVE_INFINITY) - (b.order ?? Number.POSITIVE_INFINITY) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)

/**
 * What the card shows of the pack: the shapes its small file names that were taken, in the file's order; with
 * none named, its first shapes by their order and then by id; of a pack with no shape, its first pictures by name.
 */
function samplesOf(named: readonly string[], shapes: readonly CardShape[], icons: readonly string[]): { samples: CardSample[]; unknown: number } {
  const taken = named.map((id) => shapes.find((shape) => shape.id === id)).filter((shape) => shape !== undefined)
  const first = taken.length > 0 ? taken : shapes.length > 0 ? shapes.toSorted(byOrderThenId) : icons.toSorted().map((name) => ({ id: name, name }))
  return { samples: first.slice(0, PACK_LIMITS.samples).map(({ id, name }) => ({ id, name })), unknown: named.length - taken.length }
}

/** The card of a pack that was read: its row of the list, what its small file says beyond the row, and its shapes that were taken. */
export function packCard(row: Pick<PackRow, 'id' | 'name' | 'about' | 'release' | 'icons' | 'iconSet' | 'iconSetWords' | 'left' | 'faults'>, words: CardWords, shapes: readonly CardShape[]): PackCard {
  const { samples, unknown } = samplesOf(words.samples ?? [], shapes, row.icons)
  const { author, license, use, together } = words
  return {
    id: row.id,
    name: row.name,
    about: row.about,
    release: row.release,
    ...(author && { author }),
    ...(license && { license }),
    ...(use && { use }),
    ...(together && { together }),
    shapes: shapes.length,
    icons: row.icons.length,
    ...(row.iconSet && { iconSet: row.iconSet }),
    ...(row.iconSetWords && { iconSetWords: row.iconSetWords }),
    samples,
    left: unknown > 0 && row.faults.length === 0 ? [...row.left, CARD_SAYS.noSuchSample(unknown)] : [...row.left],
    notes: looksAlike(row.name) || looksAlike(author ?? '') ? [CARD_SAYS.lookAlike] : [],
    faults: [...row.faults],
  }
}

const labelled = (label: string, words: string | undefined): string[] => (words ? [`  ${label} ${inMarks(words)}`] : [])

/**
 * The card as lines of plain text, for a terminal: a line a fact, and a fact that the pack does not give has no
 * line. Of a pack with a fault: its faults and what was left out, which may be why it brings nothing.
 */
export function cardLines(card: PackCard): string[] {
  return linesOf(card, false).map(byNumber)
}

/** The card as it stands over the question of an install: the line of an icon set says besides that the set waits to be chosen. */
export function cardLinesToInstall(card: PackCard): string[] {
  return linesOf(card, true).map(byNumber)
}

/**
 * A pack's id as the first line of its card says it: between marks that it cannot close, cut where a card cuts
 * a text, and what a terminal draws as nothing by its number. `under` is a folder of the app's own that is said
 * before the id, inside the marks: so a sentence names the pack's folder as the card over it names the pack.
 */
export function idSaid(id: string, under = ''): string {
  return byNumber(`"${under}${describe(id).slice(1)}`)
}

/**
 * What a card says beside the pack's own facts, each as a line that begins with what it is: what was left out,
 * then what is to be looked at in the app. A mark that a terminal draws as nothing stands by its number.
 */
export function asideLines({ left, redrawn = [] }: Pick<PackCard, 'left' | 'redrawn'>): string[] {
  return [...left.map((sentence) => `Left out: ${sentence}`), ...redrawn.map((sentence) => `To look at: ${sentence}`)].map(byNumber)
}

/**
 * The line of a member: the word of its kind, its name in quotation marks that it cannot close, its id, and
 * what the card says of it. On one line, as long as a sentence of a pack may be, and what a terminal draws as nothing by
 * its number: the one maker, whoever shows a member.
 */
export function memberLine({ id, kind, name, says }: CardMember): string {
  return byNumber(boundedTo(`${kindOf(kind)?.name ?? kind} ${inMarks(name)} (${id}): ${says}`, PACK_LIMITS.sentence))
}

/** A line with each mark that is drawn as nothing written by its number: the one writer, for a card and for every sentence that says a name of a stranger's file. */
export const byNumber = (line: string): string => line.replace(DRAWN_AS_NOTHING, (mark) => `\\u${mark.charCodeAt(0).toString(16).padStart(4, '0')}`)

/**
 * The two joiners, the blank of braille and the selector of an emoji, each by its number: a command line lets
 * them through, a terminal draws them as nothing or as a blank, and on a card a name must be what it looks like.
 */
const DRAWN_AS_NOTHING = /\u200c|\u200d|\u2800|\ufe0f/g

/** "Brings 2 shapes and 3 pictures.", and with an icon set "Brings 2 shapes, 3 pictures and an icon set.". */
function bringsLine(card: PackCard): string {
  const pictures = card.ownPictures ? [`${formatCount(card.ownPictures)} with ${card.ownPictures === 1 ? 'its' : 'their'} own picture`, counted(card.icons, 'more picture')] : [counted(card.icons, 'picture')]
  const shapes = counted(card.shapes, 'shape')
  if (card.iconSet) return `Brings ${[shapes, ...pictures].join(', ')} and ${AN_ICON_SET}.`
  return `Brings ${shapes}${card.ownPictures ? `, ${pictures.join(', and ')}` : ` and ${pictures[0]}`}.`
}

function linesOf(card: PackCard, toInstall: boolean): string[] {
  const head = `${idSaid(card.id)}: ${inMarks(card.name)}${card.release ? `, release ${describe(card.release)}` : ''}`
  const asides = asideLines(card).map((line) => `  ${line}`)
  if (card.faults.length > 0) return [head, ...card.faults.map((fault) => `  Fault: ${fault}`), ...asides]
  return [
    head,
    // Of a folder with no small file the reader's row has the app's own words where a pack's would stand: they are said as the app's.
    ...(card.about === NO_MANIFEST ? [`  ${CARD_SAYS.noSmallFile}`] : labelled('About:', card.about)),
    ...(card.author ? [`  Says its author is ${inMarks(card.author)}.`] : []),
    ...(card.license ? [`  Says its license is ${inMarks(card.license)}.`] : []),
    ...labelled('When to use it:', card.use),
    ...labelled('How its shapes go together:', card.together),
    `  ${bringsLine(card)}`,
    ...(card.picturesWords ? [`  Words in pictures: ${card.picturesWords}`] : []),
    ...(card.iconSet ? [`  Icon set: ${setSaid(card.iconSet, card.iconSetWords)}${toInstall ? ` ${SET_WAITS}` : ''}`] : []),
    ...(card.samples.length > 0 ? [`  Samples: ${card.samples.map((sample) => describe(sample.name)).join(', ')}.`] : []),
    ...card.notes.map((note) => `  ${note}`),
    ...(card.extensions ?? []).map((member) => `  ${memberLine(member)}`),
    ...(card.extensionsSaid ? [`  Views and rules: ${card.extensionsSaid}`] : []),
    ...asides,
  ]
}
