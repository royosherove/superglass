import { drawingIsOfTheLook } from '../look/canvasLook'
import { backgroundOf, laySeen, layOwn, ownBackground, seenOnItsOwn } from '../model/backgroundOf'
import { isInsideSubDiagram } from '../model/diagrams'
import type { ArchDocument, Color } from '../model/types'
import { useDoc } from '../store/docStore'

/**
 * The canvas colour as a person changes it: the one that is seen. The swatches and the field of the Design tab, the
 * colour panel, the menus and the commands write it by `setCanvasColour`; "Only this diagram" says whether a
 * diagram inside a shape has one of its own, for the row of the Design tab and the command alike.
 */

export const ONLY_THIS_DIAGRAM = 'Only this diagram'

/** Why the canvas waits for a gradient or a picture while the diagram on the stage is drawn on a colour of its own. */
const HAS_ITS_OWN = `${ONLY_THIS_DIAGRAM} is on: turn it off first`
const NOT_INSIDE = 'Go into the diagram inside a shape first'

/** Changes the background that is seen, in one step: the one of the diagram on the stage where it has its own, else the one of the drawing. */
export function setCanvasColour(color: Color): void {
  useDoc.getState().apply((draft) => laySeen(draft, color))
}

/** Whether the diagram on the stage has a colour of its own, also while a look of the drawing covers it. */
export const hasOwnCanvas = (doc: ArchDocument): boolean => ownBackground(doc) !== undefined

/** Why "Only this diagram" cannot be turned now; nothing while it can. */
export function whyNotOnlyThis(doc: ArchDocument): string | undefined {
  if (!isInsideSubDiagram(doc)) return NOT_INSIDE
  const look = doc.settings.palette
  return look && drawingIsOfTheLook(look)
}

/**
 * On, the diagram on the stage keeps the colour that it shows, as its own; off, it shows the one of the drawing
 * again. One step of Undo either way. Answers whether it has its own now.
 */
export function turnOnlyThisDiagram(): boolean {
  const { doc, apply } = useDoc.getState()
  const id = doc.openDiagramId
  if (!id || whyNotOnlyThis(doc) !== undefined) return hasOwnCanvas(doc)
  const color = hasOwnCanvas(doc) ? undefined : backgroundOf(doc)
  apply((draft) => layOwn(draft, id, color))
  return color !== undefined
}

/** Why neither a gradient nor a picture is laid on the canvas now: it would not be seen. */
export const whyNoCanvasOfTheDrawing = (doc: ArchDocument): string | undefined => (seenOnItsOwn(doc) ? HAS_ITS_OWN : undefined)
