import { useState } from 'react'
import { cornerRadius } from '../../geometry/outline'
import { KINDS } from '../../model/defaults'
import { answersRadius, RADIUS_BOUNDS, radiusDrawn, readRadiusWord, withRadius } from '../../model/radiusWord'
import { fromLibrary } from '../../model/shapeWords'
import type { NodeItem } from '../../model/types'
import { Button, Field, NumberField, Tooltip } from '../kit'
import { restyle } from '../shapeColours/write'
import { oneUndoStep } from './bind'
import { CORNER_RADIUS, CORNER_RADIUS_OF_SHAPES, drawnLessSays, REMOVE_CORNER_RADIUS, SQUARE_ZONE_SAYS, squareCornersSay } from './cornerRadiusWords'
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

/** The name of the kind whose corners follow the word and are square where a shape says none; nothing where no kind is so. */
const SQUARE_KIND = Object.values(KINDS).find(({ kind, size }) => answersRadius(kind) && cornerRadius(kind, size.width, size.depth) === 0)?.name

/** A shape that a 0 leaves round: it says no radius and its kind draws a round corner. */
const leftRound = (node: NodeItem): boolean => said(node) === undefined && shown(node) > 0

/**
 * One of them that the kind with square corners is named to. A ready-made shape is none: a change of its shape
 * would make it a plain outline, which the line under the row must not lead to. A zone is none: made another
 * kind it is no zone.
 */
const staysRound = (node: NodeItem): boolean => leftRound(node) && node.kind !== 'zone' && !fromLibrary(node)

/**
 * The row over the shapes whose corners follow the word. The field says the number that the file holds, or the
 * corner of the kind where a shape says none, and "Mixed" where the shapes differ in that. A number typed or
 * stepped is laid on every one of them, and "Remove", there while one of them says a radius, takes it off them:
 * both through the one writer of the word (`withRadius`), in one step of the store. Laying 0 takes the word off.
 * One line stands under the row at the most: while the stage draws one of them less round than it says, that;
 * else, after a number that is no length came through the field and one of them stays round, the name of the
 * kind with square corners, or, where what stays round is a zone, the number that draws a square corner. That try is remembered for these shapes alone, until a length lands or "Remove"
 * is pressed. The row is stacked, its label over its controls: beside the label the right bar has no room for
 * the number and the whole word of the button.
 */
function Standing({ shapes }: { shapes: readonly NodeItem[] }) {
  const ids = shapes.map((node) => node.id)
  const these = JSON.stringify(ids)
  const [tried, setTried] = useState<string>()
  // Over other shapes the try is forgotten: back over the first ones the line waits for a new try.
  if (tried !== undefined && tried !== these) setTried(undefined)
  const less = shapes.map(drawnLess).filter((drawn) => drawn !== undefined)
  const lay = (word: number | undefined, isTry = false) => {
    restyle(ids, (node) => withRadius(node.style, word))
    setTried(isTry ? these : undefined)
  }
  const hint = () => {
    if (less.length > 0) return drawnLessSays(shapes.length === 1 ? roundTo(less[0], 2) : undefined)
    if (tried !== these) return undefined
    if (SQUARE_KIND !== undefined && shapes.some(staysRound)) return squareCornersSay(SQUARE_KIND)
    return shapes.some((node) => node.kind === 'zone' && leftRound(node)) ? SQUARE_ZONE_SAYS : undefined
  }

  return (
    <Field label={CORNER_RADIUS} hint={hint()} stack>
      <NumberField
        className="insp-corner-radius__number"
        aria-label={CORNER_RADIUS_OF_SHAPES}
        value={unmix(commonNumber(shapes, shown), null)}
        min={RADIUS_BOUNDS.least}
        max={RADIUS_BOUNDS.most}
        onChange={(word) => lay(word, word <= RADIUS_BOUNDS.least)}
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
