import { createElement } from 'react'
import { backgroundOf } from '../../model/backgroundOf'
import type { ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { goInsideByPress } from '../linked/goInside'
import { DiagramGlyph } from '../inspector/glyphs'
import { ShapePicture } from '../inspector/pictures'
import type { MenuActionItem, MenuItem } from '../kit'
import { contentAt, nameOf, readEnds } from './ends'
import type { EndReading, ReadOptions, Where } from './ends'
import { leaveByRow } from './outsideDoor'
import { setEndInside } from './setEndInside'
import { shapeThere } from './shapeThere'
import { goToWords, ONE_SHAPE_NOTE, OPEN_AND_SHOW, otherEnd } from './words'

/**
 * The one list of this feature, as rows of a kit menu: the row for nothing said first, then the shapes inside
 * as a drawing is read, each with its picture and name, the one that holds ticked. The bar's button, the
 * panel's fields, the stage's menu on a connector and the menu on a rim arrow's plate all show these rows, so
 * they cannot differ. Choosing a row writes the end (`setEndInside`): one undo step.
 *
 * For a connector of the diagram above the open one (a rim arrow's list, and the panel's with the diagram open)
 * one row stands before them all: "Go to {shape}", which leaves the diagram for the shape at the connector's
 * other end and writes nothing (`goOutside.ts`, by its door: nothing here loads the going).
 */

/** How large a shape's picture is in a row of a list of this feature, in pixels. */
export const PICTURE_PX = 16

/**
 * How the interface reads an end now: AI factory greys what takes no part in a run, and every shape has the name
 * and the picture that the stage draws, or will draw once a person goes to its diagram. What the app chooses is
 * named by the bar's button alone, which hands the runtime's graph in itself: nothing here loads the runtime,
 * so the stage's menu stays as light as it was.
 */
export function readingOptions(where: Where = 'open'): ReadOptions {
  return { where, factory: useUI.getState().appMode === 'factory', as: shapeThere }
}

/** The rows for one end. */
export function endRows(reading: EndReading): MenuItem[] {
  const { doc } = useDoc.getState()
  const write = (inside: ID | null) => () => {
    setEndInside(reading.edge.id, reading.end, inside, reading.where)
  }
  const rows: MenuItem[] = [
    { id: `${reading.end}.nothing`, label: reading.nothingSaid, checked: reading.said === null, onSelect: write(null) },
    { type: 'separator' },
    ...reading.rows.map(
      (row): MenuActionItem => ({
        id: `${reading.end}.${row.id}`,
        label: row.name,
        icon: createElement(ShapePicture, { node: row.drawn, background: backgroundOf(doc), size: PICTURE_PX }),
        checked: row.chosen,
        disabled: row.greyed,
        ...(row.reason ? { description: row.reason } : {}),
        onSelect: write(row.id),
      }),
    ),
  ]
  // A way out names ONE shape: said under the shapes of a hand-off, so that nobody loses the rest of the work.
  if (reading.end === 'source' && reading.role === 'flow') {
    rows.push({ type: 'separator' }, { id: `${reading.end}.note`, label: ONE_SHAPE_NOTE[0], description: ONE_SHAPE_NOTE[1], disabled: true })
  }
  return rows
}

/**
 * "Go to {shape}": leaves the open diagram for the shape at the connector's other end, in the diagram above.
 * Only for a connector of the diagram above, and only while that shape is there.
 */
function outsideRow(reading: EndReading): MenuItem[] {
  const above = reading.where === 'above' ? contentAt(useDoc.getState().doc, 'above') : null
  const kept = above?.nodes[reading.edge[otherEnd(reading.end)].nodeId]
  if (!kept) return []
  const outside = shapeThere(useDoc.getState().doc, kept)
  return [
    {
      id: `${reading.end}.outside`,
      label: goToWords(nameOf(outside)),
      icon: createElement(ShapePicture, { node: outside, background: backgroundOf(useDoc.getState().doc), size: PICTURE_PX }),
      onSelect: (click) => {
        leaveByRow({ edgeId: reading.edge.id, end: reading.end }, click)
      },
    },
    { type: 'separator' },
  ]
}

/** "Open it and show me": opens the diagram inside the shape an end is at. Only for a connector of the open diagram. */
function openRow(reading: EndReading): MenuItem[] {
  if (reading.where !== 'open') return []
  return [
    { type: 'separator' },
    {
      id: `${reading.end}.open`,
      label: OPEN_AND_SHOW,
      icon: createElement(DiagramGlyph),
      onSelect: () => {
        goInsideByPress(reading.shape.id).catch(() => {
          useUI.getState().toast('The diagram could not be opened. Try again.', 'error')
        })
      },
    },
  ]
}

/** The heading of one of two parts: which shape's inside, and which way. */
export function partHeading(reading: EndReading): string {
  return `Inside ${reading.shapeName}: ${reading.field.toLowerCase()}`
}

/**
 * The list by a selected connector: one part for each end that applies (two headed parts where both do), and
 * last "Open it and show me". The list of one end of a connector of the diagram above (a rim arrow's, a field
 * of the panel's "Ways in and out" with the diagram open) begins with "Go to {shape}".
 */
export function connectorRows(readings: readonly EndReading[]): MenuItem[] {
  if (readings.length === 0) return []
  if (readings.length === 1) return [...outsideRow(readings[0]), ...endRows(readings[0]), ...openRow(readings[0])]
  const rows: MenuItem[] = []
  readings.forEach((reading, index) => {
    if (index > 0) rows.push({ type: 'separator' })
    rows.push({ type: 'label', label: partHeading(reading) }, ...endRows(reading), ...openRow(reading).slice(1))
  })
  return rows
}

/**
 * The stage's menu on a connector: "Goes in at" and "Comes out of" as submenus with the same rows, for ONE
 * selected connector with an end at a shape that has a diagram inside. Nothing for every other connector, so
 * that its menu is what it was.
 */
export function insideRows(): MenuItem[] {
  const { selection } = useUI.getState()
  if (selection.edgeIds.length !== 1 || selection.nodeIds.length > 0) return []
  const readings = readEnds(useDoc.getState().doc, selection.edgeIds[0], readingOptions('open'))
  if (readings.length === 0) return []
  // The way in first, as the lists of a shape have it.
  const order = [...readings].sort((a, b) => (a.end === b.end ? 0 : a.end === 'target' ? -1 : 1))
  return [
    ...order.map((reading): MenuActionItem => ({ id: `inside.${reading.end}`, label: reading.field, icon: createElement(DiagramGlyph), submenu: [...endRows(reading), ...openRow(reading)] })),
    { type: 'separator' },
  ]
}
