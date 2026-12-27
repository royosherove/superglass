import { backgroundOf } from '../../model/backgroundOf'
import { GRID_STYLES } from '../../model/choices'
import { isHexColor } from '../../model/colors'
import { PALETTE } from '../../model/defaults'
import { gridStyleOf } from '../../model/gridLook'
import type { GridStyle } from '../../model/types'
import { gridColors, gridColourReads } from '../../scene/stage/sheets/palette'
import { useDoc } from '../../store/docStore'
import { COLOUR_NOT_DRAWN, GRID_COLOUR, GRID_STYLE, GRID_STYLE_NAMES } from '../canvas/gridStyleSaid'
import { ColorField, Field, Row, Segmented } from '../kit'
import type { SegmentedOption } from '../kit'
import { oneUndoStep } from './bind'
import { patchSettings } from './edits'

export { COLOUR_NOT_DRAWN, GRID_COLOUR, GRID_STYLE }

const STYLES: Array<SegmentedOption<GridStyle>> = GRID_STYLES.map((value) => ({ value, label: GRID_STYLE_NAMES[value] }))

/**
 * The row "Grid style" of the Diagram panel, there while the grid is shown: lines, dots or scanlines, and at its end the
 * colour of the grid. Lines and "Auto" are the usual grid, so choosing them leaves the drawing without the setting.
 * The three styles fill the width of the panel, so the colour stands under them.
 */
export function GridLookRow() {
  const background = useDoc((s) => backgroundOf(s.doc))
  // Settings laid by a step of the store pass no reader of a file: only a hex colour is the colour of the grid, as on the stage.
  const gridColor = useDoc((s) => (isHexColor(s.doc.settings.gridColor) ? s.doc.settings.gridColor : undefined))
  const style = useDoc((s) => gridStyleOf(s.doc.settings.gridStyle))
  const drawn = gridColor === undefined || gridColourReads(background, gridColor)

  return (
    <Field label={GRID_STYLE} hint={drawn ? undefined : COLOUR_NOT_DRAWN}>
      <Row gap={2} wrap>
        <Segmented aria-label={GRID_STYLE} value={style} options={STYLES} onChange={(next) => patchSettings({ gridStyle: next === 'lines' ? undefined : next })} />
        <ColorField
          label={GRID_COLOUR}
          value={gridColor ?? 'auto'}
          swatches={PALETTE}
          allowAuto
          autoPreview={gridColors(background).ink}
          align="end"
          onChange={(color) => patchSettings({ gridColor: color === 'auto' ? undefined : color })}
          {...oneUndoStep}
        />
      </Row>
    </Field>
  )
}
