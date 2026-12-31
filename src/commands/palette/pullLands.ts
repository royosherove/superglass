import { landPicked, landSameAgain } from '../../scene/interaction/pullWaits'
import type { WaitingPull } from '../../scene/interaction/pullWaits'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { canBeLedTo } from '../../ui/inside/ends'
import { shapeName } from '../../ui/wrap/words'
import { shapeAsPicked } from '../connectedShape'
import { copiedShapePicked } from '../defs/packs'
import type { Command } from '../registry'
import { paletteSearch, withByWords } from './model'
import type { PaletteItem, PaletteRow, Searched } from './model'
import { shapeOfRow } from './pickLands'

/**
 * THE LIST WHILE A PULLED CONNECTOR WAITS FOR ITS SHAPE. A new connector pulled out of a shape and let go on
 * empty space opens the list of commands beside that place (../../scene/interaction/pullWaits.ts keeps the
 * pull). The list then offers shapes only: its first row is the same shape again, which is what letting go made
 * before there was a list, and under it stand the shapes a connector can be led to, ordered by what is typed. A
 * pick lands its shape where the connector was let go, joined by that connector, in both interfaces.
 */

/** The id of the list's first row for a pull: no command of the registry, so nothing else can run it. */
export const SAME_SHAPE_AGAIN = 'pull.sameShapeAgain'

/** What the dialog is called while it lists the shapes for a pull. */
export const CHOOSE_A_SHAPE = 'Choose a shape to connect to'

/** What its search field says while it is empty. */
export const TYPE_A_SHAPE = 'Type a shape to connect to'

/** How far the list stands from the place the connector was let go at, and from the window's edges, in px. */
const GAP = 12

/** The commands that add a shape a connector can be led to: every shape but a zone, a text, a note and a picture. */
export function shapesToLeadTo(commands: readonly Command[]): Command[] {
  const layerId = useUI.getState().activeLayerId
  return commands.filter((command) => {
    const shape = shapeOfRow(command.id)
    return shape !== null && canBeLedTo(shapeAsPicked(shape, layerId))
  })
}

/** The first row: a shape like the one the connector was pulled out of. */
function sameShapeAgain(pull: WaitingPull): PaletteItem {
  const source = useDoc.getState().doc.nodes[pull.sourceId]
  return {
    type: 'command',
    key: SAME_SHAPE_AGAIN,
    command: { id: SAME_SHAPE_AGAIN, title: 'The same shape again', group: 'Insert', run: () => void landSameAgain(pull) },
    enabled: true,
    checked: false,
    hint: source && `A shape like ${shapeName(source)}`,
    positions: [],
    showGroup: false,
    groupName: 'Insert',
  }
}

/**
 * The list for a pull, and how many more shapes what is typed finds than it holds: the same shape again first while nothing is typed, so that Enter alone gives
 * what letting go gave, then the shapes as the list orders them. What is typed finds among the shapes alone.
 * @param shapes the commands the list offers for a pull (`shapesToLeadTo`)
 * @param recent ids of recently run commands, newest first
 */
export function searchForPull(pull: WaitingPull, shapes: readonly Command[], query: string, recent: readonly string[]): Searched<PaletteRow> {
  const { rows, byWords, more } = paletteSearch(shapes, query, recent)
  return { rows: query.trim() === '' ? [sameShapeAgain(pull), ...rows] : withByWords(rows, byWords), more }
}

/** A pick of a row of that list: its shape where the connector was let go, joined by the pulled connector. */
export function landAtPull(row: PaletteItem, pull: WaitingPull): void {
  const shape = shapeOfRow(row.command.id)
  // A copied pack's shape lands with its own picture, which is read first where it was not read yet; a pick
  // that the person called off meanwhile lands nothing.
  const copied = copiedShapePicked(row.command.id)
  if (copied)
    void copied.then((own) => {
      if (own) landPicked(pull, own)
    })
  else if (shape) landPicked(pull, shape)
  // The first row is no command of the registry: what it lands is its own to say.
  else void row.command.run()
}

/**
 * Where the list stands for a pull, as the left and the top of its box in the window: beside the place the
 * connector was let go at, on the far side of it from where the connector came, so that the list lies neither on
 * the connector nor on its shape. Where the window has no room on that side it stands on the other, and it is
 * never out of the window.
 */
export function besideThePull(
  { page, from }: Pick<WaitingPull, 'page' | 'from'>,
  list: { width: number; height: number },
  window: { width: number; height: number },
): { left: number; top: number } {
  const beside = (at: number, cameFrom: number, length: number, room: number): number => {
    const after = at + GAP
    const before = at - GAP - length
    const fitsAfter = after + length + GAP <= room
    const fitsBefore = before >= GAP
    const start = at >= cameFrom ? (fitsAfter || !fitsBefore ? after : before) : fitsBefore || !fitsAfter ? before : after
    return Math.max(GAP, Math.min(start, room - length - GAP))
  }
  return { left: beside(page.x, from.x, list.width, window.width), top: beside(page.y, from.y, list.height, window.height) }
}
