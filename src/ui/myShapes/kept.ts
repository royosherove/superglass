/**
 * "Kept" of My shapes: the shapes of one's own that a person keeps to place again in any diagram. They live in
 * THIS BROWSER (its local storage), so they are not on another machine, and an agent cannot place one. Pure: the
 * text in, the list out; `store.ts` is the browser's side.
 */
import { nameInMarksWhole } from '../../api/labelSaid'
import { artworkFromText } from '../../art'
import { readFiles } from '../../files/table'
import type { Size3 } from '../../model/types'
import { isEmbeddedImage } from '../../model/validate'
import { readParts } from '../../solid/parts'
import { browserKey } from '../../store/browserMemory'
import { sameBody } from './bodies'
import type { OwnBody, OwnShape } from './bodies'

export const KEPT_KEY = browserKey('myShapes.v1')

/** The title of the command that opens the list: also said where a shape is kept. */
export const MY_SHAPES = 'My shapes…'
/** The title of the command that keeps the selected shape, as the list's own sentences name it. */
export const KEEP_SHAPE = 'Keep in my shapes'
/** The command that takes the selected shape out of the kept ones: its title, and its short form on a kept tile's button. */
export const TAKE_OUT = { title: 'Take out of my shapes', short: 'Take out' } as const

/** How many shapes are kept at the most, and how many characters they are together as they are written. */
export const KEPT_LIMITS = { shapes: 40, characters: 600_000 } as const

export interface KeptShape extends OwnShape {
  id: string
}

export const KEPT_FULL = `My shapes holds ${KEPT_LIMITS.shapes} shapes. Take one out to keep another.`
export const keptAlready = (name: string): string => `${nameInMarksWhole(name)} is in my shapes already.`
export const tooLargeToKeep = (name: string): string =>
  `${nameInMarksWhole(name)} is too large to keep in this browser: my shapes hold ${KEPT_LIMITS.characters.toLocaleString('en-US')} characters, and this shape alone is more.`
export const noRoomToKeep = (name: string): string => `My shapes has no room left for ${nameInMarksWhole(name)}. Take a shape out to keep it.`

type Raw = Record<string, unknown>
const isRaw = (value: unknown): value is Raw => typeof value === 'object' && value !== null && !Array.isArray(value)
const isLength = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value > 0

/** The card of a stored file, read by the table's own reader: what is no entry of a drawing's table is none here. */
function readCard(value: unknown): OwnBody | null {
  const file = readFiles({ f1: value }, () => undefined)?.f1
  return file ? { file } : null
}

function readBody(value: unknown): OwnBody | null {
  if (!isRaw(value)) return null
  if ('file' in value) return readCard(value.file)
  if (typeof value.artSvg === 'string') return artworkFromText(value.artSvg) ? { artSvg: value.artSvg } : null
  // A kept picture goes into a drawing as it is: so it is one that a drawing's file brings, and no other.
  if (typeof value.imageSrc === 'string') return isEmbeddedImage(value.imageSrc) ? { imageSrc: value.imageSrc } : null
  const read = readParts(value.parts)
  return read.ok ? { parts: read.parts } : null
}

function readSize(value: unknown): Size3 | undefined {
  if (!isRaw(value) || !isLength(value.width) || !isLength(value.depth) || !isLength(value.height)) return undefined
  return { width: value.width, depth: value.depth, height: value.height }
}

function readShape(value: unknown): KeptShape | null {
  if (!isRaw(value) || typeof value.id !== 'string' || typeof value.name !== 'string') return null
  const body = readBody(value.body)
  if (!body) return null
  const fill = typeof value.fill === 'string' && /^#[0-9a-f]{6}$/i.test(value.fill) ? value.fill : undefined
  return { id: value.id, name: value.name, body, size: readSize(value.size), fill }
}

/** What the browser keeps, from its text. Whatever in it is no kept shape is left out: the text may be from anywhere. */
export function readKept(text: string | null): KeptShape[] {
  if (!text) return []
  try {
    const raw: unknown = JSON.parse(text)
    return Array.isArray(raw) ? raw.map(readShape).filter((shape) => shape !== null).slice(0, KEPT_LIMITS.shapes) : []
  } catch {
    return []
  }
}

export const writeKept = (kept: readonly KeptShape[]): string => JSON.stringify(kept)

export const isKept = (kept: readonly KeptShape[], shape: OwnShape): boolean => kept.some((one) => sameBody(one, shape))

type Keeping = { ok: true; kept: KeptShape[] } | { ok: false; refusal: string }

/** The list with one more shape kept under `id`, or why it cannot be kept. */
export function keep(kept: readonly KeptShape[], shape: OwnShape, id: string): Keeping {
  if (isKept(kept, shape)) return { ok: false, refusal: keptAlready(shape.name) }
  if (kept.length >= KEPT_LIMITS.shapes) return { ok: false, refusal: KEPT_FULL }
  const one: KeptShape = { ...shape, id }
  if (writeKept([one]).length > KEPT_LIMITS.characters) return { ok: false, refusal: tooLargeToKeep(shape.name) }
  const next = [...kept, one]
  return writeKept(next).length > KEPT_LIMITS.characters ? { ok: false, refusal: noRoomToKeep(shape.name) } : { ok: true, kept: next }
}
