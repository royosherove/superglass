import { entryOf } from '../../files/table'
import { fileWords } from '../../files/words'
import { canvasOf } from '../../model/backgroundOf'
import { insideCurlyMarks } from '../../model/line'
import { PICTURE_TILE, canvasPictureFill, canvasPictureId } from '../../model/pictureFill'
import { useCanvasPicture } from '../../remote/files'
import { useDoc } from '../../store/docStore'
import { removeCanvasPicture, setCanvasPictureTile } from '../canvas/canvasPicture'
import { Button, Field, NumberField, Row, Tooltip } from '../kit'
import { NameChip } from '../kit/NameChip'
import { oneUndoStep } from './bind'

export const CANVAS_PICTURE = 'Canvas picture'
export const TILE_SIZE = 'Tile size'
export const REMOVE_CANVAS_PICTURE = 'Remove the canvas picture'

/**
 * The rows of the picture that the drawing names for its canvas: the name of its file with "Remove", and the
 * width of one tile. They say "File not here" where the canvas draws its colour because the file is in no store
 * that this page can ask, in the answer that the stage itself got (`useCanvasPicture` asks a picture once,
 * whoever shows it), and where the word names no picture of the table. The name stands under its label, so that
 * it has the width of the panel but for "Remove" before it is cut.
 */
function Standing() {
  const settings = useDoc((s) => s.doc.settings)
  const files = useDoc((s) => s.doc.files)
  const fill = canvasPictureFill({ files }, settings)
  const name = entryOf({ files }, canvasPictureId(settings))?.name
  const { notHere } = useCanvasPicture(fill?.entry)

  return (
    <>
      <Field label={CANVAS_PICTURE} hint={fill === undefined || notHere ? fileWords.notHere : undefined} stack>
        <Row gap={2}>
          {name !== undefined && (
            <span className="insp-canvas-picture__name">
              <NameChip name={insideCurlyMarks(name)} />
            </span>
          )}
          <Tooltip content={REMOVE_CANVAS_PICTURE}>
            <Button size="sm" aria-label={REMOVE_CANVAS_PICTURE} onClick={removeCanvasPicture}>
              Remove
            </Button>
          </Tooltip>
        </Row>
      </Field>
      <Field label={TILE_SIZE}>
        <NumberField
          aria-label={TILE_SIZE}
          value={fill?.tile ?? PICTURE_TILE.usual}
          min={PICTURE_TILE.least}
          max={PICTURE_TILE.most}
          step={5}
          onChange={setCanvasPictureTile}
          {...oneUndoStep}
        />
      </Field>
    </>
  )
}

/**
 * The Design tab's rows of the canvas picture, between "Canvas colour" and "Grid size": there only while the drawing
 * names a picture for its canvas, and not in a diagram with a colour of its own, which shows no picture.
 */
export function CanvasPictureRow() {
  const named = useDoc((s) => canvasPictureId(canvasOf(s.doc)) !== undefined)
  return named ? <Standing /> : null
}
