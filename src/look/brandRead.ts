import type { SvgWork } from '../art/readSvg'
import { isShapeTheme, shapeThemes } from '../art/registry'
import { didYouMean, Fields, isRecord, LONGEST_ID, show } from '../api/fields'
import type { Fail, Roads } from '../api/fields'
import { conceptOf } from '../api/conceptNamed'
import { readShapeFilter } from '../api/filterRead'
import { FONT_CUTS, readCut } from '../files/fontCut'
import { DASHES, GRID_STYLES, LABEL_MODES } from '../model/choices'
import { BACKGROUNDS, LINE_COLORS, PALETTE } from '../model/defaults'
import type { Swatch } from '../model/defaults'
import { CANVAS_RUN_WORDS, FILL_DIRECTIONS, FILL_RUN_WORDS } from '../model/fillRun'
import { SHEET_TINT_BOUNDS, sheetGlowTooFaint } from '../model/layerSheet'
import { MOVIE_VIEWPOINTS } from '../model/movie'
import type { ShapeFilter } from '../model/shapeFilter'
import { TEXT_SIZE_BOUNDS } from '../model/textSize'
import type { Color, NodeStyle } from '../model/types'
import { ZONE_STRENGTH_BOUNDS } from '../model/zoneStrengths'
import { TECH } from '../name.mjs'
import { isCopiedShapeId } from '../packs/id'
import { canvasOfBrand, keptOfBrand } from './brand'
import type { Brand, BrandConnectors, BrandFont, BrandKept, BrandLayers, BrandRule, BrandSettings, BrandStyle } from './brand'
import { readCorner, readFont, readFrame, readGlow, readIconMode, readLabelMode, readRadius, readTitleAs } from './fields'
import { GLOW_BOUNDS } from './glow'
import { READS } from './palette'
import { readsOn } from './reads'

/**
 * Reading a brand (./brand.ts) that somebody wrote: a file of a workspace, an object in an operation, or the copy
 * that a drawing keeps. Its size and every count are held before anything in it is read, its keys are asked as its
 * own alone, and a word of a style is read by the reader that an operation has for it (./fields.ts), so a brand
 * takes what `updateShape` takes and refuses the rest in the same sentence.
 *
 * What is wrong is told together, each with its place, and does not stand in the brand that is answered. So a
 * door that takes a brand from outside refuses it where `faults` holds anything, and the reader of a drawing
 * keeps the rest and says one warning.
 *
 * In the brand that is answered each colour is written as # and digits and each word that takes something off as
 * null; read once more it is the same.
 */

/**
 * The most that a brand holds. The bytes are those of the whole text, its pictures too. `work`: the steps that its
 * pictures may draw together while they are judged, as many as one picture alone; one begins while some are left.
 */
export const BRAND_LIMITS = { bytes: 64 * 1024, colours: 60, rules: 100, values: 20, pictures: 8, name: 80, faults: 20, work: 1_000_000 } as const

/** The mark by which a file says that it is a brand. */
export const BRAND_FORMAT = `${TECH.fileMark.written}-brand`
export const BRAND_VERSION = 1

/** Every mark that is read, today's word first. */
const FORMATS_READ: readonly string[] = TECH.fileMark.read.map((word: string) => `${word}-brand`)

/** Who judges a picture of a brand: `judgeSentArtwork` of ../api/sentArtwork.ts, handed in by a door that takes brands. `work`: what is left for the pictures of this brand. */
export type JudgePicture = (svg: string, work: SvgWork) => { artSvg: string; warnings: string[] } | { refusal: string }

export interface BrandRead {
  /** What could be read; absent where it is no brand at all, or where so much is wrong that the reading ended. */
  brand?: Brand
  /** What is wrong, a sentence each. */
  faults: string[]
  /** What is laid otherwise than it is written, a sentence each. */
  warnings: string[]
  /** The rules that ask for a shape that this copy of the app does not have, where such a rule is left out and is no fault (`readBrandKept`). */
  left?: RuleLeft[]
  /** The names of the pictures that were left out, where the ones before them drew all that the pictures of a brand may. */
  picturesLeft?: string[]
}

/** A rule that was left out, by its place among the rules, the first being 1, and the concept that the catalogue here lacks. */
export interface RuleLeft {
  rule: number
  concept: string
}

/** The most rules that were left out that a sentence names. */
const LEFT_NAMED = 6

/** What is said of rules that were left out; nothing where none was. */
export function rulesLeftSays(left: readonly RuleLeft[] = []): string {
  if (left.length === 0) return ''
  const named = left.slice(0, LEFT_NAMED).map(({ rule, concept }) => `rule ${rule} (${show(concept)})`)
  const more = left.length - named.length
  return `${left.length === 1 ? '1 rule of the brand is' : `${left.length} rules of the brand are`} left out, for this copy has no such shape: ${named.join(', ')}${more > 0 ? ` and ${more} more` : ''}. What wears the brand keeps its colours.`
}

/** What is said of pictures that were left out; nothing where none was. */
export function picturesLeftSay(left: readonly string[] = []): string {
  if (left.length === 0) return ''
  return `${left.length === 1 ? '1 picture of the brand is' : `${left.length} pictures of the brand are`} left out: ${left.map((name) => show(name)).join(', ')}. Together its pictures ask for more work than a brand may: simplify them in a drawing tool.`
}

class Fault extends Error {}
class TooManyFaults extends Error {}

/** What is wrong with a brand, told together. */
class Faults {
  readonly said: string[] = []
  readonly picturesLeft: string[] = []
  readonly left: RuleLeft[] = []
  /** The rule that is being read, the first being 1. */
  rule = 0
  /** Whether a rule for a shape that is not here is left out and no fault. */
  readonly leavesOut: boolean

  constructor(leavesOut: boolean) {
    this.leavesOut = leavesOut
  }

  readonly fail: Fail = (message) => {
    throw new Fault(message)
  }

  tell(message: string): void {
    this.said.push(message)
    if (this.said.length < BRAND_LIMITS.faults) return
    this.said.push('The reading ended here: there may be more.')
    throw new TooManyFaults()
  }

  /** What `read` answers; nothing where it fails, and the fault is told. */
  attempt<T>(read: () => T): T | undefined {
    try {
      return read()
    } catch (error) {
      if (!(error instanceof Fault)) throw error
      this.tell(error.message)
      return undefined
    }
  }
}

/** How one word of a brand is read from its object: `undefined` for a value that takes something off. */
type ReadWord = (f: Fields, word: string) => unknown
type Readers<Words> = Readonly<Record<keyof Words & string, ReadWord>>

const between = (least: number, most: number): ReadWord => (f, word) => f.number(word, least, most)
const yesOrNo: ReadWord = (f, word) => f.boolean(word)
const colour = (names: readonly Swatch[]): ReadWord => (f, word) => f.color(word, { names })
const inkOf = (names: readonly Swatch[]): ReadWord => (f, word) => f.color(word, { names, auto: true })

/** A word that an operation has a reader for. */
const asOperation = (read: (f: Fields, style: Partial<NodeStyle>) => void): ReadWord => (f, word) => {
  const style: Partial<NodeStyle> = {}
  read(f, style)
  return style[word as keyof NodeStyle]
}

const textSize = between(TEXT_SIZE_BOUNDS.least, TEXT_SIZE_BOUNDS.most)
const zoneStrength = between(ZONE_STRENGTH_BOUNDS.least, ZONE_STRENGTH_BOUNDS.most)
const direction: ReadWord = (f, word) => f.oneOf(word, FILL_DIRECTIONS)

const shapeReaders = (own: readonly Swatch[]): Readers<BrandStyle> => {
  const fill = colour([...own, ...PALETTE])
  const ink = inkOf([...own, ...LINE_COLORS])
  return {
    fill,
    fillFrom: fill,
    fillTo: fill,
    fillDirection: direction,
    stroke: ink,
    strokeWidth: between(0, 100),
    dash: (f, word) => {
      const dash = f.oneOf(word, DASHES)
      return dash === 'solid' ? undefined : dash
    },
    frame: asOperation(readFrame),
    titleAs: asOperation(readTitleAs),
    textColor: ink,
    markColor: ink,
    fontSize: textSize,
    bold: yesOrNo,
    italic: yesOrNo,
    font: asOperation(readFont),
    iconMode: asOperation(readIconMode),
    opacity: between(0, 1),
    fillOpacity: zoneStrength,
    strokeOpacity: zoneStrength,
    glow: asOperation(readGlow),
    radius: asOperation(readRadius),
    corner: asOperation(readCorner),
    labelMode: asOperation(readLabelMode),
  }
}

const connectorReaders = (own: readonly Swatch[]): Readers<BrandConnectors> => {
  const line = [...own, ...LINE_COLORS]
  return {
    color: inkOf(line),
    width: between(0.1, 100),
    opacity: between(0, 1),
    fontSize: textSize,
    textColor: colour(line),
    textBackground: colour(line),
    font: asOperation(readFont),
    glow: asOperation(readGlow),
  }
}

const layerReaders = (own: readonly Swatch[]): Readers<BrandLayers> => ({
  color: colour([...own, ...PALETTE]),
  solid: (f, word) => f.number(word, 0, 1) || undefined,
  outlineOnly: (f, word) => f.boolean(word) || undefined,
  sheetGlow: (f, word) => {
    const glow = f.number(word, GLOW_BOUNDS.least, GLOW_BOUNDS.most)
    return glow === undefined || glow === 0 || sheetGlowTooFaint(glow) ? undefined : glow
  },
  sheetTint: (f, word) => f.number(word, SHEET_TINT_BOUNDS.least, SHEET_TINT_BOUNDS.most) || undefined,
})

const settingsReaders = (own: readonly Swatch[], fail: Fail): Readers<BrandSettings> => {
  const canvas = colour([...own, ...BACKGROUNDS])
  return {
    background: canvas,
    backgroundFrom: canvas,
    backgroundTo: canvas,
    backgroundDirection: direction,
    gridColor: colour([...own, ...PALETTE]),
    // Lines is the usual grid, and a drawing says it by no word.
    gridStyle: (f, word) => {
      const grid = f.oneOf(word, GRID_STYLES)
      return grid === 'lines' ? undefined : grid
    },
    shapeTheme: (f, word) => {
      const theme = f.text(word, { asWritten: true })
      if (theme === undefined || isShapeTheme(theme)) return theme
      const themes = shapeThemes().map((one) => one.id)
      return fail(`"${f.path(word)}" ${show(theme)} is not a shape theme.${didYouMean(theme, themes)}`)
    },
    connectorFontSize: textSize,
    shapeFontSize: textSize,
    labelMode: (f, word) => f.oneOf(word, LABEL_MODES),
  }
}

/** The words of a brand's object that its readers take, each fault told by itself. A null, and what takes something off, is null. */
function readWords<Words extends object>(f: Fields, readers: Readers<Words>, faults: Faults): Words {
  const words: Record<string, unknown> = {}
  for (const [word, read] of Object.entries<ReadWord>(readers)) {
    if (f.isNull(word)) words[word] = null
    else if (f.wrote(word)) faults.attempt(() => (words[word] = read(f, word) ?? null))
  }
  faults.attempt(() => f.finish())
  return words as Words
}

/** The words of a gradient in their seat, a shape or the canvas, with the one colour of that seat. */
type RunSeat = { colour: string; from: string; to: string; direction: string }
const ON_A_SHAPE: RunSeat = { colour: 'fill', ...FILL_RUN_WORDS }
const ON_THE_CANVAS: RunSeat = { colour: 'background', ...CANVAS_RUN_WORDS }

/** A gradient has both of its colours and no third beside them: else its words are told and left out. */
function holdRun(words: object, seat: RunSeat, f: Fields, faults: Faults): void {
  const said = words as Record<string, unknown>
  const run = [seat.from, seat.to, seat.direction]
  if (!run.some((word) => word in said)) return
  if (typeof said[seat.from] === 'string' && typeof said[seat.to] === 'string' && said[seat.direction] !== null && !(seat.colour in said)) return
  for (const word of run) delete said[word]
  faults.tell(`"${f.path(seat.from)}" and "${f.path(seat.to)}" are the two colours of a gradient: send both, without "${f.path(seat.colour)}". "${seat.colour}": null takes a gradient off.`)
}

/** What a rule asks of a shape: facts of the shape itself, so that one new shape can be judged alone. */
const WHERE_WORDS = ['concept', 'kind', 'family', 'state'] as const
const OF_THE_SHAPE_ALONE = 'A rule of a brand asks for what a shape is, not for its name, its place or its colour, so that it holds for a shape that is made tomorrow.'
const WHERE_ROADS: Roads = Object.fromEntries(['label', 'labelMatches', 'layer', 'in', 'connected', 'among', 'fill', 'locked', 'does', 'hasSubDiagram'].map((word) => [word, OF_THE_SHAPE_ALONE]))

const OF_ONE_SHAPE = 'It belongs to one shape, not to a brand: updateShape sets it.'
const STYLE_ROADS: Roads = { picture: OF_ONE_SHAPE, pictureTile: OF_ONE_SHAPE, prompt: OF_ONE_SHAPE, inks: OF_ONE_SHAPE }

const WHAT_IT_MEANS = 'It says what a connector means, so a brand leaves it as it is.'
const CONNECTOR_ROADS: Roads = { dash: WHAT_IT_MEANS, arrowStart: WHAT_IT_MEANS, arrowEnd: WHAT_IT_MEANS }

/** The first concept of a rule that the catalogue of this copy lacks. The id of a shape of a workspace's pack is none: it is kept as it is written, whether the pack is there or not. */
const conceptAway = (written: unknown): string | undefined =>
  [written].flat().find((one): one is string => typeof one === 'string' && one.trim() !== '' && !isCopiedShapeId(one) && conceptOf(one) === undefined)

/** The rule of a brand as the model asks it; nothing where a part of it cannot be read: without that part it would hold for more shapes. */
function readWhere(f: Fields, faults: Faults, takesNot: boolean): ShapeFilter | undefined {
  const before = faults.said.length
  const path = f.path('')
  const where: ShapeFilter = {}
  for (const word of WHERE_WORDS) {
    if (!f.wrote(word)) continue
    const written = f.source()[word]
    if (Array.isArray(written) && written.length > BRAND_LIMITS.values) faults.tell(`"${path}${word}" holds ${written.length} values; a rule of a brand takes ${BRAND_LIMITS.values} at most.`)
    else if (word === 'concept' && faults.leavesOut && conceptAway(written) !== undefined) {
      faults.left.push({ rule: faults.rule, concept: conceptAway(written) ?? '' })
      return undefined
    } else faults.attempt(() => Object.assign(where, readShapeFilter(new Fields({ [word]: written }, faults.fail, path), faults.fail, path, 0, { takesNot: false })))
  }
  if (takesNot && f.isNull('not')) faults.tell(`"${path}not" must not be null: give it a rule, or leave it out.`)
  else if (takesNot) {
    const not = faults.attempt(() => f.object('not'))
    const left = faults.left.length
    const excluded = not && readWhere(not, faults, false)
    if (excluded) where.not = excluded
    if (faults.left.length > left) return undefined
  }
  faults.attempt(() => f.finish())
  return faults.said.length === before ? where : undefined
}

/** The parts of a brand that a file and the copy in a drawing both hold. */
function readParts(f: Fields, own: readonly Swatch[], faults: Faults): Omit<Brand, 'name'> {
  /** An object of the brand, read by `read` where it was written and is one. */
  const within = <T>(key: string, roads: Roads, read: (inside: Fields) => T): T | undefined => {
    const written = faults.attempt(() => f.object(key))
    return written && read(new Fields(written.source(), faults.fail, `${key}.`, roads))
  }
  const settings = within('settings', {}, (inside) => {
    const words = readWords<BrandSettings>(inside, settingsReaders(own, faults.fail), faults)
    holdRun(words, ON_THE_CANVAS, inside, faults)
    return words
  })
  const shapes = readRules(f, own, faults)
  const connectors = within('connectors', CONNECTOR_ROADS, (inside) => readWords<BrandConnectors>(inside, connectorReaders(own), faults))
  const layers = within('layers', {}, (inside) => {
    const words = readWords<BrandLayers>(inside, layerReaders(own), faults)
    if (words.solid && words.outlineOnly) {
      delete words.solid
      faults.tell('"layers.outlineOnly" and "layers.solid" cannot both be set: a sheet that is outline only has no surface.')
    }
    return words
  })
  const start = within('start', {}, (inside) => {
    const look = faults.attempt(() => inside.oneOf('look', MOVIE_VIEWPOINTS))
    faults.attempt(() => inside.finish())
    return look && { look }
  })
  const font = within('font', {}, (inside) => readBrandFont(inside, faults))
  return {
    ...(settings && { settings }),
    ...(shapes && { shapes }),
    ...(connectors && { connectors }),
    ...(layers && { layers }),
    ...(start && { start }),
    ...(font && { font }),
  }
}

function readRules(f: Fields, own: readonly Swatch[], faults: Faults): BrandRule[] | undefined {
  const written = f.peek('shapes')
  if (written === undefined) return undefined
  if (!Array.isArray(written)) {
    faults.tell(`"shapes" must be a list of rules, like [{ "where": {}, "style": { "fill": "teal" } }], not ${show(written)}.`)
    return undefined
  }
  if (written.length > BRAND_LIMITS.rules) {
    faults.tell(`"shapes" holds ${written.length} rules; a brand takes ${BRAND_LIMITS.rules} at most.`)
    return undefined
  }
  const readers = shapeReaders(own)
  const rules: BrandRule[] = []
  written.forEach((one: unknown, at) => {
    const path = `shapes[${at}].`
    faults.rule = at + 1
    if (!isRecord(one)) return faults.tell(`"shapes[${at}]" must be a rule, like { "where": {}, "style": { "fill": "teal" } }, not ${show(one)}.`)
    const rule = new Fields(one, faults.fail, path)
    const asked = faults.attempt(() => rule.object('where'))
    const said = faults.attempt(() => rule.object('style'))
    faults.attempt(() => rule.finish())
    for (const [part, found] of [['where', rule.peek('where')], ['style', rule.peek('style')]] as const) if (found === undefined) faults.tell(`"${path}${part}" is required${part === 'where' ? ': {} is every shape' : ''}.`)
    const where = asked && readWhere(new Fields(asked.source(), faults.fail, `${path}where.`, WHERE_ROADS), faults, true)
    if (!said) return
    const inside = new Fields(said.source(), faults.fail, `${path}style.`, STYLE_ROADS)
    const style = readWords<BrandStyle>(inside, readers, faults)
    holdRun(style, ON_A_SHAPE, inside, faults)
    if (where) rules.push({ where, style })
  })
  return rules
}

/** A file beside the brand, by its bare name: no folder, and one of the two sorts that every picture and export can use. */
const FONT_FILE = /^[A-Za-z0-9][A-Za-z0-9 _.-]{0,119}\.(?:ttf|woff)$/i

function readBrandFont(f: Fields, faults: Faults): BrandFont | undefined {
  const name = faults.attempt(() => f.requiredText('name', 'the name of the font', { max: BRAND_LIMITS.name, kept: 'name' }).trim())
  const files: Omit<BrandFont, 'name' | 'cuts'> = {}
  for (const cut of FONT_CUTS) {
    const file = faults.attempt(() => f.taken(cut, (sent) => (typeof sent === 'string' && FONT_FILE.test(sent) ? sent : undefined), `"${f.path(cut)}" must be the bare name of a .ttf or .woff file that lies beside the brand.`))
    if (file) files[cut] = file
  }
  faults.attempt(() => f.finish())
  return name === undefined ? undefined : { name, ...files }
}

/** The font with what a drawing says that its files were read to, for the cuts that have a file. */
function withCuts(font: BrandFont, written: unknown, faults: Faults): BrandFont {
  const cuts: NonNullable<BrandFont['cuts']> = {}
  for (const cut of FONT_CUTS) {
    if (font[cut] === undefined || !isRecord(written) || !Object.hasOwn(written, cut)) continue
    const read = readCut(written[cut])
    if (read) cuts[cut] = read
    else faults.tell(`"font.cuts.${cut}" does not say how wide the letters of a font are.`)
  }
  return Object.keys(cuts).length > 0 ? { ...font, cuts } : font
}

/** The copy that a drawing keeps without what its font files were read to: that is no part of the brand's bytes, and is held to counts of its own (`readCut`). */
function cutsApart(value: unknown): { rules: unknown; cuts?: unknown } {
  if (!isRecord(value) || !Object.hasOwn(value, 'font') || !isRecord(value.font) || !Object.hasOwn(value.font, 'cuts')) return { rules: value }
  const { cuts, ...font } = value.font
  return { rules: { ...value, font }, cuts }
}

/** The name of a colour or of a picture of the brand: found whatever its letters' case, so it is kept in small ones. */
const OWN_NAME = /^[a-z][a-z0-9_-]{0,39}$/
/** What a colour's field reads as something else. */
const NO_COLOUR_NAME = new Set(['auto', 'none'])

/** The entries of an object of named things, held to a count and to plain names. */
function named(f: Fields, key: string, most: number, faults: Faults): Array<[name: string, key: string, inside: Fields]> {
  const inside = faults.attempt(() => f.object(key))
  if (!inside) return []
  const keys = Object.keys(inside.source())
  if (keys.length > most) {
    faults.tell(`"${key}" holds ${keys.length} entries; a brand takes ${most} at most.`)
    return []
  }
  const taken = new Set<string>()
  return keys.flatMap((written): Array<[string, string, Fields]> => {
    const name = written.toLowerCase()
    if (OWN_NAME.test(name) && !NO_COLOUR_NAME.has(name) && !taken.has(name)) {
      taken.add(name)
      return [[name, written, inside]]
    }
    faults.tell(taken.has(name) ? `"${key}" holds ${show(name)} twice: capitals make no other name.` : `"${key}" holds a name that cannot be used, ${show(written)}: a letter first, then letters, digits, - and _, forty at most.`)
    return []
  })
}

function readColours(f: Fields, faults: Faults): Swatch[] {
  return named(f, 'colours', BRAND_LIMITS.colours, faults).flatMap(([name, key, inside]) => {
    const color = faults.attempt(() => inside.color(key, { names: PALETTE }) ?? faults.fail(`"${inside.path(key)}" needs a colour.`))
    return color === undefined ? [] : [{ id: name, name, color }]
  })
}

/**
 * The pictures of a brand, judged on one bound of work for all of them: the logo first, so that no other picture
 * takes its place, and the rest as they stand. One that comes past the bound is left out.
 */
function readPictures(f: Fields, judge: JudgePicture, faults: Faults, warnings: string[]): Record<string, string> {
  const written = named(f, 'pictures', BRAND_LIMITS.pictures, faults)
  const work: SvgWork = { left: BRAND_LIMITS.work }
  const kept = new Map<string, string>()
  for (const [name, key, inside] of written.toSorted(([a], [b]) => Number(b === 'logo') - Number(a === 'logo'))) {
    const svg = faults.attempt(() => inside.requiredText(key, 'the picture as SVG', { max: BRAND_LIMITS.bytes }))
    if (svg === undefined) continue
    if (work.left <= 0) {
      faults.picturesLeft.push(name)
      continue
    }
    const judged = judge(svg, work)
    if ('refusal' in judged) {
      faults.tell(`"${inside.path(key)}" cannot be used: ${judged.refusal}`)
      continue
    }
    kept.set(name, judged.artSvg)
    warnings.push(...judged.warnings.map((warning) => `"${inside.path(key)}": ${warning}`))
  }
  return Object.fromEntries(written.flatMap(([name]) => (kept.has(name) ? [[name, kept.get(name)!]] : [])))
}

/** Whether a brand's text is within its bytes. A text is never shorter in bytes than in letters, so a long one is not written out to be counted. */
const withinBytes = (text: string): boolean => text.length <= BRAND_LIMITS.bytes && new TextEncoder().encode(text).length <= BRAND_LIMITS.bytes

const TOO_LARGE_KEPT = `A drawing keeps the rules of its brand with each colour written out, and ${BRAND_LIMITS.bytes / 1024} KB of them at most: these come to more. Join rules that say the same in one, with a list in "where".`

const nothing = (fault: string): BrandRead => ({ faults: [fault], warnings: [] })
const NOT_JSON = 'A brand is JSON, and this text cannot be read as JSON.'
const TOO_LARGE = `A brand holds ${BRAND_LIMITS.bytes / 1024} KB at most, its pictures too. A font is a file beside it.`

/** The one way to every brand: held to its bytes, then read, and what ends the reading early leaves no brand. */
function readHeld(value: unknown, leavesOut: boolean, read: (f: Fields, faults: Faults, warnings: string[]) => Brand | undefined): BrandRead {
  if (!isRecord(value)) return nothing(`A brand must be an object, not ${show(value)}.`)
  let text: string
  try {
    text = JSON.stringify(value)
  } catch {
    return nothing(NOT_JSON)
  }
  if (!withinBytes(text)) return nothing(TOO_LARGE)
  const faults = new Faults(leavesOut)
  const warnings: string[] = []
  try {
    const brand = read(new Fields(value, faults.fail), faults, warnings)
    return { ...(brand && { brand }), faults: faults.said, warnings, ...(faults.left.length > 0 && { left: faults.left }), ...(faults.picturesLeft.length > 0 && { picturesLeft: faults.picturesLeft }) }
  } catch (error) {
    if (!(error instanceof TooManyFaults)) throw error
    return { faults: faults.said, warnings: [] }
  }
}

const readName = (f: Fields, faults: Faults): string | undefined =>
  faults.attempt(() => f.requiredText('name', 'what the brand is called', { max: BRAND_LIMITS.name, kept: 'name' }).trim())

/** An id as long as one may be: what a drawing keeps of a brand of a workspace holds its id too. */
const ANY_ID = 'x'.repeat(LONGEST_ID)

/** Whether the copy of a brand that a drawing would keep is within the bytes of a brand: its colours are written out there, so it may be longer than what was sent. */
const keepsWithin = (brand: Brand): boolean => withinBytes(JSON.stringify(keptOfBrand(brand, ANY_ID)))

/**
 * A brand as a file or an operation says it. `stands`: it was kept before, maybe by a copy of the app with more
 * shapes, so a rule for one that is not here is left out (`left`) and the rest is taken.
 */
export function readBrand(value: unknown, judge: JudgePicture, stands = false): BrandRead {
  return readHeld(value, stands, (f, faults, warnings) => {
    if (!FORMATS_READ.some((format) => format === f.peek('format'))) {
      faults.tell(`This is no brand: "format" must be "${BRAND_FORMAT}".`)
      return undefined
    }
    if (f.peek('version') !== BRAND_VERSION) {
      faults.tell(`"version" must be ${BRAND_VERSION}: this copy reads no other.`)
      return undefined
    }
    const name = readName(f, faults)
    const own = readColours(f, faults)
    const brand: Brand = { name: name ?? '', ...(own.length > 0 && { colours: Object.fromEntries(own.map(({ id, color }) => [id, color])) }), ...readParts(f, own, faults) }
    if (f.peek('pictures') !== undefined) brand.pictures = readPictures(f, judge, faults, warnings)
    faults.attempt(() => f.finish())
    if (!keepsWithin(brand)) faults.tell(TOO_LARGE_KEPT)
    warnings.push(...doesNotRead(brand))
    return name === undefined ? undefined : brand
  })
}

/** A brand as the text of its file. */
export function readBrandText(text: string, judge: JudgePicture, stands = false): BrandRead {
  if (!withinBytes(text)) return nothing(TOO_LARGE)
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch {
    return nothing(NOT_JSON)
  }
  return readBrand(value, judge, stands)
}

/** The copy of a brand that a drawing keeps in its settings (`keptOfBrand`): it holds no picture, so nobody is asked to judge one, and a rule for a shape that is not here is left out. */
export function readBrandKept(value: unknown): Omit<BrandRead, 'brand'> & { brand?: BrandKept } {
  const { rules, cuts } = cutsApart(value)
  return readHeld(rules, true, (f, faults) => {
    const id = faults.attempt(() => f.text('id', { max: BRAND_LIMITS.name, empty: false, asWritten: true, kept: 'name' }))
    const name = readName(f, faults)
    const parts = readParts(f, [], faults)
    faults.attempt(() => f.finish())
    return name === undefined ? undefined : { ...(id !== undefined && { id }), name, ...parts, ...(parts.font && { font: withCuts(parts.font, cuts, faults) }) }
  })
}

const listed = (colours: readonly Color[]): string => colours.join(' and ')

/** The colours of a brand that laying it writes as automatic, because they would not read where the brand itself says what lies under them. */
function doesNotRead(brand: Brand): string[] {
  const canvas = canvasOfBrand(brand.settings)
  const says: string[] = []
  brand.shapes?.forEach(({ style: { textColor, fill } }, at) => {
    if (!textColor || textColor === 'auto') return
    const rule = `Rule ${at + 1} sets "textColor" ${textColor}:`
    if (canvas && !readsOn(textColor, canvas, READS.words)) {
      says.push(`${rule} a name that stands beside its shape on ${listed(canvas)} is not readable in it, and gets the automatic ink there. For the picture on the shape: "markColor".`)
    }
    if (fill && !readsOn(textColor, [fill], READS.words)) says.push(`${rule} a name on the fill ${fill} is not readable in it, and gets the automatic ink there.`)
  })
  const line = brand.connectors?.color
  if (canvas && line && !readsOn(line, canvas, READS.line)) says.push(`"connectors" sets "color" ${line}: a line on ${listed(canvas)} is not seen in it, and gets the automatic ink there.`)
  return says
}
