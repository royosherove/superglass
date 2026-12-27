import { backgroundOf } from '../../model/backgroundOf'
import { isHexColor } from '../../model/colors'
import { PALETTE } from '../../model/defaults'
import { gridColors, gridColourReads } from '../../model/gridLook'
import { useDoc } from '../../store/docStore'
import { oneUndoStep } from '../inspector/bind'
import { patchSettings } from '../inspector/edits'
import { ColorPanel, PopoverAt } from '../kit'
import { closeGridColour, useGridColour } from './colourPanel'
import { COLOUR_NOT_DRAWN, GRID_COLOUR } from './gridStyleSaid'
import './gridColourSays.css'

/**
 * "Grid colour…": the kit's colour palette in the kit's popover, where the canvas was right-clicked (asked for
 * from the list of commands or the View menu: at the middle of the stage). It offers what the swatch of the row
 * "Grid style" of the Design tab offers and writes what that writes: "Auto" is the usual grid and leaves the
 * drawing without the setting, a change is one undo step, and so is a whole drag in the system's picker. It
 * needs no side panel, so it works with a shape selected and with the interface hidden.
 */

/**
 * Writes the colour of the grid of the diagram on the stage. A hidden grid is shown in the same step, as a style
 * of the grid shows it: who chooses how the grid looks asks to see it.
 */
function drawGridIn(colour: string): void {
  const hidden = !useDoc.getState().doc.settings.showGrid
  patchSettings({ gridColor: colour === 'auto' ? undefined : colour, ...(hidden ? { showGrid: true } : {}) })
}

export default function GridColourPanel() {
  const at = useGridColour((s) => s.at)
  const background = useDoc((s) => backgroundOf(s.doc))
  // Settings laid by a step of the store pass no reader of a file: only a hex colour is the colour of the grid, as on the stage.
  const gridColor = useDoc((s) => (isHexColor(s.doc.settings.gridColor) ? s.doc.settings.gridColor : undefined))
  const drawn = gridColor === undefined || gridColourReads(background, gridColor)
  return (
    <PopoverAt position={at} onClose={closeGridColour} label={GRID_COLOUR} className="k-colorpop">
      {({ close }) => (
        <>
          <ColorPanel
            value={gridColor ?? 'auto'}
            onChange={drawGridIn}
            {...oneUndoStep}
            label={GRID_COLOUR}
            swatches={PALETTE}
            allowAuto
            autoPreview={gridColors(background).ink}
            close={close}
          />
          {!drawn && (
            <p className="gridcolour-says" role="status">
              {COLOUR_NOT_DRAWN}
            </p>
          )}
        </>
      )}
    </PopoverAt>
  )
}
