import type { ArchDocument, CameraPose, ID } from '../model/types'
import { CLEAREST, said as nameSaid } from './clearestView'
import type { ClearestView } from './clearestView'
import { timesOfStage } from './fittedScale'
import type { FittedPicture } from './fittedScale'
import { NAME_FLOOR, READ_FROM, smallWords, tooSmall } from './pictureNames'
import type { SmallName } from './pictureNames'

/** THE NAMES OF SHAPES THAT A PICTURE DRAWS TOO SMALL TO READ, said with the picture and in the notes of the check. */

export interface NamesPictured extends FittedPicture {
  /** The largest side that a picture may be asked with. */
  most: number
  /** The options that take the picture in parts, as whoever hands the sentence on names them. */
  parts?: string
}

/** The options that take a picture in parts, in the words of whoever hands the sentence on. */
const inParts = ({ parts }: Pick<NamesPictured, 'parts'>): string => `(${parts ?? '"shapes" or "layer"'})`

/** What makes letters large enough that would have to be so many times as large: a larger picture, or parts of the drawing where none is large enough. */
export function largerOrInParts(grow: number, picture: Pick<NamesPictured, 'width' | 'height' | 'most' | 'parts'>, what = 'them'): string {
  const [wide, high] = [picture.width, picture.height].map((side) => Math.ceil((side * grow) / 100) * 100)
  return Math.max(wide, high) <= picture.most ? `a picture of ${wide} x ${high} px makes ${what} ${NAME_FLOOR} px.` : `take the picture in parts ${inParts(picture)}.`
}

/** The end of a sentence on small letters in a picture from a low camera: no size of picture is promised, since shapes stand before what lies behind them at any size. */
export const LARGER_HIDES_TOO = `, and from so low a view shapes may hide them in a larger one too: take it with the camera "${CLEAREST}" or in the flat view.`

/** The small names of a picture as they were looked at on its stage, and the camera that looked. */
export interface NamesTaken {
  small: readonly SmallName[]
  pose: CameraPose | null
  /** Looks for the clearest view of the same drawing. Asked only where a shape stands before one of these names; left out where that would take too long, as in a check. */
  clearest?: () => ClearestView | null
}

/** How high the letters of a name are in the file, in pixels, as the page drew it, and whether a plate shows it. */
export interface NameDrawnHigh {
  id: ID
  high: number
  onPlate: boolean
}

/** The names of a picture as the page that drew it says them; null for what is no such list, as from a page of an older build. */
export function namesDrawn(said: unknown): NameDrawnHigh[] | null {
  const isName = (one: unknown): one is NameDrawnHigh => {
    const { id, high, onPlate } = (one ?? {}) as Partial<Record<keyof NameDrawnHigh, unknown>>
    return typeof id === 'string' && typeof high === 'number' && Number.isFinite(high) && high > 0 && typeof onPlate === 'boolean'
  }
  return Array.isArray(said) && said.every(isName) ? said : null
}

/** Those of the names that no plate of the page shows: what was reckoned small, and stands large beside its shape after all, is not told. */
export function withoutPlated(taken: NamesTaken, drawn: readonly NameDrawnHigh[]): NamesTaken {
  const plated = new Set(drawn.filter(({ onPlate }) => onPlate).map(({ id }) => id))
  return { ...taken, small: taken.small.filter(({ node }) => !plated.has(node.id)) }
}

/**
 * What is said of the names of a picture as its page drew them, flat or in 3D: one sentence with how many are too small to
 * read, and the size at which those that the page draws again are as high as it draws them there. Null where all of them
 * can be read, and where those that are small lie without such a plate beside others that can be read: they are told by
 * name (`smallNamesSaid`, and `flatNamesSaid` for a flat picture). `end`: given where nothing tells those by name and no size of picture is known to cure them, as
 * from a low camera, where shapes may stand before them. They are then counted too, and the sentence ends so where none is drawn again.
 */
export function namesDrawnSmallSaid(drawn: readonly NameDrawnHigh[], picture: NamesPictured, end?: string): string | null {
  const small = drawn.filter(({ high }) => high < READ_FROM)
  const again = small.filter(({ onPlate }) => onPlate)
  const every = small.length === drawn.length
  if (small.length === 0 || (!every && again.length === 0 && end === undefined)) return null
  const least = (again.length > 0 ? again : small).reduce((all, { high }) => Math.min(all, high), Infinity)
  const said = tooSmallOf(small, drawn.length, least)
  if (end !== undefined && again.length === 0) return `${said}${end}`
  const cured = (end === undefined ? small.filter(({ high }) => high >= least) : again).length
  const what = cured === small.length ? (cured === 1 ? 'it' : 'them') : `${cured} of them`
  return `${said}: ${largerOrInParts(NAME_FLOOR / least, picture, what)}`
}

/** How many of the names of a picture are too small to read, and how high the lowest of them is. */
function tooSmallOf(small: readonly NameDrawnHigh[], all: number, least: number): string {
  const one = small.length === 1
  const of = small.length < all ? `${small.length} of the ${all} shapes` : one ? '1 shape' : `all ${all} shapes`
  return `The ${one ? 'name' : 'names'} of ${of} ${one ? 'is' : 'are'} too small to read in this picture (about ${Math.max(1, Math.floor(least))} px high)`
}

/** How many names of shapes are said by name. */
const NAMED = 3

/** The first of these names, and how many there are beside them. */
const firstOf = (names: readonly string[]): string => `${names.slice(0, NAMED).join(', ')}${names.length > NAMED ? ` and ${names.length - NAMED} more` : ''}`

/**
 * What is said of the names of a flat picture as its page drew them, where others can be read: those that are too small
 * and that no plate shows, how many, the first of them, and the way to take the picture in parts. Where a plate shows each
 * small name: how many stand so beside their shapes. Null where every name is read where it lies. `labelOf`: the label of a shape.
 */
export function flatNamesSaid(drawn: readonly NameDrawnHigh[], picture: Pick<NamesPictured, 'parts'>, labelOf: (id: ID) => string): string | null {
  const firstNamed = (names: readonly NameDrawnHigh[]): string => firstOf(names.map(({ id }) => nameSaid(labelOf(id), id)))
  const small = drawn.filter(({ high, onPlate }) => high < READ_FROM && !onPlate)
  if (small.length > 0) return `${tooSmallOf(small, drawn.length, Math.min(...small.map(({ high }) => high)))}: ${firstNamed(small)}. Take the picture in parts ${inParts(picture)}.`
  const again = drawn.filter(({ onPlate }) => onPlate)
  return again.length === 0 ? null : `In this picture ${smallWords(again.length)} Among them: ${firstNamed(again)}. Take the picture in parts ${inParts(picture)} or shorten the names.`
}

/** What shows a name that a shape stands before in part. No camera is said to show them that does not show each in a picture of this size. */
function cutCured(view: ArchDocument, cut: readonly SmallName[], { clearest }: NamesTaken, picture: NamesPictured): string {
  const [it, all] = cut.length === 1 ? ['it', 'it'] : ['them', 'them all']
  if (!clearest) return `More room between the shapes may show ${it}; a picture says whether the camera "${CLEAREST}" does.`
  const better = clearest()
  const times = better ? timesOfStage(view, picture, better.pose) : null
  if (better && times !== null) {
    const unread = new Set([...better.unseen, ...better.small.filter((name) => name.cutBy || name.high * times < READ_FROM).map(({ node }) => node.id)])
    if (cut.every(({ node }) => !unread.has(node.id))) return `The camera "${CLEAREST}" shows ${it} whole.`
  }
  return `No camera that was tried shows ${all}: more room between the shapes may.`
}

/**
 * What is said of the names of shapes that a 3D picture draws too small to read, with no plate that shows them:
 * how many, the first three, how high they are and what makes them large enough. A larger picture is named for those
 * alone that can be read in it: a name that a shape stands before in part is as much hidden there, and is said so, in a
 * larger picture too. Null where there is none, and where it is not known how large the picture draws them. `of`: a
 * name as the sentence has it.
 */
export function smallNamesSaid(view: ArchDocument, taken: NamesTaken, picture: NamesPictured, where = 'in this picture', of: (name: SmallName) => string = ({ node }) => nameSaid(node.label, node.id)): { message: string; names: SmallName[] } | null {
  const times = taken.small.length > 0 && taken.pose ? timesOfStage(view, picture, taken.pose) : null
  if (times === null) return null
  const small = tooSmall(taken.small, times)
  const cut = taken.small.filter(({ cutBy }) => cutBy)
  const listed = (names: readonly SmallName[]): string => firstOf(names.map(of))
  const count = (names: readonly SmallName[]): string => (names.length === 1 ? 'The name of 1 shape is' : `The names of ${names.length} shapes are`)
  if (small.length === 0) {
    return cut.length === 0 ? null : { message: `${count(cut)} partly hidden ${where} by the shapes before them: ${listed(cut)}. ${cutCured(view, cut, taken, picture)}`, names: cut }
  }
  const least = (names: readonly SmallName[]): number => names.reduce((all, { high }) => Math.min(all, high * times), Infinity)
  const whole = small.filter(({ cutBy }) => !cutBy)
  const cures = [
    ...(whole.length > 0 ? [`${sentence(largerOrInParts(NAME_FLOOR / least(whole), picture, cut.length > 0 ? `${whole.length} of them` : 'them'))}`] : []),
    ...(cut.length > 0 ? [`A shape stands before a part of ${whole.length > 0 ? listed(cut) : cut.length === 1 ? 'it' : 'each'}, in a larger picture too. ${cutCured(view, cut, taken, picture)}`] : []),
  ]
  return { message: `${count(small)} too small to read ${where} (about ${Math.max(1, Math.round(least(small)))} px high): ${listed(small)}. ${cures.join(' ')}`, names: [...new Set([...small, ...cut])] }
}

const sentence = (words: string): string => `${words[0].toUpperCase()}${words.slice(1)}`
