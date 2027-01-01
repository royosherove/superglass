import { visibleNodes } from '../model/layers'
import type { ArchDocument, CameraPose, ID } from '../model/types'
import { CLEAREST, said as nameSaid } from './clearestView'
import type { ClearestView } from './clearestView'
import { timesOfStage } from './fittedScale'
import type { FittedPicture } from './fittedScale'
import { NAME_FLOOR, PICTURE_MOST, PICTURE_SIZE, READ_FROM, smallNamesIn, tooSmall } from './pictureNames'
import type { SmallName } from './pictureNames'

/** THE NAMES OF SHAPES THAT A PICTURE DRAWS TOO SMALL TO READ, said with the picture and in the notes of the check. */

export interface NamesPictured extends FittedPicture {
  /** The largest side that a picture may be asked with. */
  most: number
  /** The options that take the picture in parts, as whoever hands the sentence on names them. */
  parts?: string
  /** The words of its connectors that are too small to read too: one step is named for both where one makes both readable. */
  words?: WordsPictured | null
}

/** The words of connectors that a picture draws too small to read. */
export interface WordsPictured {
  count: number
  /** So many times as large the smallest of them are as high as a name that is drawn again. */
  grow: number
  /** One sentence on them, with `step` or a step of their own. */
  said: (step?: string) => string
  /** The titles of zones and the names of layers that cannot be read are among them (`withTitles`): how a sentence on names of shapes goes on with them all, and what a step for some of those names makes readable besides. */
  titled?: { too: string; besides: readonly string[] }
}

/** The options that take a picture in parts, where whoever hands the sentence on names no others. */
export const SHAPES_OR_LAYER = '"shapes" or "layer"'
/** The same for a picture that shows one layer alone: that layer is no smaller part of it. */
export const SHAPES_IN_TURN = '"shapes", some at a time'

/** The options that take a picture of this drawing in parts. A layer with nothing on it takes room in a 3D picture, and none in a flat one. */
function partsIn(view: ArchDocument, flat: boolean): string {
  const layers = flat ? new Set(visibleNodes(view).map(({ layerId }) => layerId)).size : view.layers.filter(({ visible }) => visible).length
  return layers > 1 ? SHAPES_OR_LAYER : SHAPES_IN_TURN
}

/** The options that take a picture in parts, in the words of whoever hands the sentence on. */
export const inParts = ({ parts = SHAPES_OR_LAYER }: Pick<NamesPictured, 'parts'>): string => `(${parts})`

type Sized = Pick<NamesPictured, 'width' | 'height' | 'most' | 'parts'>

/** The size of a picture that is so many times as large; null where none may be asked that is. */
export function largerSize(grow: number, { width, height, most }: Sized): string | null {
  const [wide, high] = [width, height].map((side) => Math.ceil((side * grow) / 100) * 100)
  return Math.max(wide, high) <= most ? `${wide} x ${high} px` : null
}

/** What makes letters large enough that would have to be so many times as large: a larger picture, or parts of the drawing where none is large enough. */
function largerOrInParts(grow: number, picture: Sized, what = 'them'): string {
  const size = largerSize(grow, picture)
  return size ? `a picture of ${size} makes ${what} ${NAME_FLOOR} px.` : inPartsTaken(picture)
}
export const inPartsTaken = (picture: Sized): string => `take the picture in parts ${inParts(picture)}.`

/**
 * So many times as large names and words can both be read: as the names need it, else as the words do to be as high as a
 * name that is drawn again, else just as high as can be read. Undefined where no picture may be asked that is.
 */
export function sizeForBoth(grow: number, words: Pick<WordsPictured, 'grow'> | null, picture: Sized): number | undefined {
  const read = words ? (words.grow * READ_FROM) / NAME_FLOOR : 0
  return [grow, words?.grow ?? grow, read].find((times) => times >= grow && times >= read && largerSize(times, picture) !== null)
}

/**
 * The larger picture for letters that would have to be so many times as large: one that makes them as high as a name that
 * is drawn again (`as`) or, where that one is past the largest, one in which they can just be read. Null where neither may be asked.
 */
export function sizeToRead(grow: number, picture: Sized, what = 'them', as = `${NAME_FLOOR} px`): string | null {
  const times = sizeForBoth(0, { grow }, picture)
  return times === undefined ? null : `a picture of ${largerSize(times, picture)} makes ${what} ${times < grow ? 'readable' : as}.`
}

const wordsOf = ({ count }: Pick<WordsPictured, 'count'>): string => `the words of ${count === 1 ? '1 connector' : `${count} connectors`}`
const wordsToo = (words: WordsPictured): string => words.titled?.too ?? `so are ${wordsOf(words)}`
/** These in a row, the last behind an "and". */
const inARow = (parts: readonly string[]): string => (parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : parts.join(''))

/**
 * The step for names that would have to be so many times as large, and for the words that are small beside them: the
 * size that the names need where the words can be read in it too, else the size that the words need, and parts where the
 * names need those, or titles among the words (`titled`) do. `and`: the words, where the step is for both; `rest`: what is
 * said of them behind it, where it is not.
 */
function oneStep(grow: number, picture: NamesPictured, what = 'them'): { and?: string; step: string; rest: string } {
  const { words } = picture
  if (!words) return { step: largerOrInParts(grow, picture, what), rest: '' }
  const and = wordsToo(words)
  const both = sizeForBoth(grow, words, picture)
  if (both !== undefined) return { and, step: `a picture of ${largerSize(both, picture)} makes ${what.endsWith('of them') ? inARow([what, ...(words.titled?.besides ?? ['the words'])]) : words.titled ? 'them all' : 'both'} readable.`, rest: '' }
  if (words.titled || largerSize(grow, picture) === null) return { and, step: inPartsTaken(picture), rest: '' }
  return { step: largerOrInParts(grow, picture, what), rest: ` ${words.said()}` }
}

/** The sizes that a picture may be asked with are tried in steps of so many pixels. */
const SIZE_STEP = 100

/**
 * The step for the names on shapes, `count` of them, that a flat picture of the whole diagram at the usual size draws too
 * small, in the words that stand under a picture. They are looked for anew in larger pictures, half of the sizes left out
 * with each, until the least is found that has none of them. `room`: each of them is known to find room beside its shape.
 * One that finds none keeps the height that it has on its shape, in a larger picture too: then the picture is taken in parts.
 */
export function smallNamesStep(view: ArchDocument, count: number, room: boolean): string {
  const picture = { ...PICTURE_SIZE, most: PICTURE_MOST, parts: partsIn(view, true) }
  const grown = (steps: number): number => 1 + (steps * SIZE_STEP) / PICTURE_SIZE.width
  const clear = (steps: number): boolean => smallNamesIn(view, { width: PICTURE_SIZE.width * grown(steps), height: PICTURE_SIZE.height * grown(steps) }).length === 0
  let [small, large] = [0, Math.floor((PICTURE_MOST - PICTURE_SIZE.width) / SIZE_STEP)]
  if (!room || !clear(large)) return sentence(inPartsTaken(picture))
  while (large - small > 1) {
    const middle = Math.floor((small + large) / 2)
    if (clear(middle)) large = middle
    else small = middle
  }
  return sentence(largerOrInParts(grown(large), picture, count === 1 ? 'it' : 'them'))
}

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
 * name (`smallNamesSaid`, and `flatNamesSaid` for a flat picture).
 * `low`: the picture is from a low camera, where nothing tells those by name: they are counted too, and a size is for all of them. Its
 * `step` is what to do in place of a larger picture, where shapes stand before others.
 * The words of `picture` are told with the names, or behind them.
 */
export function namesDrawnSmallSaid(drawn: readonly NameDrawnHigh[], picture: NamesPictured, low?: { step?: string }): string | null {
  const small = drawn.filter(({ high }) => high < READ_FROM)
  const again = small.filter(({ onPlate }) => onPlate)
  const every = small.length === drawn.length
  if (small.length === 0 || (!every && again.length === 0 && !low)) return null
  const least = (again.length > 0 && !low ? again : small).reduce((all, { high }) => Math.min(all, high), Infinity)
  const said = tooSmallOf(small, drawn.length, least)
  if (low?.step !== undefined) return `${said}${picture.words ? `, and ${wordsToo(picture.words)}` : ''}: ${low.step}`
  const cured = small.filter(({ high }) => high >= least).length
  const what = cured === small.length ? (cured === 1 ? 'it' : 'them') : `${cured} of them`
  const { and, step, rest } = oneStep(NAME_FLOOR / least, picture, what)
  return `${said}${and ? `, and ${and}` : ''}: ${step}${rest}`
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
 * and that no plate shows, how many, the first of them, and the way to take the picture in parts. Null where every name is
 * read where it lies or on a plate beside its shape. `labelOf`: the label of a shape.
 */
export function flatNamesSaid(drawn: readonly NameDrawnHigh[], picture: Pick<NamesPictured, 'parts' | 'words'>, labelOf: (id: ID) => string): string | null {
  const small = drawn.filter(({ high, onPlate }) => high < READ_FROM && !onPlate)
  if (small.length === 0) return null
  const named = firstOf(small.map(({ id }) => nameSaid(labelOf(id), id)))
  return `${tooSmallOf(small, drawn.length, Math.min(...small.map(({ high }) => high)))}: ${named}. ${picture.words ? `${sentence(wordsToo(picture.words))}. ` : ''}Take the picture in parts ${inParts(picture)}.`
}

/** How high the letters of a layer's name are in the file of a 3D picture, in pixels, as the page drew it: 0 where the picture leaves that name out. */
export interface LayerNameDrawn {
  id: ID
  high: number
}

/** The names of the layers of a picture as the page that drew it says them; none for what is no such list, as from a page of an older build. */
export function layerNamesDrawnHigh(said: unknown): LayerNameDrawn[] {
  const isName = (one: unknown): one is LayerNameDrawn => {
    const { id, high } = (one ?? {}) as Partial<Record<keyof LayerNameDrawn, unknown>>
    return typeof id === 'string' && typeof high === 'number' && Number.isFinite(high) && high >= 0
  }
  return Array.isArray(said) && said.every(isName) ? said : []
}

/**
 * The words of connectors that are too small to read in a 3D picture, with the titles of zones and the names of layers
 * that nobody can read in it, for they are drawn too small or left out: one step is named for them all. `names`: the names of
 * shapes, among them the zones, as the page drew them. A name that is left out is asked of parts of the drawing. Only the
 * words where there is no such title or name.
 */
export function withTitles(view: ArchDocument, { names, layers }: { names: readonly NameDrawnHigh[]; layers: readonly LayerNameDrawn[] }, words: WordsPictured | null, picture: Sized): WordsPictured | null {
  const zones = names.flatMap(({ id, high, onPlate }) => (view.nodes[id]?.kind === 'zone' && !onPlate && high < READ_FROM ? [{ high, name: nameSaid(view.nodes[id].label, id) }] : []))
  const sheets = layers.flatMap(({ id, high }) => (high < READ_FROM ? [{ high, name: nameSaid(view.layers.find((layer) => layer.id === id)?.name ?? '', id) }] : []))
  const all = [...zones, ...sheets]
  if (all.length === 0) return words
  const kinds = [
    { found: zones, counted: zones.length === 1 ? 'the title of 1 zone' : `the titles of ${zones.length} zones`, besides: 'the titles' },
    { found: sheets, counted: sheets.length === 1 ? 'the name of 1 layer' : `the names of ${sheets.length} layers`, besides: 'the names of layers' },
  ].filter(({ found }) => found.length > 0)
  const listed = (found: typeof all): string => firstOf(found.map(({ name }) => name))
  const grow = Math.max(words?.grow ?? 0, ...all.map(({ high }) => NAME_FLOOR / high))
  const own = (words ? sizeToRead(grow, picture, 'them all', 'readable') : sizeToRead(grow, picture, all.length === 1 ? 'it' : 'them')) ?? inPartsTaken(picture)
  return {
    count: words?.count ?? 0,
    grow,
    said: (step = own) => `${sentence(inARow(kinds.map(({ counted }) => counted)))} cannot be read in this picture: ${listed(all)}.${words ? ` Nor can ${wordsOf(words)}.` : ''} ${sentence(step)}`,
    titled: {
      too: `${inARow([...kinds.map(({ counted, found }) => `${counted} (${listed(found)})`), ...(words ? [wordsOf(words)] : [])])} cannot be read either`,
      besides: [...kinds.map(({ besides }) => besides), ...(words ? ['the words'] : [])],
    },
  }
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
 * larger picture too. The words of `picture` are told with them, or behind them. Null where there is none, and where it is not known how large the picture draws them. `of`: a
 * name as the sentence has it.
 */
export function smallNamesSaid(view: ArchDocument, taken: NamesTaken, { parts = partsIn(view, false), ...sized }: NamesPictured, where = 'in this picture', of: (name: SmallName) => string = ({ node }) => nameSaid(node.label, node.id)): { message: string; names: SmallName[] } | null {
  const picture = { parts, ...sized }
  const times = taken.small.length > 0 && taken.pose ? timesOfStage(view, picture, taken.pose) : null
  if (times === null) return null
  const small = tooSmall(taken.small, times)
  const cut = taken.small.filter(({ cutBy }) => cutBy)
  const listed = (names: readonly SmallName[]): string => firstOf(names.map(of))
  const count = (names: readonly SmallName[]): string => (names.length === 1 ? 'The name of 1 shape is' : `The names of ${names.length} shapes are`)
  if (small.length === 0) {
    return cut.length === 0 ? null : { message: `${count(cut)} partly hidden ${where} by the shapes before them: ${listed(cut)}. ${cutCured(view, cut, taken, picture)}${picture.words ? ` ${picture.words.said()}` : ''}`, names: cut }
  }
  const least = (names: readonly SmallName[]): number => names.reduce((all, { high }) => Math.min(all, high * times), Infinity)
  const whole = small.filter(({ cutBy }) => !cutBy)
  const { and, step, rest } = whole.length > 0 ? oneStep(NAME_FLOOR / least(whole), picture, cut.length > 0 ? `${whole.length} of them` : 'them') : { and: undefined, step: '', rest: picture.words ? ` ${picture.words.said()}` : '' }
  const cures = [
    ...(and ? [`${sentence(and)}.`] : []),
    ...(step ? [sentence(step)] : []),
    ...(cut.length > 0 ? [`A shape stands before a part of ${whole.length > 0 ? listed(cut) : cut.length === 1 ? 'it' : 'each'}, in a larger picture too. ${cutCured(view, cut, taken, picture)}`] : []),
  ]
  return { message: `${count(small)} too small to read ${where} (about ${Math.max(1, Math.floor(least(small)))} px high): ${listed(small)}. ${cures.join(' ')}${rest}`, names: [...new Set([...small, ...cut])] }
}

const sentence = (words: string): string => `${words[0].toUpperCase()}${words.slice(1)}`
