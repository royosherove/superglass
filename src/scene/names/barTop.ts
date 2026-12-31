import type { SankeysRead } from '../../model/sankey'
import type { ID } from '../../model/types'
import type { Box } from '../factory/plateLayout'

/** The least box that holds every one of some points. */
export function boxRound(points: readonly { x: number; y: number }[]): Box {
  const across = points.map((point) => point.x)
  const down = points.map((point) => point.y)
  const x = Math.min(...across)
  const y = Math.min(...down)
  return { x, y, width: Math.max(...across) - x, height: Math.max(...down) - y }
}

/**
 * The box that the readable name of a bar of a Sankey is placed by: the box round the four corners of its top
 * as they are seen, where every other shape is named by its whole body. On a Sankey that steps down a bar is
 * a wall many times as high as it is thick and its bands leave it at the top: there its name is looked for.
 * Every bar is named so, so the name stands the same way at every height. None for a shape that is no bar,
 * and while a corner of the top is out of sight. Asked shape by shape, of one reading of the drawing's Sankeys.
 */
export function barTopSeen(sankeys: Pick<SankeysRead, 'sankeyOfBar'>, id: ID, top: readonly { x: number; y: number }[]): Box | null {
  if (top.length !== 4 || !sankeys.sankeyOfBar(id)) return null
  return boxRound(top)
}
