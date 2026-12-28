import type { ID } from '../../model/types'
import { useDoc } from '../../store/docStore'

/**
 * THE ONE WRITER OF A SHAPE'S LINK ON THE PAGE (src/model/linkedDiagram.ts). The options of a Diagram shape write the link
 * that a person chose or typed there (src/ui/inspector/LinkedDiagram.tsx), and the question about a linked
 * address writes the address that a host named, at a person's press (./LinkedQuestion.tsx). Beside it the reader of
 * a drawing's file assigns the link of a shape, and an operation does (src/api/linkSentForShape.ts), which takes a
 * diagram of the workspace and no address.
 */

/** The shape links to `file` from here on (a path, or an address as it is kept), or to nothing: one undo step. */
export function setLink(nodeId: ID, file: string | undefined): void {
  useDoc.getState().apply((draft) => {
    const node = draft.nodes[nodeId]
    if (!node) return
    if (file === undefined) delete node.linkedDiagram
    else node.linkedDiagram = file
  })
}
