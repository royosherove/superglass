import { cornerRadius } from '../../geometry/outline'
import { answersRadius, RADIUS_BOUNDS, radiusDrawn, readRadiusWord, withRadius } from '../../model/radiusWord'
import type { NodeItem } from '../../model/types'
import { Button, Field, NumberField, Tooltip } from '../kit'
import { restyle } from '../shapeColours/write'
import { oneUndoStep } from './bind'
import { CORNER_RADIUS, CORNER_RADIUS_OF_SHAPES, drawnLessSays, REMOVE_CORNER_RADIUS } from './cornerRadiusWords'
import { commonNumber, roundTo, unmix } from './mixed'

/** The radius that the file holds for a shape, or nothing where it says none. */
const said = (node: NodeItem): number | undefined => readRadiusWord(node.style).radius

/** What the field says of one shape: the number of its file, or the corner that its kind draws at its size. */
const shown = (node: NodeItem): number => said(node) ?? cornerRadius(node.kind, node.size.width, node.size.depth)

/** The radius that the stage draws for a shape, where that is less than the shape says: half of its short side. */
function drawnLess(node: NodeItem): number | undefined {
  const [word, drawn] = [said(node), radiusDrawn(node.kind, node.size, node.style)]
  return word !== undefined && drawn !== undefined && drawn < word ? drawn : undefined
}

/**
 * The row over the shapes whose corners follow the word. The field says the number that the file holds, or the
 * corner of the kind where a shape says none, and "Mixed" where the shapes differ in that. A number typed or
 * stepped is laid on every one of them, and "Remove", there while one of them says a radius, takes it off them:
 * both through the one writer of the word (`withRadius`), in one step of the store. Laying 0 takes the word off.
 * The hint stands while the stage draws one of them less round than it says. The row is stacked, its label over
 * its controls: beside the label the right bar has no room for the number and the whole word of the button.
 */
function Standing({ shapes }: { shapes: readonly NodeItem[] }) {
  const ids = shapes.map((node) => node.id)
  const less = shapes.map(drawnLess).filter((drawn) => drawn !== undefined)
  const lay = (word: number | undefined) => restyle(ids, (node) => withRadius(node.style, word))

  return (
    <Field label={CORNER_RADIUS} hint={less.length > 0 ? drawnLessSays(shapes.length === 1 ? roundTo(less[0], 2) : undefined) : undefined} stack>
      <NumberField
        className="insp-corner-radius__number"
        aria-label={CORNER_RADIUS_OF_SHAPES}
        value={unmix(commonNumber(shapes, shown), null)}
        min={RADIUS_BOUNDS.least}
        max={RADIUS_BOUNDS.most}
        onChange={lay}
        {...oneUndoStep}
      />
      {shapes.some((node) => said(node) !== undefined) && (
        <Tooltip content={REMOVE_CORNER_RADIUS}>
          <Button size="sm" aria-label={REMOVE_CORNER_RADIUS} onClick={() => lay(undefined)}>
            Remove
          </Button>
        </Tooltip>
      )}
    </Field>
  )
}

/** The Design tab's row of how round the corners are, after "Border": there only while a shown shape is of a kind that answers the word. */
export function CornerRadiusRow({ nodes }: { nodes: readonly NodeItem[] }) {
  const shapes = nodes.filter((node) => answersRadius(node.kind))
  return shapes.length > 0 ? <Standing shapes={shapes} /> : null
}
