import { LEGEND_GAP, legendHasRoom } from '../legendContent'

/**
 * The room the legend keeps beside Simulate's short card: in the card's SHORT form the
 * count's lines give way wherever the card with them would leave the legend under it less than its title's line
 * and one line more (64 px, the shell's own `legendHasRoom`: under that the legend is its title alone), the small
 * line about the expectations first, then the block. The count then stands in the unfolded card, as it does
 * with a what-if on the stage. A rule by measure, read as the Bottleneck view's card reads its
 * own term: nothing gives way where the legend has its rows.
 */

/** What of the count stands on the short card: the block with its small line, the block without it, nothing. */
export type Stands = 'all' | 'say' | 'none'

/** How tall the block is with its small line and without, each once it was drawn so with the words it has now. */
export interface BlockHeights {
  all?: number
  say?: number
}

/** The shell's surface the card stands on, and the legend under it on the same stage. */
const SURFACE = '.factory-card'
const LEGEND = '[data-testid="legend"]'

/**
 * Two measures of one length, each a sum of the browser's own sixty-fourths of a pixel, may differ in their last
 * digit: a room of exactly 64 px is never read as a hair under it.
 */
const HAIR = 0.01

/**
 * The legend's room under the card as the card is drawn now (`height`, in pixels), as the legend measures it
 * (`legendRoom`): from the surface's lower edge and the gap the legend keeps, down to the legend's own lower
 * edge, which stands where it stands whatever the legend shows. And how wide the surface is (`width`): what the
 * card's lines are broken at. Null where the card stands on no stage with a legend (a test, the interface
 * hidden): nothing is measured then and nothing gives way.
 */
export function roomUnderCard(): { height: number; width: number } | null {
  if (typeof document === 'undefined') return null
  const surface = document.querySelector<HTMLElement>(SURFACE)
  if (!surface) return null
  const stage = surface.offsetParent ?? surface.parentElement
  const legend = stage?.querySelector<HTMLElement>(LEGEND)?.getBoundingClientRect()
  if (!legend || !(legend.height > 0)) return null
  const box = surface.getBoundingClientRect()
  return { height: legend.bottom - box.bottom - LEGEND_GAP, width: box.width }
}

/** The stage the card and the legend stand on: what is watched for another size. Null where there is none. */
export function stageOfCard(): Element | null {
  if (typeof document === 'undefined') return null
  const surface = document.querySelector<HTMLElement>(SURFACE)
  return surface ? (surface.offsetParent ?? surface.parentElement) : null
}

/**
 * What of the count stands on the short card. `without`: the legend's room with no block in the card (null:
 * not measured); `gap`: what the card keeps between two of its parts; `known`: the block's height in each of
 * its forms. The first form that leaves the legend its rows, the fuller first. A form whose height is not known
 * yet is the answer: it is drawn so, measured before the browser paints, and asked again.
 *
 * It answers the same whichever form is drawn while it is asked (`without` is the same room then), so the
 * block never comes and goes by turns.
 */
export function standsIn(without: number | null, gap: number, known: BlockHeights): Stands {
  if (without === null) return 'all'
  for (const form of ['all', 'say'] as const) {
    const height = known[form]
    if (height === undefined || legendHasRoom(Math.floor(without - height - gap + HAIR))) return form
  }
  return 'none'
}
