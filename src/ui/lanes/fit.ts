import { bridge } from '../../scene/bridge'
import { freeNow, legendCornerOf } from '../../scene/stage/freeNow'
import { MOST_GIVEN } from '../../scene/stage/freePart'
import type { StagePart } from '../../scene/stage/math'

/**
 * The part of the stage beside the legend's corner: the free part less the strip from its left edge to the
 * legend's far side. Null where that strip is more than a side of the stage gives up (`MOST_GIVEN`): the
 * drawing would be fitted too small to read, and the plain fit is the better one.
 */
export function besideLegend(free: StagePart, legend: StagePart): StagePart | null {
  const left = Math.max(free.x, legend.x + legend.width)
  const width = free.x + free.width - left
  return left - free.x > free.width * MOST_GIVEN ? null : { ...free, x: left, width }
}

/**
 * The fit after "Arrange in lanes by team". The lens has just become Teams and its legend stands in the
 * stage's corner at the foot, on the left, where every lane begins: a fit keeps only the names of the layers
 * clear of a legend (`legendWithAir` of scene/stage/freePart.ts), so the lanes' first column would lie under it. The drawing is
 * fitted into the part of the stage beside the legend (the rig's `into`), one frame later: the page has drawn
 * the legend of the new lens by then. Where no legend stands (presenting, the interface hidden) it is the
 * plain fit.
 */
export function fitBesideLegend(): void {
  const camera = bridge.camera
  if (!camera) return
  requestAnimationFrame(() => {
    const stage = bridge.root?.size
    const free = stage ? (freeNow(true) ?? { x: 0, y: 0, width: stage.width, height: stage.height }) : null
    const legend = stage ? legendCornerOf(stage) : null
    const into = free && legend ? besideLegend(free, legend) : null
    camera.fit('all', into ? { into } : {})
  })
}
