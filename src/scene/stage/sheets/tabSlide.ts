/**
 * Where along its edge a layer's name tab goes (see NameTab.tsx); how big it is, is said in geometry/layerNameTab.ts. A tab stands on the rim of
 * its sheet (namePlate.ts). When that place is out of the picture (the view is zoomed in or panned away), the tab
 * slides along the edge to the first place where all of it shows. A layer's name, and the click on it that makes the layer
 * active or brings a faded one back, is then there for as long as its edge is in view. Pure.
 */

export { roughTabWidth, TAB, tabGrowth, tabLabel } from '../../../geometry/layerNameTab'

/** A point as the camera's projection leaves it, before the divide by `w` (clip space). */
export interface ClipPoint {
  x: number
  y: number
  w: number
}

/** A rectangle of the picture in normalised device coordinates: -1 … 1 across and up. */
export interface NdcRect {
  minX: number
  maxX: number
  minY: number
  maxY: number
}

/** A point this close to the camera's own plane, or behind it, is not in the picture. */
const NEAR = 1e-6

/**
 * The part of the line from `a` to `b` that lies inside `rect` and in front of the camera, as fractions of the
 * line (from, to), or null when none of it does.
 */
export function spanInside(a: ClipPoint, b: ClipPoint, rect: NdcRect): [number, number] | null {
  let from = 0
  let to = 1
  // Each side of the rectangle is a quantity that changes evenly along the line and is positive inside.
  const sides: [number, number][] = [
    [a.x - rect.minX * a.w, b.x - rect.minX * b.w],
    [rect.maxX * a.w - a.x, rect.maxX * b.w - b.x],
    [a.y - rect.minY * a.w, b.y - rect.minY * b.w],
    [rect.maxY * a.w - a.y, rect.maxY * b.w - b.y],
    [a.w - NEAR, b.w - NEAR],
  ]
  for (const [atA, atB] of sides) {
    if (atA < 0 && atB < 0) return null
    if (atA < 0) from = Math.max(from, atA / (atA - atB))
    else if (atB < 0) to = Math.min(to, atA / (atA - atB))
  }
  return from <= to ? [from, to] : null
}

/** The picture less `inset` pixels along every side. */
export function insetFrame(width: number, height: number, inset: number): NdcRect {
  const x = Math.min((2 * inset) / Math.max(width, 1), 1)
  const y = Math.min((2 * inset) / Math.max(height, 1), 1)
  return { minX: -1 + x, maxX: 1 - x, minY: -1 + y, maxY: 1 - y }
}

export interface TabRun {
  /** The sheet's edge, from the corner the tabs hang at to the corner at its other end. */
  edge: readonly [ClipPoint, ClipPoint]
  /** The line the tabs' outer edges lie along, beside it: a tab's height out from the sheet. */
  outer: readonly [ClipPoint, ClipPoint]
  /** Length of the edge, in world units. */
  length: number
  /** How much of it the tabs take beyond their place (one tab, or the widest of a column of them), in world units. */
  run: number
  /** The part of the picture tabs are kept in. */
  frame: NdcRect
}

/**
 * How far from its corner a run of tabs starts, in world units: 0 while the corner is in the picture, then as
 * far as it takes for both lines to have come into it. The run never leaves its own edge. With none of the edge
 * in the picture it stays at the corner.
 */
export function tabSlide({ edge, outer, length, run, frame }: TabRun): number {
  const onEdge = spanInside(edge[0], edge[1], frame)
  const onOuter = spanInside(outer[0], outer[1], frame)
  if (!onEdge && !onOuter) return 0
  return Math.min(Math.max(onEdge?.[0] ?? 0, onOuter?.[0] ?? 0) * length, Math.max(0, length - run))
}
