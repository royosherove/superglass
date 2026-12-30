import { CUT, cutAfter, keptInRow } from '../../../model/accountId'
import { FIRST_LAYER_NAME } from '../../../model/defaults'
import { inkFor, mix } from '../../../model/colors'
import { footprintBounds, rectUnion } from '../../../model/geometry'
import type { Rect2 } from '../../../model/geometry'
import { visibleNodes } from '../../../model/layers'
import { floorsOf } from '../../../model/layersApart'
import { lettersOf } from '../../../model/letters'
import type { ArchDocument, Color, ID, NodeItem } from '../../../model/types'
import { bundledAdvance, estimatedAdvance, UNITS_PER_EM } from '../../nodes/fontMetrics'
import { displayText } from '../../nodes/labelText'
import { LINE_HEIGHT } from '../../nodes/textFit'
import { TAB, tabGrowth } from './tabSlide'

/**
 * The names of the layers on the page of a flat view that lays them apart: what each says and where it stands. The
 * stage, its fit, its pictures and the flat files ask here, so a name says the same and stands at the same row in
 * each. In the 3D view a name hangs from its sheet (./namePlate.ts); the size of the letters, and the growth of a
 * name that would be too small to read, are the same in both.
 *
 * The names stand in one column left of everything that is drawn, each level with the middle of its row, and end
 * where the column ends: a name that grows or that is long reaches away from the drawing, never into it.
 *
 * Pure: `drawn` is the drawing with its layers where the page has them.
 */

/** The size of the letters, the height of their line, the air between a name and the drawing, and the most that a name takes of the page, in world units at the usual size. */
export const ROW_NAME = { fontSize: TAB.fontSize, height: TAB.fontSize * LINE_HEIGHT, gap: 24, widest: 240 } as const

/** What the stage calls the group that holds them. */
export const ROW_NAMES = 'row-names'

/** The ink of the names on a page of that colour: that of its words, a third of the way to the page, which still reads on every page. */
export const rowNameInk = (page: Color): Color => mix(inkFor(page), page, 0.3)

export interface RowName {
  /** The layer that the row is of; the first from the left where several lie side by side in it. */
  layer: ID
  text: string
  /** How wide it is at its usual size, and how far down the page its middle is. */
  width: number
  middle: number
}

interface Row {
  held: { id: ID; box: Rect2 }[]
  from: number
  to: number
}

/** The rows of the page from the top. Layers of one floor that lie side by side are one row; those that lie one under the other are a row each. */
function rowsOf(drawn: ArchDocument, counts: (shape: NodeItem) => boolean): Row[] {
  const boxes = new Map<ID, Rect2>()
  for (const shape of visibleNodes(drawn)) if (counts(shape)) boxes.set(shape.layerId, rectUnion(boxes.get(shape.layerId) ?? null, footprintBounds(shape)))
  const rows = floorsOf(drawn).flatMap((floor) => {
    const held = floor.flatMap((id) => (boxes.has(id) ? [{ id, box: boxes.get(id)! }] : [])).sort((a, b) => a.box.minZ - b.box.minZ)
    const ofFloor: Row[] = []
    for (const layer of held) {
      const above = ofFloor.at(-1)
      if (!above || layer.box.minZ >= above.to) ofFloor.push({ held: [layer], from: layer.box.minZ, to: layer.box.maxZ })
      else {
        above.held.push(layer)
        above.to = Math.max(above.to, layer.box.maxZ)
      }
    }
    return ofFloor
  })
  return rows.sort((a, b) => a.from - b.from)
}

/** How wide a text is at the usual size, as the letters of the label font add up. */
function widthOf(text: string): number {
  let units = 0
  for (const character of text) units += bundledAdvance(character.codePointAt(0)!, 'regular') ?? estimatedAdvance(character.codePointAt(0)!)
  return (units / UNITS_PER_EM) * ROW_NAME.fontSize
}

/** A name on one line, with the mark of a cut where it is longer than a name may be. */
function onOneLine(name: string): string {
  const letters = [...lettersOf(name)]
  return cutAfter(letters, keptInRow(letters.map(widthOf), ROW_NAME.widest, widthOf(CUT)))
}

/**
 * The names of the rows from the top, for the shapes that count. A row says the names of its layers from left to
 * right, without that of a first layer that nobody named. None where there is one row alone, and where two rows
 * overlap: no name could say which is which.
 */
export function rowNames(drawn: ArchDocument, counts: (shape: NodeItem) => boolean = () => true): RowName[] {
  const rows = rowsOf(drawn, counts)
  if (rows.length < 2 || rows.some(({ from }, at) => at > 0 && from < rows[at - 1].to)) return []
  const called = new Map(drawn.layers.map(({ id, name }) => [id, displayText(name.replace(/\s+/g, ' '))]))
  return rows.flatMap(({ held, from, to }) => {
    const across = [...held].sort((a, b) => a.box.minX - b.box.minX)
    const text = onOneLine(across.map(({ id }) => called.get(id)!).filter((name) => name !== '' && name !== FIRST_LAYER_NAME).join(', '))
    return text === '' ? [] : [{ layer: across[0].id, text, width: widthOf(text), middle: (from + to) / 2 }]
  })
}

/** How many times their usual size the names are where a world unit covers that many pixels: as a name of the 3D view, and never so large that one meets the next. */
export function rowNameGrowth(names: readonly RowName[], pixels: number): number {
  const nearest = names.reduce((least, { middle }, at) => (at === 0 ? least : Math.min(least, middle - names[at - 1].middle)), Infinity)
  return Math.min(tabGrowth(pixels), nearest / ROW_NAME.height)
}

/** The page that the names take left of a drawing that begins at `left`, that many times their usual size; null for none. */
export function rowNamesBox(names: readonly RowName[], left: number, growth: number): Rect2 | null {
  if (names.length === 0) return null
  const end = left - ROW_NAME.gap
  const half = (ROW_NAME.height * growth) / 2
  return { minX: end - Math.max(...names.map(({ width }) => width)) * growth, maxX: end, minZ: names[0].middle - half, maxZ: names[names.length - 1].middle + half }
}
