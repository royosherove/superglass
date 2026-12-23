import { gradientNotDrawn, PICTURE_ROW, PICTURES_DIFFER, REMOVE_SHAPE_PICTURE, SHAPE_TILE_SIZE, showsItsColour } from '../../commands/defs/pictureFillWords'
import { entryOf } from '../../files/table'
import { fileWords } from '../../files/words'
import { shapeFillRun } from '../../model/fillRun'
import { insideCurlyMarks } from '../../model/line'
import { PICTURE_TILE, shapeFacePicture, shapePictureFill, shapePictureId, wearsPicture, withShapePicture } from '../../model/pictureFill'
import type { ID, NodeItem } from '../../model/types'
import { useSeatPicture } from '../../remote/files'
import { faceNotDrawn } from '../../scene/nodes/shapeFaceSays'
import { useDoc } from '../../store/docStore'
import { Button, Field, NumberField, Row, Tooltip } from '../kit'
import { NameChip } from '../kit/NameChip'
import { restyle } from '../shapeColours/write'
import { oneUndoStep } from './bind'
import { TILE_SIZE } from './CanvasPictureRow'
import { common, isMixed, unmix } from './mixed'

interface RowProps {
  nodes: readonly NodeItem[]
  ids: readonly ID[]
}

/**
 * The rows of the picture that the shown shapes name, for the top of a plain shape and the floor of a zone: the
 * name of its file with "Remove", and the width of one tile. The name reads "Mixed" where the shapes name unlike
 * pictures or some name none, and the width where they say unlike widths. "Remove" takes the picture off every shown shape; a width is written on
 * the shapes that name a picture and on no other. Both go through the one writer of the two words
 * (`withShapePicture`), in one step of the store.
 *
 * The rows say "File not here" where a shape names no picture of the table, and, over one picture, where the
 * stage draws the colour because the file is in no store that this page can ask: in the answer that the stage
 * itself got (`useSeatPicture` with the sentence of the tops asks a picture once, whoever shows it). A shape of
 * a kind that draws no picture keeps the words that its file says: the rows then say that it shows its colour,
 * and the width is offered only while a shown shape draws the picture. Which kinds draw one is the stage's own
 * question (`wearsPicture`).
 *
 * A shape or a zone that wears a picture of the table draws no gradient, whether the bytes of the picture have
 * come or not, while the row "Fill" goes on showing the two colours that its style says: the rows then say that
 * the gradient is not drawn. Whether a style says a gradient that its shape would draw is asked of
 * `shapeFillRun`, the question of the stage.
 */
function Standing({ nodes, ids }: RowProps) {
  const files = useDoc((s) => s.doc.files)
  const named = nodes.filter((node) => shapePictureId(node) !== undefined)
  const drawn = named.filter((node) => wearsPicture(node.kind))
  const fills = named.map((node) => shapePictureFill({ files }, node))
  const id = common(nodes, shapePictureId)
  const name = entryOf({ files }, unmix(id, undefined))?.name
  const tile = common(fills, (fill) => fill?.tile ?? PICTURE_TILE.usual)
  const { notHere } = useSeatPicture(isMixed(id) || drawn.length === 0 ? undefined : shapePictureFill({ files }, drawn[0])?.entry, faceNotDrawn)
  const says = [
    ...(fills.includes(undefined) || notHere ? [fileWords.notHere] : []),
    ...(drawn.length < named.length ? [showsItsColour(named.length - drawn.length, named.length)] : []),
    ...(nodes.some((node) => shapeFacePicture({ files }, node) !== undefined && shapeFillRun(node) !== undefined) ? [gradientNotDrawn(nodes.length)] : []),
  ]

  return (
    <>
      <Field label={PICTURE_ROW} hint={says.length > 0 ? says.join('. ') : undefined} stack>
        <Row gap={2}>
          <span className="insp-picture-fill__name">{isMixed(id) ? PICTURES_DIFFER : name !== undefined && <NameChip name={insideCurlyMarks(name)} />}</span>
          <Tooltip content={REMOVE_SHAPE_PICTURE}>
            <Button size="sm" aria-label={REMOVE_SHAPE_PICTURE} onClick={() => restyle(ids, (node) => withShapePicture(node.style, undefined))}>
              Remove
            </Button>
          </Tooltip>
        </Row>
      </Field>
      {drawn.length > 0 && (
        <Field label={TILE_SIZE}>
          <NumberField
            aria-label={SHAPE_TILE_SIZE}
            value={unmix(tile, null)}
            placeholder={PICTURES_DIFFER}
            min={PICTURE_TILE.least}
            max={PICTURE_TILE.most}
            step={5}
            onChange={(width) => restyle(ids, (node) => (shapePictureId(node) === undefined ? null : withShapePicture(node.style, shapePictureId(node), width)))}
            {...oneUndoStep}
          />
        </Field>
      )}
    </>
  )
}

/** The Design tab's rows of a picture on shapes and zones, right under "Fill": there only while a shown shape names a picture. */
export function PictureFillRow({ nodes, ids }: RowProps) {
  return nodes.some((node) => shapePictureId(node) !== undefined) ? <Standing nodes={nodes} ids={ids} /> : null
}
