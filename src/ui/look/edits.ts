import { selectedNodes } from '../../commands/context'
import { takesFont, takesIconMode } from '../../look/fields'
import type { ArchDocument, IconMode, NodeItem, ShapeFont } from '../../model/types'
import { useDoc } from '../../store/docStore'

/** The selected shapes whose words can be set in a font: text shapes and notes. */
export function selectedWords(): NodeItem[] {
  return selectedNodes().filter(takesFont)
}

/**
 * Sets the words of the selected text shapes and notes in a font, or in the usual one, which leaves no key, as
 * ONE undo step; none where every one of them is set so already.
 */
export function layFont(font: ShapeFont | undefined): void {
  const ids = selectedWords()
    .filter((node) => node.style.font !== font)
    .map((node) => node.id)
  if (ids.length === 0) return
  useDoc.getState().apply((draft) => {
    for (const id of ids) {
      const { style } = draft.nodes[id]
      if (font === undefined) delete style.font
      else style.font = font
    }
  })
}

/** The selected shapes that are drawn as an icon. */
export function selectedIcons(): NodeItem[] {
  return selectedNodes().filter(takesIconMode)
}

/** Every diagram of a drawing, wherever the document keeps it: on the stage, inside a shape, under an open one. */
function everyDiagram(doc: ArchDocument): Array<Pick<ArchDocument, 'nodes'>> {
  return [doc, ...Object.values(doc.diagrams ?? {}), ...(doc.trail ?? [])]
}

/** True where the drawing has a shape that is drawn as an icon, in any of its diagrams. */
export function drawingHasIcons(): boolean {
  return everyDiagram(useDoc.getState().doc).some((diagram) => Object.values(diagram.nodes).some(takesIconMode))
}

/**
 * Draws icons in one colour, or as they were made, which leaves no key: the selected ones, or with `everywhere`
 * every icon of every diagram of the drawing. ONE undo step; none where each of them is drawn so already.
 */
export function layIconMode(mode: IconMode | undefined, everywhere: boolean): void {
  const selected = new Set(selectedIcons().map((node) => node.id))
  const reach = (doc: ArchDocument): Array<Pick<ArchDocument, 'nodes'>> => (everywhere ? everyDiagram(doc) : [doc])
  const due = (node: NodeItem): boolean => node.style.iconMode !== mode && (everywhere ? takesIconMode(node) : selected.has(node.id))
  const { doc, apply } = useDoc.getState()
  if (!reach(doc).some((diagram) => Object.values(diagram.nodes).some(due))) return
  apply((draft) => {
    for (const diagram of reach(draft)) {
      for (const node of Object.values(diagram.nodes)) {
        if (!due(node)) continue
        if (mode === undefined) delete node.style.iconMode
        else node.style.iconMode = mode
      }
    }
  })
}
