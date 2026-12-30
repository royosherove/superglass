import { applyBrand, fontKeptSays, keptOfBrand } from '../look/brand'
import type { Brand, BrandCount, BrandKept } from '../look/brand'
import { BRAND_FORMAT, BRAND_VERSION, picturesLeftSay, readBrand, rulesLeftSays } from '../look/brandRead'
import { READS } from '../look/palette'
import { groundsOfCanvas, groundsOfName, readsOn } from '../look/reads'
import { settingsInside } from '../model/backgroundOf'
import { CANVAS_RUN_WORDS } from '../model/fillRun'
import { liveDiagrams } from '../model/insideEnds'
import { listWords } from '../model/listWords'
import { shapeTest } from '../model/shapeFilter'
import type { ArchDocument, Color, DiagramContent, DocSettings } from '../model/types'
import { count as counted } from '../model/validate'
import { BRAND_STEPS, brandNamed, judgeCounted, SPLIT_THE_BATCH } from './brandsForBatch'
import type { BrandHere, BrandsDoor, BrandsOfBatch } from './brandsForBatch'
import { didYouMean, Fields, show, showWhole } from './fields'
import type { Fail } from './fields'

/**
 * The field "brand" of `setSettings`: how it is read, how the brand is laid on a drawing (../look/brand.ts says
 * what takes it and what stays) and what the answer says of it.
 */

/** Said behind the refusal of a look that is none of the app's. */
export const COLOURS_ARE_A_BRAND = 'Colours of your own are a brand: "brand" in setSettings.'
/** Said behind the refusal of a font that is none of the app's. */
export const FONT_IS_OF_A_BRAND = 'A font of your own is the "font" of a brand ("brand" in setSettings): slides are set in it. For one export alone: export --format pptx --option fontFace=<name>.'

const NONE = 'none'

/**
 * The fields to read a word of the app from: where the word that was sent is none of `words`, and no slip of one,
 * its refusal ends with `road`, the way to one of somebody's own.
 */
export function withRoad(f: Fields, field: string, words: readonly string[], road: string, fail: Fail): Fields {
  const sent = f.peek(field)
  if (typeof sent !== 'string' || sent.trim() === '' || words.includes(sent) || didYouMean(sent, words) !== '') return f
  return new Fields(f.source(), (why) => fail(`${why} ${road}`), f.path(''))
}

/** Said of a name where the drawing is in no workspace that keeps brands: it takes the brand itself. */
const sendTheBrand = (name: string): string =>
  `"brand" ${show(name)} is a name, and no brand is kept by its name here. Send the brand itself as an object: { "format": "${BRAND_FORMAT}", "version": ${BRAND_VERSION}, "name": "...", "shapes": [{ "where": {}, "style": { "fill": "..." } }] }. "${NONE}" takes a brand off.`

/** A brand that an operation asks for. `none`: the one that is on the drawing goes. */
export interface BrandAsked extends Pick<BrandHere, 'left' | 'picturesLeft'> {
  brand: Brand | typeof NONE
  /** Its id, where it is one of the workspace. */
  id?: string
}

/** A brand that was sent, as the words that it is known by in its batch; undefined where it has none, which its reader says. */
function wordsOf(sent: unknown): string | undefined {
  try {
    return JSON.stringify(sent)
  } catch {
    return undefined
  }
}

/** The brand that an operation asks for, by its name in the workspace (`door`) or as the brand itself, or undefined where it says none. Whatever is wrong in it is refused in one answer. */
export function brandAsked(f: Fields, door: BrandsDoor | undefined, batch: BrandsOfBatch, fail: Fail): BrandAsked | undefined {
  const sent = f.peek('brand')
  if (f.isNull('brand') || sent === NONE) return { brand: NONE }
  if (sent === undefined) return undefined
  if (typeof sent === 'string') return door ? { ...brandNamed(sent, door, batch.work, fail), id: sent } : fail(sendTheBrand(sent))
  const words = wordsOf(sent)
  const before = words === undefined ? undefined : batch.sent.get(words)
  if (before) return before
  if (batch.work.left <= 0) return fail(`"brand": ${SPLIT_THE_BATCH}`)
  batch.work.left -= BRAND_STEPS.brand
  const { brand, faults, picturesLeft } = readBrand(sent, judgeCounted(batch.work))
  if (faults.length > 1) return fail(`"brand" has ${faults.length} faults, and nothing was changed: ${faults.join(' ')}`)
  if (faults.length > 0 || !brand) return fail(`"brand": ${faults[0]}`)
  const read = { brand, ...(picturesLeft && { picturesLeft }) }
  if (words !== undefined) batch.sent.set(words, read)
  return read
}

/** The words of a canvas: one of them, sent, is the whole canvas. */
const CANVAS: readonly string[] = ['background', ...Object.values(CANVAS_RUN_WORDS)]

/**
 * A brand without the words of the settings that the operation says itself, so that what is sent beside a brand
 * stands and its colours are read on the canvas that is there. The size of the text on shapes stays: the sizes
 * of the rules are said beside it, and one that was sent is a choice like any other.
 */
function withoutSent<B extends Brand | BrandKept>(brand: B, sent: ReadonlySet<string>): B {
  const gone = CANVAS.some((word) => sent.has(word)) ? new Set([...sent, ...CANVAS]) : sent
  if (!brand.settings || !Object.keys(brand.settings).some((word) => gone.has(word) && word !== 'shapeFontSize')) return brand
  return { ...brand, settings: Object.fromEntries(Object.entries(brand.settings).filter(([word]) => !gone.has(word) || word === 'shapeFontSize')) }
}

export interface BrandLaid {
  /** The drawing with the brand on it, or off it, and what it keeps of the brand in its settings. */
  doc: ArchDocument
  say: string
  /** The look of the start view that the brand asks for, where the drawing has none. */
  start?: NonNullable<Brand['start']>['look']
}

/** Lays a brand on a whole drawing, or takes the one that is on it off. Pure. `sent`: the fields of the operation, already laid. */
export function brandLaid(doc: ArchDocument, { brand, id, left, picturesLeft }: BrandAsked, sent: readonly string[]): BrandLaid {
  const fields = new Set(sent)
  const was = doc.settings.brand
  const turn = applyBrand(doc, brand === NONE ? NONE : withoutSent(brand, fields), was && withoutSent(was, fields))
  const { brand: _was, ...settings } = turn.doc.settings
  if (brand === NONE) return { doc: { ...turn.doc, settings }, say: was ? offSays(was, doc, turn.doc, turn.count) : 'The drawing is in no brand: nothing changed.' }
  const kept = keptOfBrand(brand, id)
  const laid = { ...turn.doc, settings: { ...settings, brand: kept } }
  const same = turn.doc === doc && !turn.start && JSON.stringify(was) === JSON.stringify(kept)
  return { doc: laid, say: [laidSays(brand, id, was, doc, laid, turn.count, same, fields), rulesLeftSays(left), picturesLeftSay(picturesLeft)].filter(Boolean).join(' '), ...(turn.start && { start: turn.start.look }) }
}

/* ------------------------------------------------------------ the answer */

const plural = (count: number, one: string): string => `${counted(count)} ${one}${count === 1 ? '' : 's'}`
const figured = (figures: ReadonlyArray<readonly [number, string]>): string[] => figures.flatMap(([figure, one]) => (figure > 0 ? [plural(figure, one)] : []))
const quoted = (words: readonly string[]): string => listWords(words.map((word) => `"${word}"`))

/** What of a drawing turned, in counts: its canvas and its other settings, the shapes, the connectors and the layers. */
function turned(before: ArchDocument, after: ArchDocument, count: BrandCount): string[] {
  const words = (['gridColor', 'gridStyle', 'connectorFontSize', 'shapeFontSize', 'labelMode', 'shapeTheme'] as const).filter((word) => before.settings[word] !== after.settings[word])
  const canvas = (CANVAS as ReadonlyArray<keyof DocSettings>).some((word) => before.settings[word] !== after.settings[word])
  return [...(canvas ? ['the canvas'] : []), ...words.map((word) => `"${word}"`), ...figured([[count.shapes, 'shape'], [count.connectors, 'connector'], [count.layers, 'layer']])]
}

const inDiagrams = ({ diagrams }: BrandCount): string => (diagrams > 1 ? ` in ${counted(diagrams)} diagrams` : '')

function offSays(was: BrandKept, before: ArchDocument, after: ArchDocument, count: BrandCount): string {
  const parts = turned(before, after, count)
  return `The brand ${showWhole(was.name)} is off: ${parts.length === 0 ? 'nothing stood as it had laid it' : `${listWords(parts)}${inDiagrams(count)} went back to the usual look`}. Undo gives back what stood before the brand.`
}

/** How a shape takes a picture of the brand (./brandPicture.ts). A drawing keeps none of them: one of a brand that came as an object is there for its own batch alone. */
function picturesSay({ pictures }: Brand, id: string | undefined): string {
  const names = Object.keys(pictures ?? {})
  if (names.length === 0) return ''
  const name = names.includes('logo') ? 'logo' : names[0]
  return `Its ${name === 'logo' ? 'logo' : `picture ${show(name)}`} on a shape${id === undefined ? ', in this batch alone' : ''}: { "op": "addShape", "artSvg": "brand:${name}" }.`
}

function laidSays(brand: Brand, id: string | undefined, was: BrandKept | undefined, before: ArchDocument, after: ArchDocument, count: BrandCount, same: boolean, sent: ReadonlySet<string>): string {
  const name = `Brand ${showWhole(brand.name)}`
  const parts = turned(before, after, count)
  const look = after.settings.palette === undefined ? before.settings.palette : undefined
  return [
    same ? `${name} is on the drawing already: nothing changed.` : `${name} is on the drawing: ${parts.length === 0 ? 'nothing that stands changed' : `${listWords(parts)}${inDiagrams(count)} took it`}.`,
    !same && was && was.name !== brand.name ? `It takes the place of ${showWhole(was.name)}.` : '',
    !same && look ? `The look "${look}" is off: "palette": "${look}" lays it over the brand.` : '',
    same ? '' : 'Shapes, connectors and layers that later operations add come in it.',
    ...keptSays(count, sent),
    count.official > 0 ? `${plural(count.official, 'official icon')} ${count.official === 1 ? 'keeps its' : 'keep their'} own colours.` : '',
    unreadSays(brand, after, count),
    brand.font ? fontKeptSays(brand.font) : '',
    picturesSay(brand, id),
  ]
    .filter(Boolean)
    .join(' ')
}

/** What kept a look of its own, each with the operation that changes it. */
function keptSays({ left }: BrandCount, sent: ReadonlySet<string>): string[] {
  const things = left.shapes + left.connectors
  const more = things - left.ids.length
  const settings = left.settings.filter((word) => !sent.has(word))
  return [
    things > 0 ? `${listWords(figured([[left.shapes, 'shape'], [left.connectors, 'connector']]))} ${things === 1 ? 'keeps a look that was chosen for it' : 'keep a look that was chosen for them'}: ${left.ids.join(', ')}${more > 0 ? ` and ${counted(more)} more` : ''}. updateWhere changes it.` : '',
    left.layers > 0 ? `${plural(left.layers, 'layer')} ${left.layers === 1 ? 'keeps its own look' : 'keep their own look'}: updateLayer changes it.` : '',
    settings.length > 0 ? `The drawing keeps its own ${quoted(settings)}: setSettings changes it.` : '',
  ]
}

/** The most pairs of a colour and its ground that an answer names. */
const PAIRS_NAMED = 6

/**
 * The colours of a brand that cannot be read on their ground, in one line: those of the names and connectors
 * that have the automatic ink for it, and those of a rule that says a fill and a colour of words that do not go
 * together, whether or not a shape wears them yet.
 */
function unreadSays(brand: Brand, doc: ArchDocument, count: BrandCount): string {
  const pairs = new Set<string>()
  const judge = (colour: Color | null | undefined, grounds: readonly Color[], least: number): void => {
    if (typeof colour !== 'string' || colour === 'auto') return
    for (const ground of grounds) if (!readsOn(colour, [ground], least)) pairs.add(`${colour} on ${ground}`)
  }
  for (const { style } of brand.shapes ?? []) if (style.fill) judge(style.textColor, [style.fill], READS.words)
  const inks = (brand.shapes ?? []).filter(({ style }) => style.textColor !== undefined)
  for (const { id, content } of liveDiagrams(doc) as Array<{ id: string | null; content: DiagramContent }>) {
    const canvas = groundsOfCanvas(settingsInside(doc.settings, id === null ? undefined : doc.diagrams?.[id]))
    judge(brand.connectors?.color, canvas, READS.line)
    if (count.unread.connectors > 0) for (const { style, sankey } of Object.values(content.edges)) if (style.textColor === undefined && sankey === undefined) judge(brand.connectors?.textColor, style.textBackground === undefined ? canvas : [style.textBackground], READS.words)
    if (count.unread.names === 0) continue
    const rules = inks.map(({ where, style }) => ({ holds: shapeTest(content, where), ink: style.textColor }))
    for (const node of Object.values(content.nodes)) if (node.style.textColor === 'auto') judge(rules.findLast(({ holds }) => holds(node))?.ink, groundsOfName(node, canvas), READS.words)
  }
  if (pairs.size === 0) return ''
  const { names, connectors } = count.unread
  const named = [...pairs].slice(0, PAIRS_NAMED)
  const more = pairs.size - named.length
  const stands = figured([[names, 'name'], [connectors, 'connector']])
  return `Colours of the brand that cannot be read on their ground: ${named.join(', ')}${more > 0 ? ` and ${counted(more)} more` : ''}. What stands there has the automatic ink${stands.length > 0 ? ` (${listWords(stands)})` : ''}.`
}
