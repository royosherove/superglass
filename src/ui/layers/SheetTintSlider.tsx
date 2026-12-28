import { useShallow } from 'zustand/react/shallow'
import type { Layer } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { Slider, Tooltip } from '../kit'
import { beginSheets, endSheets, percentText, SHEETS_OFF, SOLID_STEP } from './sheetSolid'
import { SHEET_COLOUR, sheetTintLabel, sheetTintTargets, sheetTintTooltip, tintPercent, wearColour } from './sheetTint'
import { useTicks } from './ticks'

/**
 * How much more of its colour the solid sheet of a layer wears: the slider under the palette in which the colour of
 * the layer is chosen. A whole drag, or a held key, is one undo step, and the stage follows while it moves. On a row
 * that is ticked among others it sets every ticked layer whose sheet is solid. Greyed while no sheet is drawn.
 */
export function SheetTintSlider({ layer }: { layer: Layer }) {
  const off = !useDoc((s) => s.doc.settings.showLayerPlanes)
  const ticks = useTicks((s) => s.ids)
  // Shallow: the slider follows the layers it sets, not every change of a layer of the diagram.
  const targets = useDoc(useShallow((s) => sheetTintTargets(layer.id, s.doc.layers, ticks)))
  return (
    <Tooltip side="bottom" content={off ? SHEETS_OFF : sheetTintTooltip(targets.length)}>
      <span className="layers__sheet-colour" data-layers="sheet-colour">
        <Slider
          label={SHEET_COLOUR}
          value={tintPercent(layer)}
          step={SOLID_STEP}
          format={percentText}
          aria-label={sheetTintLabel(layer.name.trim() || 'this layer', targets.length)}
          disabled={off}
          onChange={(percent) => wearColour(targets, percent)}
          onChangeStart={beginSheets}
          onChangeEnd={endSheets}
        />
      </span>
    </Tooltip>
  )
}
