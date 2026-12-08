import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import type { ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import type { MenuItem } from '../kit'
import { readEnd } from './ends'
import type { EndName } from './ends'
import { InsideList } from './InsideList'
import type { OpenedBy } from './InsideList'
import { connectorRows, readingOptions } from './insideMenu'

/**
 * The list on a rim arrow's plate (a press on its ring's square, a finger's tap on it, or the stage's menu on
 * it): the rows every list of this feature shows, for a connector that lies in the diagram above the open
 * one. First "Go to {shape}", which leaves for the shape the plate names; then the row for nothing said: it
 * is how a way is taken away from inside the shape.
 *
 * A rim arrow lives in the scene, which draws no HTML: the list is a kit menu in a small root of its own at
 * the end of the page, made the first time a list is asked for and kept.
 */

let root: Root | null = null
let serial = 0
let unwatch: (() => void) | null = null

function host(): Root {
  if (!root) {
    const element = document.createElement('div')
    element.dataset.insideRimMenu = ''
    document.body.appendChild(element)
    root = createRoot(element)
  }
  return root
}

function show(items: MenuItem[], position: { x: number; y: number } | null, label: string, by: OpenedBy = 'pointer'): void {
  host().render(<InsideList key={serial} items={items} position={position} onClose={closeRimMenu} label={label} by={by} />)
}

/** Closes the list, if one is open. */
export function closeRimMenu(): void {
  unwatch?.()
  unwatch = null
  if (root) show([], null, '')
}

/** The rows for a connector of the diagram above the open one, at the end that is at the shape the person came through. */
export function rimRows(edgeId: ID, end: EndName): MenuItem[] {
  const reading = readEnd(useDoc.getState().doc, edgeId, end, readingOptions('above'))
  return reading ? connectorRows([reading]) : []
}

/** Opens the list of a rim arrow at a point of the window. False where the end no longer applies. */
export function openRimMenu(edgeId: ID, end: EndName, at: { x: number; y: number }, label: string): boolean {
  return openInsideList(rimRows(edgeId, end), at, label)
}

/**
 * Opens a list about the open diagram at a point of the window, the keyboard in it; one that keys opened
 * (a command's list) stands on its first row. False where it has no rows.
 */
export function openInsideList(items: MenuItem[], at: { x: number; y: number }, label: string, by: OpenedBy = 'pointer'): boolean {
  if (items.length === 0) return false
  closeRimMenu()
  serial += 1
  show(items, at, label, by)
  // The list is about the diagram it was opened on: should another one arrive on the stage, it closes.
  const open = useDoc.getState().doc.openDiagramId ?? null
  unwatch = useDoc.subscribe((state) => {
    if ((state.doc.openDiagramId ?? null) !== open) closeRimMenu()
  })
  return true
}
