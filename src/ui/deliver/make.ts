import { designDocument, documentHtml, documentMarkdown, drawingTold, picturesAsked } from '../../api/document'
import type { DesignDocument, DocumentTold } from '../../api/document'
import { officialArtSettled } from '../../art'
import { hearingWhatADocumentLeavesOut } from '../../art/drawn'
import type { Hears } from '../../art/drawn'
import { toast } from '../../commands/context'
import { diagramAsDocument, flattenToRoot } from '../../model/diagrams'
import { documentAsDrawn } from '../../model/linkedDiagram'
import type { ArchDocument } from '../../model/types'
import { useWorkspaceNames } from '../linkedDiagram/workspaceNames'

/**
 * The design document of a drawing as the page makes it: the one pure function, then each picture it asks for
 * by the export's own `renderSvg` (the drawing from above; no stage is touched), then its two writings. A
 * picture names a shape as the stage draws it (`documentAsDrawn`); the text says a name as the drawing has it.
 */
export interface MadeDocument {
  document: DesignDocument
  html: string
  markdown: string
}

/** The drawing a picture shows: the main diagram, or one inside a shape as a drawing of its own; null where it is gone. */
const shownIn = (doc: ArchDocument, diagram: string | null): ArchDocument | null => (diagram === null ? flattenToRoot(doc) : diagramAsDocument(doc, diagram))

/**
 * Every picture the document asks for, as SVG, by its key. Every layer asked for is drawn, hidden or not: the
 * document tells them all. The label font goes into the FIRST picture alone: inside one page it serves them all.
 * `hear`: who is told of a picture that the document's table or one of its flat drawings leaves out.
 */
async function picturesOf(doc: ArchDocument, document: DesignDocument, hear: Hears): Promise<Record<string, string>> {
  const asked = picturesAsked(document).flatMap((picture, index) => {
    const shown = shownIn(doc, picture.diagram)
    return shown ? [{ picture, shown, first: index === 0 }] : []
  })
  if (asked.length === 0) return {}
  const { drawnPictures, loadSvgFonts, renderSvg, solidPictures } = await import('../../export/svg')
  await loadSvgFonts()
  // A picture of the app that comes later is waited for, in every diagram: where it cannot be had the document is made without it.
  await officialArtSettled(doc)
  // The document is shown by a page of this browser (the print's frame): its SVG pictures are asked of the room first,
  // and its texts hold the room's pixels at the size of each picture's place. One table for the whole document: what
  // it holds of written pictures is bounded in all, not a picture of the document at a time.
  const drawn = await drawnPictures(asked.map(({ shown }) => shown), hear)
  const pictures: Record<string, string> = {}
  for (const { picture, shown, first } of asked) {
    const layerIds = picture.layer === undefined ? shown.layers.map((layer) => layer.id) : [picture.layer]
    pictures[picture.key] = renderSvg(shown, { layerIds, embedFont: first, solidPictures: await solidPictures(shown), drawnPictures: drawn, tell: hear }).svg
  }
  return pictures
}

/**
 * Makes the document of `doc` as its caller tells it: the moment, the sections wanted, where it is made, the phase it
 * is of (its pictures draw that phase). A picture of the drawing that its pictures leave out is said once, when
 * they are made.
 */
export async function makeDocument(doc: ArchDocument, told: DocumentTold): Promise<MadeDocument> {
  const document = designDocument(doc, told)
  const drawn = documentAsDrawn(drawingTold(doc, told), useWorkspaceNames.getState().names)
  const { made: pictures, leftOut } = await hearingWhatADocumentLeavesOut((hear) => picturesOf(drawn, document, hear))
  if (leftOut !== '') toast(leftOut, 'info')
  return { document, html: documentHtml(document, pictures), markdown: documentMarkdown(document) }
}
