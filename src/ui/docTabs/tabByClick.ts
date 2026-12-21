import { toast } from '../../commands/context'
import type { ID } from '../../model/types'
import { modsOf } from '../../scene/interaction/pointer'
import { useUI } from '../../store/uiStore'
import { goInsideByPress } from '../linked/goInside'
import { openPlaceOf, whyNoPlaceOf } from './placeTabs'

/**
 * Gives the diagram inside a shape of the open diagram its tab and goes inside, as a press on the shape does.
 * Where no tab can be laid the stage stays, and no diagram is made for a shape that has none.
 */
export async function openInTabOf(nodeId: ID): Promise<void> {
  if (openPlaceOf(nodeId).key !== undefined) await goInsideByPress(nodeId, { create: false })
}

/**
 * A click that goes inside a shape (the chip in its corner, the row of its menu that opens its diagram): with
 * Ctrl held (Cmd on a Mac) the diagram inside gets its tab as well. Where it can get none the click says why
 * and the stage stays; while the stage is between two diagrams it does nothing, as a plain click does. With no
 * key held, and for a row that a key chose, it is the plain click.
 */
export function insideByClick(click: Parameters<typeof modsOf>[0] | undefined, nodeId: ID, plain: () => void): void {
  if (!click || !modsOf(click).mod) return plain()
  if (useUI.getState().diagramTransition !== null) return
  const why = whyNoPlaceOf(nodeId)
  if (why === undefined) void openInTabOf(nodeId)
  else toast(why)
}
