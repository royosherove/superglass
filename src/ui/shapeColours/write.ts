import { withFillChosen } from '../../model/fillRun'
import { asDrawn } from '../../model/shapeColours'
import type { ID, NodeItem, NodeStyle } from '../../model/types'
import { useDoc } from '../../store/docStore'

/**
 * Each shape takes the whole style that `styled` gives it, in ONE step of the store however many the shapes: one
 * Undo, and a word that goes off a style leaves no key behind. A shape that is given none, or the style it
 * has, is left as it is in the document. With `laysLook` the styles were laid into the look of the drawing as
 * the look lays a shape, and what it keeps beside a colour stays: no colour of them is a person's.
 */
export function restyle(ids: readonly ID[], styled: (node: NodeItem) => NodeStyle | null, laysLook = false): void {
  if (ids.length === 0) return
  useDoc.getState().apply(
    (draft) => {
      for (const id of ids) {
        const node = Object.hasOwn(draft.nodes, id) ? draft.nodes[id] : undefined
        const style = node && styled(node)
        if (style && style !== node.style) node.style = style
      }
    },
    { laysLook },
  )
}

/**
 * Each shape takes the patch the rule of a shape's two colours gives IT (model/shapeColours.ts); one the rule
 * gives none is left as it is in the document. However many the shapes and however unlike their patches, it is
 * ONE undo step. Every door to a shape's colours writes through here: the chooser, the Design panel, the commands.
 * A fill that a patch says is a colour chosen on purpose: a gradient on that fill goes off in the same step
 * (`withFillChosen` of model/fillRun.ts).
 */
export function patchByRule(ids: readonly ID[], rule: (node: NodeItem) => Partial<NodeStyle> | null): void {
  restyle(ids, (node) => {
    const patch = rule(node)
    return patch && withFillChosen(node, patch).style
  })
}

/** “As drawn”: these pictures get the colours they were drawn in, by the chooser's button and by the command alike. */
export function paintAsDrawn(ids: readonly ID[]): void {
  patchByRule(ids, asDrawn)
}
