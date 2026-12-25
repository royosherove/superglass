import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp } from 'lucide-react'
import type { ReactNode } from 'react'
import { takeGradientOff, whyNoGradientOn } from '../../commands/defs/gradientCommand'
import { REMOVE_GRADIENT } from '../../commands/defs/gradientWords'
import { PALETTE } from '../../model/defaults'
import { FILL_DIRECTIONS, shapeFillRun, withFillRun } from '../../model/fillRun'
import type { FillDirection, FillRunSaid } from '../../model/fillRun'
import type { ID, NodeItem } from '../../model/types'
import { Button, ColorField, Field, Row, Segmented, Tooltip } from '../kit'
import type { SegmentedOption } from '../kit'
import { restyle } from '../shapeColours/write'
import { colorProps, oneUndoStep } from './bind'
import { common, unmix } from './mixed'

export const FIRST_COLOUR = 'First colour of the gradient'
export const SECOND_COLOUR = 'Second colour of the gradient'
export const GRADIENT_DIRECTION = 'Direction of the gradient'

/** Each direction as the row draws and says it: from the side of the first colour to the side of the second. */
const DIRECTIONS: Readonly<Record<FillDirection, { icon: ReactNode; title: string }>> = {
  down: { icon: <ArrowDown />, title: 'Top to bottom' },
  right: { icon: <ArrowRight />, title: 'Left to right' },
  up: { icon: <ArrowUp />, title: 'Bottom to top' },
  left: { icon: <ArrowLeft />, title: 'Right to left' },
}

/** What the arrows are given where the shapes run in unlike directions: none of them is marked. */
export const NO_DIRECTION = ''

export const ARROWS: Array<SegmentedOption<FillDirection | typeof NO_DIRECTION>> = FILL_DIRECTIONS.map((value) => ({ value, ...DIRECTIONS[value] }))

/**
 * The row "Fill" while the fill of every selected shape has a gradient: its two colours, four arrows for its
 * direction, and "Remove". A choice writes that one value to every shape of the row and leaves the other values
 * of each as its style says them; a value that differs among the shapes reads "Mixed", and no arrow is marked
 * where the directions differ. The colour between the two is the fill of the shape and is shown nowhere here.
 * The seven controls need more room than a field leaves beside its label, so they stand in one line under it,
 * and go on in a second line where a panel is narrower than they are.
 *
 * Under a look of the drawing that coloured the fill, the two colours and "Remove" wait and the row says why, in
 * the words of the command that adds a gradient (commands/defs/gradientCommand.ts): a colour laid there would
 * take the place of the one that the shape was drawn in. An arrow writes no colour, so the arrows do not wait.
 */
export function FillRunRow({ nodes, ids }: { nodes: readonly NodeItem[]; ids: readonly ID[] }) {
  const runs = nodes.flatMap((node) => shapeFillRun(node) ?? [])
  const waits = whyNoGradientOn(nodes)
  const lay = (said: Partial<FillRunSaid>) =>
    restyle(ids, (node) => {
      const { fillFrom, fillTo } = node.style
      return shapeFillRun(node) && fillFrom !== undefined && fillTo !== undefined ? withFillRun(node.style, { from: fillFrom, to: fillTo, ...said }) : null
    })

  return (
    <Field label="Fill" hint={waits} stack>
      <Row wrap>
        <ColorField
          label={FIRST_COLOUR}
          {...colorProps(common(runs, (run) => run.stops[0].color))}
          swatches={PALETTE}
          disabled={waits !== undefined}
          onChange={(from) => lay({ from })}
          {...oneUndoStep}
        />
        <ColorField
          label={SECOND_COLOUR}
          {...colorProps(common(runs, (run) => run.stops[1].color))}
          swatches={PALETTE}
          disabled={waits !== undefined}
          onChange={(to) => lay({ to })}
          {...oneUndoStep}
        />
        <Segmented
          aria-label={GRADIENT_DIRECTION}
          size="sm"
          value={unmix(common(runs, (run) => run.direction), NO_DIRECTION)}
          options={ARROWS}
          onChange={(direction) => {
            if (direction !== NO_DIRECTION) lay({ direction })
          }}
        />
        <Tooltip content={REMOVE_GRADIENT}>
          <Button size="sm" aria-label={REMOVE_GRADIENT} disabled={waits !== undefined} onClick={() => takeGradientOff(nodes)}>
            Remove
          </Button>
        </Tooltip>
      </Row>
    </Field>
  )
}
