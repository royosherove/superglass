/**
 * A shape of parts: a solid written as a few boxes, cylinders, cones, spheres, rods and raised outlines, so that
 * whoever can write JSON (an agent, mostly) can make a figure that stands, with no 3D program.
 *
 *   { "superglass": "shape/1", "name"?, "parts": [ { "is": "box", "at": [x, y, z], "size": [w, h, d], "colour"? }, … ] }
 *
 * Axes: x to the right, y UP from the base, z towards the reader (the front is the side that faces the reader);
 * the origin is the middle of the base. `at` is the middle of a part; `turn` is degrees about x, y and z.
 * Any part may be seen through (`opacity`) and some have rounded edges (`bevel`): a shape keeps both beside its
 * parts (./look.ts), never in them.
 *
 * Safety: the form holds numbers, six words, path letters and hex colours, and nothing else. Nothing of what
 * came in is trusted or kept as it came: `readParts` answers the parts written out again, and that reads back as
 * itself. No key can name a file, a picture or an address, and a key that is not of the form is refused by name.
 * The text of a picture that an operation sends in the place of a part (`SvgDoor`) is read elsewhere and never kept.
 * The reading is one walk over the parts, in proportion to the text's length.
 */
import { flattenPath } from '../art/flatten'
import { marksRead, markWritten } from '../model/formatMarks'
import { cleanText } from '../model/line'
import type { BuildWork } from './build'
import * as words from './words'

const PART_KINDS = ['box', 'cylinder', 'cone', 'sphere', 'rod', 'outline'] as const
type PartKind = (typeof PART_KINDS)[number]

export type Triple = [number, number, number]

interface Painted {
  /** `#rrggbb`. A part with none takes the shape's fill. */
  colour?: string
  /** How solid it is seen, above 0 and below 1. A part with none is solid. */
  opacity?: number
}

interface Placed extends Painted {
  /** The middle of the part; of an outline, where the 0 0 of its path stands, at its foot. */
  at: Triple
  /** Degrees about x, y and z, about the point that `at` names. */
  turn?: Triple
}

interface Bevelled {
  /** How far its edges are rounded: above 0, and at most half of the part's least side. */
  bevel?: number
}

export type ShapePart =
  | (Placed & Bevelled & { is: 'box'; size: Triple })
  | (Placed & Bevelled & { is: 'cylinder'; size: [number, number] })
  | (Placed & { is: 'cone'; size: [number, number] })
  | (Placed & { is: 'sphere'; size: [number] | Triple })
  | (Placed & Bevelled & { is: 'outline'; path: string; height: number })
  | (Painted & { is: 'rod'; from: Triple; to: Triple; width: number })

/** The value under the mark of parts. */
export const FORM_1 = 'shape/1'

export interface ShapeParts {
  /** The mark of parts, `"shape/1"`, under the key that is written (`markWritten('parts')` of model/formatMarks.ts). */
  [mark: string]: unknown
  /** The shape's name where it was given none. */
  name?: string
  parts: ShapePart[]
}

export const PARTS_LIMITS = {
  /** Characters of the whole form as text. */
  text: 100_000,
  parts: 200,
  /** No number is further from 0 than this. */
  extent: 2000,
  /** The least any size, width or height may be. */
  minSize: 0.5,
  pathChars: 4000,
  /** Points of one outline once its curves are flattened. */
  pathPoints: 2000,
  name: 120,
} as const

/**
 * What only an operation may send in the place of a part, and no drawing keeps: a picture, which becomes outlines.
 * They are read as if they had been sent themselves, so what is kept is the form and nothing else. Whoever reads
 * parts that lie in a file or in a drawing hands no such door, and the picture is refused there as any other word.
 */
export interface SvgDoor {
  /** The parts that stand in the place of part `number`, or every sentence about what is wrong with it. */
  outlines(part: Readonly<Record<string, unknown>>, number: number): readonly ShapePart[] | { problems: string[] }
  /** Characters that the parts may have as text with the pictures in them. */
  text: number
  /** What is left of the steps of the batch: the pictures draw on it as they are read, and the figure as it is built. */
  work: BuildWork
}

type ReadParts = { ok: true; parts: ShapeParts; text: string } | { ok: false; problems: string[] }

type Raw = Record<string, unknown>

const HEX = /^#[0-9a-fA-F]{6}$/
const PATH_LETTERS = /^[MLHVCSQTAZmlhvcsqtaz0-9.,+\-\s]*$/
/** The keys of the form beside its mark: the mark's key is the one that the parts are found to carry. */
const TOP_KEYS = ['name', 'size', 'parts']
const PLACED_KEYS = ['is', 'at', 'size', 'turn', 'colour', 'opacity']
const KEYS: Record<PartKind, readonly string[]> = {
  box: [...PLACED_KEYS, 'bevel'],
  cylinder: [...PLACED_KEYS, 'bevel'],
  cone: PLACED_KEYS,
  sphere: PLACED_KEYS,
  outline: ['is', 'at', 'path', 'height', 'turn', 'colour', 'opacity', 'bevel'],
  rod: ['is', 'from', 'to', 'width', 'colour', 'opacity'],
}
/** How many numbers the size of a part has. */
const SIZE_COUNTS = { box: [3], cylinder: [2], cone: [2], sphere: [1, 3] } as const

/** What to say of a field that is not one, a blank before it: the name that was most likely meant; '' where nothing is known of it. */
export type RoadOfAField = (field: string) => string

const isRaw = (value: unknown): value is Raw => typeof value === 'object' && value !== null && !Array.isArray(value)
const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)
const numbers = (value: unknown, count: number): value is number[] => Array.isArray(value) && value.length === count && value.every(isNumber)
/** A number as it is kept: to a thousandth, and never a negative zero. */
const kept = (value: number): number => Math.round(value * 1000) / 1000 || 0
/** An opacity as it is kept, or null for what is none. */
export const keptOpacity = (value: unknown): number | null => (isNumber(value) && kept(value) > 0 && value <= 1 ? kept(value) : null)
/** The most that the edges of a part may be rounded: half of its least side. Null for a part that has no such edges. */
export function mostBevel(part: ShapePart): number | null {
  if (part.is === 'box' || part.is === 'cylinder') return Math.min(...part.size) / 2
  return part.is === 'outline' ? part.height / 2 : null
}
/** A bevel as it is kept, or null for what is none. Never past the most, also where that is no whole thousandth: what is kept is read again. */
export const keptBevel = (value: unknown, most: number): number | null => (isNumber(value) && value > 0 && value <= most ? Math.min(kept(value), Math.floor(most * 1000 + 1e-6) / 1000) || null : null)
const keptTriple = (value: number[]): Triple => [kept(value[0]), kept(value[1]), kept(value[2])]

/**
 * Reads parts that came from outside: as an object, or as the JSON text of one. Either all of it can be used,
 * and the answer is the parts as the app writes them, or none of it is, and the answer says everything that is
 * wrong, one sentence each. `svg`: the door for a part that is a picture, where an operation is judged.
 * `road` is asked of a field that a part does not have.
 */
export function readParts(value: unknown, svg?: SvgDoor, road: RoadOfAField = () => ''): ReadParts {
  const refused = (...problems: string[]): ReadParts => ({ ok: false, problems })
  let raw = value
  if (typeof value === 'string') {
    const most = svg?.text ?? PARTS_LIMITS.text
    if (value.length > most) return refused(words.tooLong(value.length, most))
    try {
      raw = JSON.parse(value)
    } catch {
      return refused(words.NOT_JSON)
    }
  }
  if (!isRaw(raw)) return refused(words.FORM)
  if (!Array.isArray(raw.parts) || raw.parts.length === 0) return refused(...topProblems(raw), words.NO_PARTS)
  if (raw.parts.length > PARTS_LIMITS.parts) return refused(words.tooMany(raw.parts.length, PARTS_LIMITS.parts))

  const problems = topProblems(raw)
  const parts: ShapePart[] = []
  for (const [index, part] of raw.parts.entries()) {
    const sent = svg && isRaw(part) && part.is === 'svg' ? svg.outlines(part, index + 1) : [part]
    if ('problems' in sent) {
      problems.push(...sent.problems)
      continue
    }
    for (const one of sent) {
      const read = readPart(one, index + 1, svg !== undefined, road)
      if (!Array.isArray(read)) {
        parts.push(read)
        continue
      }
      problems.push(...read)
      // What is wrong with one outline of a picture is wrong with its place or its size: it is said once.
      break
    }
    if (parts.length > PARTS_LIMITS.parts) return refused(...problems, words.tooMany(parts.length + raw.parts.length - index - 1, PARTS_LIMITS.parts))
  }
  if (problems.length > 0) return refused(...problems)

  const name = typeof raw.name === 'string' ? cleanText(raw.name, 'name').trim() : ''
  const result: ShapeParts = name === '' ? { [markWritten('parts')]: FORM_1, parts } : { [markWritten('parts')]: FORM_1, name, parts }
  const text = writeParts(result)
  if (text.length > PARTS_LIMITS.text) return refused(words.tooLong(text.length, PARTS_LIMITS.text))
  return { ok: true, parts: result, text }
}

/** The parts as text, the one way the app writes them: what `readParts` answers, and the key a built solid is remembered by. */
export function writeParts(parts: ShapeParts): string {
  return JSON.stringify(parts)
}

/** The key under which parts carry their mark: the one that is written where the parts have it, else the first that is read. */
const markKeyOf = (raw: Raw): string | undefined => [markWritten('parts'), ...marksRead('parts')].find((key) => Object.hasOwn(raw, key))

function topProblems(raw: Raw): string[] {
  const problems: string[] = []
  const markKey = markKeyOf(raw)
  if (markKey === undefined || raw[markKey] !== FORM_1) problems.push(words.WRONG_MARK)
  for (const key of Object.keys(raw)) if (key !== markKey && !TOP_KEYS.includes(key)) problems.push(words.unknownTopKey(key))
  if (raw.name !== undefined && (typeof raw.name !== 'string' || raw.name.length > PARTS_LIMITS.name)) {
    problems.push(words.nameTooLong(PARTS_LIMITS.name))
  }
  // The box the parts were written in is taken and not kept: the fit is reckoned from what the parts really fill.
  if (raw.size !== undefined && !(isRaw(raw.size) && numbers([raw.size.width, raw.size.depth, raw.size.height], 3))) {
    problems.push(words.TOP_SIZE)
  }
  return problems
}

/** One part as the app keeps it, or every sentence about what is wrong with it. */
function readPart(value: unknown, number: number, svgTaken: boolean, road: RoadOfAField): ShapePart | string[] {
  const say = words.partWords(number)
  if (!isRaw(value)) return [say.notAPart()]
  const kind = PART_KINDS.find((known) => known === value.is)
  if (!kind) return [say.unknownKind(value.is, svgTaken)]

  const problems: string[] = []
  for (const key of Object.keys(value)) if (!KEYS[kind].includes(key)) problems.push(`${say.unknownKey(key, kind)}${road(key)}`)
  const sizes: number[] = []
  const places: number[] = []
  const painted: Painted = {}
  if (value.colour !== undefined) {
    if (typeof value.colour === 'string' && HEX.test(value.colour)) painted.colour = value.colour.toLowerCase()
    else problems.push(say.colour())
  }
  if (value.opacity !== undefined) {
    const opacity = keptOpacity(value.opacity)
    if (opacity === null) problems.push(say.opacity())
    else if (opacity < 1) painted.opacity = opacity
  }

  let part: ShapePart | null = null
  if (kind === 'rod') {
    if (numbers(value.from, 3) && numbers(value.to, 3) && isNumber(value.width)) {
      places.push(...value.from, ...value.to)
      sizes.push(value.width)
      const [from, to] = [keptTriple(value.from), keptTriple(value.to)]
      part = { is: kind, from, to, width: kept(value.width), ...painted }
      if (from.every((n, axis) => n === to[axis])) problems.push(say.rodEnds())
    } else problems.push(say.rod())
  } else {
    const placed: Partial<Placed> = { ...painted }
    if (numbers(value.at, 3)) {
      places.push(...value.at)
      placed.at = keptTriple(value.at)
    } else problems.push(say.at(kind))
    if (value.turn !== undefined) {
      if (!numbers(value.turn, 3)) problems.push(say.turn())
      else {
        places.push(...value.turn)
        if (value.turn.some((degrees) => kept(degrees) !== 0)) placed.turn = keptTriple(value.turn)
      }
    }
    if (kind === 'outline') {
      const path = readPath(value.path, say, problems)
      if (path !== null && isNumber(value.height)) {
        sizes.push(value.height)
        if (placed.at) part = { is: kind, at: placed.at, path, height: kept(value.height), ...rest(placed) }
      } else if (typeof value.path !== 'string' || !isNumber(value.height)) problems.push(say.outline())
    } else {
      const size = value.size
      if (Array.isArray(size) && SIZE_COUNTS[kind].some((count) => numbers(size, count))) {
        sizes.push(...(size as number[]))
        if (placed.at) part = { is: kind, at: placed.at, size: (size as number[]).map(kept), ...rest(placed) } as ShapePart
      } else problems.push(say.size(kind))
    }
  }

  const most = part && mostBevel(part)
  if (part && most !== null && 'bevel' in value && value.bevel !== undefined) {
    const bevel = keptBevel(value.bevel, most)
    if (bevel === null) problems.push(say.bevel(most))
    else part = { ...part, bevel } as ShapePart
  }
  if (sizes.some((n) => n < PARTS_LIMITS.minSize)) problems.push(say.tooSmall(PARTS_LIMITS.minSize))
  if ([...sizes, ...places].some((n) => Math.abs(n) > PARTS_LIMITS.extent)) problems.push(say.tooFar(PARTS_LIMITS.extent))
  return problems.length > 0 || !part ? problems : part
}

/** What a placed part says beside where it is: its turn, its colour and its opacity, where it has them. */
function rest(placed: Partial<Placed>): Omit<Placed, 'at'> {
  const said: Omit<Placed, 'at'> = {}
  if (placed.turn) said.turn = placed.turn
  if (placed.colour) said.colour = placed.colour
  if (placed.opacity !== undefined) said.opacity = placed.opacity
  return said
}

/**
 * The path of an outline with its blanks made single spaces, or null with the sentence that says what is wrong
 * (a path that is no text at all is the caller's to say: it is the outline's form that is wrong then).
 */
function readPath(value: unknown, say: ReturnType<typeof words.partWords>, problems: string[]): string | null {
  if (typeof value !== 'string') return null
  const wrong = (sentence: string): null => {
    problems.push(sentence)
    return null
  }
  if (value.length > PARTS_LIMITS.pathChars) return wrong(say.pathTooLong(value.length, PARTS_LIMITS.pathChars))
  if (!PATH_LETTERS.test(value)) return wrong(say.pathLetters())
  const path = value.replace(/[\s,]+/g, ' ').trim()
  const rings = flattenPath(path)
  const points = rings.reduce((sum, ring) => sum + ring.points.length, 0)
  if (points > PARTS_LIMITS.pathPoints) return wrong(say.pathPoints(PARTS_LIMITS.pathPoints))
  if (rings.some((ring) => !ring.closed)) return wrong(say.pathOpen())
  if (!rings.some((ring) => ring.points.length >= 3)) return wrong(say.pathEmpty())
  const far = rings.some((ring) => ring.points.some((p) => !(Math.abs(p.x) <= PARTS_LIMITS.extent && Math.abs(p.y) <= PARTS_LIMITS.extent)))
  return far ? wrong(say.tooFar(PARTS_LIMITS.extent)) : path
}
