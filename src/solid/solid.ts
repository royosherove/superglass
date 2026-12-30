/**
 * The app's own solid: what a shape of parts is once built, remembered, with the two rules every solid follows.
 *
 * THE FIT: one number of scale on every axis, never a stretch. THE BASE: the shape's `size`, which is what a
 * person and a connector meet in the flat view and in 3D alike: as wide and as tall as the fitted solid, and as
 * deep as the larger of its depth and its height, so that the picture of its front lies whole on it in the flat
 * view. The solid stands in the middle of its base.
 */
import type { FileSolid, FileTable } from '../files/table'
import type { Color, NodeItem, Size3 } from '../model/types'
import { bodyModel, bodyParts } from './body'
import { buildSolid } from './build'
import type { BuildWork, BuiltSolid, SolidArrays } from './build'
import { writeParts } from './parts'
import type { ShapeParts } from './parts'

/** The three sides of a standing body: all that fitting it to a shape reads. */
export type BodyBox = Pick<SolidArrays, 'width' | 'height' | 'depth'>

/** A figure nobody gave a size is made the size of a shape: this wide and deep at the most, and this tall. */
const USUAL = { width: 120, depth: 120, height: 160 }

/** How many built solids are remembered. */
const REMEMBERED = 64

const byText = new Map<string, BuiltSolid>()
const byParts = new WeakMap<ShapeParts, BuiltSolid>()

/**
 * The solid of readable parts, built once: by the parts themselves while they are the same object (a shape in
 * the document), and by their text for parts that are read again (a paste, a file opened twice).
 *
 * `work`: what is left of the steps of a batch, for parts that an operation sends. The solid draws on it whether it
 * is built now or was remembered, so that a batch is judged alike each time; null where it would draw all that is left.
 */
export function solidOf(parts: ShapeParts): BuiltSolid
export function solidOf(parts: ShapeParts, work: BuildWork): BuiltSolid | null
export function solidOf(parts: ShapeParts, work?: BuildWork): BuiltSolid | null {
  const built = byParts.get(parts) ?? remembered(parts, work?.left ?? Infinity)
  if (!work) return built
  work.left -= built?.steps ?? work.left
  return work.left > 0 ? built : null
}

/** Finds the solid by the text of its parts, or builds it within the steps. One that was given up is not remembered. */
function remembered(parts: ShapeParts, left: number): BuiltSolid | null {
  const text = writeParts(parts)
  const known = byText.get(text)
  if (known) byText.delete(text)
  const built = known ?? buildSolid(parts, left)
  if (!built) return null
  // Asked for last, let go last.
  byText.set(text, built)
  if (byText.size > REMEMBERED) byText.delete(byText.keys().next().value as string)
  byParts.set(parts, built)
  return built
}

/**
 * The scale at which a solid is drawn. In a box that was given (a shape's size; what an operation sent): the
 * largest that keeps it inside, on the axes the box names. With none: the size of a usual shape.
 */
export function fit(solid: BodyBox, box: Partial<Size3> = {}): number {
  const within = [
    box.width === undefined ? Infinity : box.width / solid.width,
    box.height === undefined ? Infinity : box.height / solid.height,
    box.depth === undefined ? Infinity : box.depth / solid.depth,
  ].filter(Number.isFinite)
  if (within.length > 0) return Math.min(...within)
  return Math.min(USUAL.width / solid.width, USUAL.depth / solid.depth, USUAL.height / solid.height)
}

/**
 * The scale at which the picture of a solid's front lies on a shape's base, in the flat view and in every flat
 * export: the solid's fit, and less on a base that is shallower than the fitted solid is tall (a box freed with
 * Shift, a depth typed in the panel), so that the picture lies WHOLE on its base and no connector crosses it.
 * `up`: the side of the solid that the picture lays along the base's depth: its height, as its front shows it, or
 * its depth where the picture shows it from above.
 */
export function frontFit(solid: BodyBox, base: Size3, up = solid.height): number {
  return Math.min(fit(solid, base), base.depth / up)
}

/**
 * The longest side a shape may have. It is the document's own bound of a footprint side and of a height (`EXTENT`
 * of src/model/validate.ts), said a second time here because that file reads this one.
 */
const LONGEST = 100_000

/**
 * The base of a solid fitted into a box (or to a usual shape's size): the `size` its shape keeps, in whole units,
 * no side longer than a shape may have. A body that no scale fits (its sides are so near nothing that the scale
 * is no number: a stored model's box is a drawing's own claim) keeps a usual shape's base.
 */
export function baseOf(solid: BodyBox, box?: Partial<Size3>): Size3 {
  const scale = fit(solid, box)
  if (!Number.isFinite(scale)) return baseOf(USUAL)
  const whole = (n: number): number => Math.min(LONGEST, Math.max(1, Math.round(n * scale)))
  const height = whole(solid.height)
  return { width: whole(solid.width), depth: Math.max(whole(solid.depth), height), height }
}

/** The box of a stored 3D model as it stands, from what its entry says of it (its width, its depth, its height). */
export function boxOfModel(solid: FileSolid): BodyBox {
  const [width, depth, height] = solid.box
  return { width, height, depth }
}

/**
 * The box of a shape's standing body: of the solid its parts build, or of the stored 3D model it names in the
 * drawing's table of files. Null for a shape that stands by neither.
 */
export function bodyBox(node: Pick<NodeItem, 'kind' | 'parts' | 'file'>, files: FileTable | undefined): BodyBox | null {
  const parts = bodyParts(node)
  if (parts) {
    const built = solidOf(parts)
    return built.ok ? built.solid : null
  }
  const model = bodyModel(node, files)
  return model ? boxOfModel(model.solid) : null
}

/**
 * The size a shape keeps when its footprint was sized by its handles. A shape that stands by a body of its own (a
 * figure of parts, a 3D model: `files` is the drawing's table, where a model's box is) keeps its proportions: the
 * body is fitted into the new footprint and the size is the base of that, so it grows and shrinks whole, its
 * height with it. With the box freed (Shift) the footprint is taken as it is and the body is fitted inside: it is
 * then no taller than its base is deep, so that it is one size in the flat view and in 3D.
 */
export function sizedByHandles(
  node: Pick<NodeItem, 'kind' | 'parts' | 'file' | 'size'>,
  footprint: { width: number; depth: number },
  freed: boolean,
  files: FileTable | undefined,
): Partial<Size3> {
  const box = bodyBox(node, files)
  if (!box) return footprint
  return freed ? { ...footprint, height: Math.min(node.size.height, footprint.depth) } : baseOf(box, footprint)
}

/** The colour of every corner with the shape's fill where a part has none of its own. The solid's own array where every part has. */
export function paintedColours(solid: SolidArrays, fill: Color): Uint8Array {
  if (solid.unpainted.length === 0) return solid.colours
  const rgb = [1, 3, 5].map((at) => parseInt(fill.slice(at, at + 2), 16))
  const colours = solid.colours.slice()
  for (const [from, to] of solid.unpainted) {
    for (let corner = from; corner < to; corner++) colours.set(rgb, corner * 3)
  }
  return colours
}

/** What of a fill a solid's look depends on: the fill where a part takes it, nothing where every part has its colour. */
export function fillKey(solid: SolidArrays, fill: Color): string {
  return solid.unpainted.length === 0 ? '' : fill
}
