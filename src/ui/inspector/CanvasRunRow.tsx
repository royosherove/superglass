import { laySettings, turnCanvasGradient, whyNoCanvasGradient } from '../../commands/defs/canvasGradientCommand'
import { REMOVE_CANVAS_GRADIENT } from '../../commands/defs/canvasGradientWords'
import { BACKGROUNDS } from '../../model/defaults'
import { canvasRun, withCanvasRun } from '../../model/fillRun'
import type { FillRunSaid, RunInSeat } from '../../model/fillRun'
import { CANVAS_COLOUR } from '../../scene/overlay/showProperties'
import { useDoc } from '../../store/docStore'
import { Button, ColorField, Field, Row, Segmented, Tooltip } from '../kit'
import { oneUndoStep } from './bind'
import { ARROWS, FIRST_COLOUR, GRADIENT_DIRECTION, NO_DIRECTION, SECOND_COLOUR } from './FillRunRow'

/** One value of the gradient written to the canvas; the other values stay as the settings say them. Nothing is written where the canvas draws none. */
function lay(said: Partial<FillRunSaid>): void {
  const { settings } = useDoc.getState().doc
  const { backgroundFrom, backgroundTo } = settings
  if (canvasRun(settings) && backgroundFrom !== undefined && backgroundTo !== undefined) laySettings(withCanvasRun(settings, { from: backgroundFrom, to: backgroundTo, ...said }))
}

/**
 * The row "Canvas colour" while the canvas has a gradient: its two colours, four arrows for its direction, and
 * "Remove", in the names and the arrows of the row "Fill" (./FillRunRow.tsx). A choice writes that one value and
 * leaves the others as the settings say them. The colour between the two is the canvas colour of the drawing and
 * is shown nowhere here; each field offers the ready colours of the canvas.
 *
 * Where the look of the drawing colours the canvas, the two colours and "Remove" wait and the row says why, in
 * the words of the command that adds a gradient to the canvas. An arrow writes no colour, so the arrows do not wait.
 */
export function CanvasRunRow({ run }: { run: RunInSeat }) {
  const waits = whyNoCanvasGradient()
  return (
    <Field label={CANVAS_COLOUR} hint={waits} stack>
      <Row wrap>
        <ColorField label={FIRST_COLOUR} value={run.stops[0].color} swatches={BACKGROUNDS} disabled={waits !== undefined} onChange={(from) => lay({ from })} {...oneUndoStep} />
        <ColorField label={SECOND_COLOUR} value={run.stops[1].color} swatches={BACKGROUNDS} disabled={waits !== undefined} onChange={(to) => lay({ to })} {...oneUndoStep} />
        <Segmented
          aria-label={GRADIENT_DIRECTION}
          size="sm"
          value={run.direction}
          options={ARROWS}
          onChange={(direction) => {
            if (direction !== NO_DIRECTION) lay({ direction })
          }}
        />
        <Tooltip content={REMOVE_CANVAS_GRADIENT}>
          <Button size="sm" aria-label={REMOVE_CANVAS_GRADIENT} disabled={waits !== undefined} onClick={turnCanvasGradient}>
            Remove
          </Button>
        </Tooltip>
      </Row>
    </Field>
  )
}
