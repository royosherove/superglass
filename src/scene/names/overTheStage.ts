import { cubeCorner } from '../stage/cubeShown'
import type { Box } from '../factory/plateLayout'
import type { HandedToTheStage } from '../readersStage'

/** What lies over the stage of a reader, for the names: the walls that no name stands under, and the boxes under which one stands only where it has no other place (`NameStage.avoided`, `NameStage.clearAfter`). */
export interface OverTheStage {
  walls: readonly Box[]
  avoided: readonly Box[]
  clearAfter: boolean
}

const NOTHING: OverTheStage = { walls: [], avoided: [], clearAfter: false }

/**
 * Where the bar of a reader comes, and where the cube stands, a name lies only where it has no other place: in every
 * 3D view of a reader, and in the flat view of a drawing that is framed close. The boxes are the same whether the bar
 * is drawn or not, so no name moves for it. What stays over the stage whatever the reader does is a wall in a drawing
 * that is framed close; elsewhere it is one more box to avoid, and no name goes for any of them. On the canvas of the
 * app nothing is handed in, and nothing is kept clear.
 */
export function overTheStage({ close, forAPhone, stays, comes }: Readonly<HandedToTheStage>, in3d: boolean, stage: { width: number; height: number }): OverTheStage {
  const framedClose = close || forAPhone
  if (!framedClose && !(in3d && comes)) return NOTHING
  const boxesOf = (read: typeof stays): Box[] => (read?.() ?? []).map(({ left, top, right, bottom }) => ({ x: left, y: top, width: right - left, height: bottom - top }))
  const staying = boxesOf(stays)
  const cube = in3d ? cubeCorner(stage) : null
  const avoided = [...(framedClose ? [] : staying), ...boxesOf(comes), ...(cube ? [cube] : [])]
  return { walls: framedClose ? staying : [], avoided, clearAfter: !framedClose }
}
