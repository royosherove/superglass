import { serializeArtwork } from '../art/parse'
import type { ArtElement } from '../art/parse'
import { FORM_GRID, FORMS, PLATE_RADIUS } from '../cornerMark/forms'
import type { Form } from '../cornerMark/forms'
import { CHIP_CORNER, CHIP_RIM, lowerSheet, upperSheet } from '../cornerMark/insideChip'
import type { ChipOutline } from '../cornerMark/insideChip'
import { marksOf } from '../cornerMark/worn'
import { INK_DARK, INK_LIGHT } from '../model/colors'
import type { Color, NodeItem } from '../model/types'
import { legendWordsSent } from './colourLegendRows'
import { isRecord, show } from './fields'
import type { Fail, Fields } from './fields'
import { LEGEND_THINGS } from './legendIds'
import type { LegendThing } from './legendIds'
import type { Footprint } from './legendLaid'

/**
 * The rows of a legend that say what a thing of the drawing stands for: the line of a connector, the badge of a
 * shape or a small picture of a shape, with the words of whoever sent it.
 */

/** The most such rows of a legend. */
export const LEGEND_THINGS_MOST = 12

const ONE_LIKE = '{ "badge": "Oven", "words": "Planned" }'
const LIKE = `[{ "connector": { "from": "Oven", "to": "Till" }, "words": "By hand" }, ${ONE_LIKE}, { "shape": "Till", "words": "A till" }]`

/** A row as it was sent: which thing it shows, how the drawing names it, and its words. */
export interface ThingAsked {
  of: LegendThing
  /** What names the connector or the shape, and the place of it in the operation. */
  named: unknown
  path: string
  words: string
}

/** The rows of an operation, in the order sent; null where it says nothing of them, and none where it sends an empty list. */
export function readThings(f: Fields, fail: Fail): ThingAsked[] | null {
  const sent = f.peek('rows')
  if (sent === undefined) return null
  if (!Array.isArray(sent)) return fail(`"rows" must be a list of the things to show with their words, like ${LIKE}, not ${show(sent)}.`)
  if (sent.length > LEGEND_THINGS_MOST) return fail(`"rows" has ${sent.length} rows, and a legend shows ${LEGEND_THINGS_MOST} things at the most.`)
  return sent.map((raw: unknown, at) => {
    if (!isRecord(raw)) return fail(`"rows[${at}]" must be a thing with its words, like ${ONE_LIKE}, not ${show(raw)}.`)
    const one = f.entry(raw, `rows[${at}]`)
    const kinds = LEGEND_THINGS.filter((kind) => one.wrote(kind))
    const words = legendWordsSent(one, 'words', 'what the thing stands for, in a few words', fail)
    one.finish()
    if (kinds.length !== 1) return fail(`"rows[${at}]" names ${kinds.length === 0 ? 'nothing' : `${kinds.length} things`} to show: give one of "connector" (its line), "badge" (the badge of a shape) and "shape" (a small picture of it).`)
    return { of: kinds[0], named: one.peek(kinds[0]), path: one.path(kinds[0]), words }
  })
}

/** A picture of filled and stroked elements on the ground, as text in the artwork format. */
const picture = (size: Footprint, bodyFill: Color, elements: ArtElement[]): string => serializeArtwork({ ...size, elements, bodyFill, height: 2, label: 'below' })

/** A painted part of a picture, its holes among its lines. The parts of a badge lie beside each other at one height, so that the badge is flat in 3D as it is on a shape. */
const painted = (d: string, fill: Color): ArtElement => ({
  tag: 'path', geometry: { d }, fill, stroke: null, strokeWidth: 0, lineCap: 'butt', lineJoin: 'round', fillRule: 'evenodd', opacity: 1, role: 'detail', raise: 0,
})

/** The size of the picture of a badge. */
export const LEGEND_BADGE: Footprint = { width: 20, depth: 20 }
const MIDDLE = LEGEND_BADGE.width / 2
const REACH = MIDDLE - 1

/** A number as a picture writes it. */
const at = (value: number): string => String(Number(value.toFixed(2)))

/** How far apart, in degrees, the points are by which a line round the middle is drawn. */
const ARC_STEP = 12

/** The closed lines of a form as the path of a picture: an arc is drawn by short straight lines. */
function formPath(form: Form): string {
  const scale = REACH / PLATE_RADIUS
  return form
    .map((line) => {
      const points = line.flatMap((step) => {
        if (!('radius' in step)) return [[MIDDLE + (step.x - FORM_GRID / 2) * scale, MIDDLE + (step.y - FORM_GRID / 2) * scale]]
        const steps = Math.max(1, Math.ceil(Math.abs(step.to - step.from) / ARC_STEP))
        return Array.from({ length: steps + 1 }, (_, point) => {
          const angle = ((step.from + ((step.to - step.from) * point) / steps) * Math.PI) / 180
          return [MIDDLE + step.radius * scale * Math.cos(angle), MIDDLE + step.radius * scale * Math.sin(angle)]
        })
      })
      return `M${points.map(([x, y]) => `${at(x)} ${at(y)}`).join('L')}Z`
    })
    .join('')
}

const outlinePath = (outline: ChipOutline): string => `M${outline.map(([x, y]) => `${at(MIDDLE + x * REACH)} ${at(MIDDLE - y * REACH)}`).join('L')}Z`

/** A square round the middle, `half` from its middle to its side, with round corners. */
function squarePath(half: number, corner: number): string {
  const [low, high] = [at(MIDDLE - half), at(MIDDLE + half)]
  const [from, to] = [at(MIDDLE - half + corner), at(MIDDLE + half - corner)]
  const round = `A${at(corner)} ${at(corner)} 0 0 1`
  return `M${from} ${low}L${to} ${low}${round} ${high} ${from}L${high} ${to}${round} ${to} ${high}L${from} ${high}${round} ${low} ${to}L${low} ${from}${round} ${from} ${low}Z`
}

/** The badge that a shape wears, as it is said and as a small picture: its state where it has one, else that it opens a diagram. Null where it wears none. */
export function badgeSample(shape: NodeItem): { said: string; sample: string } | null {
  const [state] = marksOf({ state: shape.state })
  if (state) {
    const form = formPath(FORMS[state.form])
    return { said: `the state ${show(state.word)}`, sample: picture(LEGEND_BADGE, INK_LIGHT, [painted(`${squarePath(REACH, REACH)}${form}`, INK_LIGHT), painted(form, INK_DARK)]) }
  }
  if (shape.explodesTo === undefined) return null
  const corner = REACH * CHIP_CORNER
  const rim = REACH * CHIP_RIM
  const inner = squarePath(REACH - rim, corner - rim)
  const sheets = [upperSheet(), lowerSheet()].map(outlinePath).join('')
  return { said: 'the badge of a diagram inside', sample: picture(LEGEND_BADGE, INK_DARK, [painted(`${squarePath(REACH, corner)}${inner}`, INK_LIGHT), painted(`${inner}${sheets}`, INK_DARK), painted(sheets, INK_LIGHT)]) }
}

/** The room of a small picture of a shape, and how tall it stands in 3D at the most. */
const SHAPE_ROOM: Footprint = { width: 44, depth: 28 }
const SHAPE_HEIGHT = { least: 2, most: 16 }

/** What of a shape is how it looks: the small picture wears it, and nothing of what the shape means. */
export type ShapeLook = Pick<NodeItem, 'kind' | 'size' | 'rotation' | 'style'> & Partial<Pick<NodeItem, 'art' | 'artSvg' | 'file' | 'imageSrc' | 'parts' | 'partsLook'>>

/** How a shape looks, `scale` times as large. */
export function lookOf(shape: NodeItem, scale = 1): ShapeLook {
  const { width, depth, height } = shape.size
  const { radius } = shape.style
  return structuredClone({
    kind: shape.kind,
    size: { width: width * scale, depth: depth * scale, height: Math.min(SHAPE_HEIGHT.most, Math.max(SHAPE_HEIGHT.least, height * scale)) },
    rotation: shape.rotation,
    style: { ...shape.style, ...(typeof radius === 'number' && { radius: radius * scale }) },
    ...(shape.art !== undefined && { art: shape.art }),
    ...(shape.artSvg !== undefined && { artSvg: shape.artSvg }),
    ...(shape.file !== undefined && { file: shape.file }),
    ...(shape.imageSrc !== undefined && { imageSrc: shape.imageSrc }),
    ...(shape.parts !== undefined && { parts: shape.parts }),
    ...(shape.partsLook !== undefined && { partsLook: shape.partsLook }),
  })
}

/** The small picture of a shape: how it looks, as large as its row has room for. `seen`: the room of the shape on the ground. Null for a zone and a text, which show nothing without their words. */
export function shapeSample(shape: NodeItem, seen: Footprint): { look: ShapeLook; room: Footprint } | null {
  if (shape.kind === 'zone' || shape.kind === 'text') return null
  const scale = Math.min(1, SHAPE_ROOM.width / seen.width, SHAPE_ROOM.depth / seen.depth)
  return { look: lookOf(shape, scale), room: { width: seen.width * scale, depth: seen.depth * scale } }
}
