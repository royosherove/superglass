import { asDrawn } from '../../model/shapeColours'
import type { ID, NodeItem, NodeStyle } from '../../model/types'
import { useDoc } from '../../store/docStore'

/**
 * Each shape takes the patch the rule of a shape's two colours gives IT (model/shapeColours.ts); one the rule
 * gives none is left as it is in the document. However many the shapes and however unlike their patches, it is
 * ONE undo step. Every door to a shape's colours writes through here: the chooser, the Design panel, the commands.
 */
export function patchByRule(ids: readonly ID[], rule: (node: NodeItem) => Partial<NodeStyle> | null): void {
  if (ids.length > 0) useDoc.getState().updateNodes(ids, (node) => ({ style: rule(node) ?? undefined }))
}

/** “As drawn”: these pictures get the colours they were drawn in, by the chooser's button and by the command alike. */
export function paintAsDrawn(ids: readonly ID[]): void {
  patchByRule(ids, asDrawn)
}
