import { useRef } from 'react'
import type { CSSProperties } from 'react'
import { useShallow } from 'zustand/react/shallow'
import type { Layer } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { cx, Slider, Tooltip } from '../kit'
import {
  beginSheets,
  endSheets,
  keyStep,
  OUTLINE_ONLY,
  OUTLINE_POSITION,
  positionOf,
  positionText,
  rowSliderLabel,
  rowSliderTooltip,
  rowTargets,
  SEE_THROUGH,
  SHEETS_OFF,
  slideSheets,
  SOLID,
  SOLID_POSITION,
  SOLID_STEP,
} from './sheetSolid'
import { useTicks } from './ticks'

export interface SheetSliderProps {
  /** Where it stands (`positionOf`): hundredths, and one notch left of 0 for a sheet that is outline only. */
  position: number
  /** What is said beside it: the number as a percentage, "outline only", or "mixed". */
  text: string
  /** What it is called when it is read out. */
  label: string
  /** Called with the position while it is dragged or stepped. */
  onChange: (position: number) => void
  /** Greyed: no sheet is drawn ("Show sheets" is off), so it would change the document with nothing to see. */
  off?: boolean
}

/** How far along the track 0% stands, 0 … 1: one notch from the far left. The track's filled part begins there (layers.css). */
const ZERO_ALONG = -OUTLINE_POSITION / (SOLID_POSITION - OUTLINE_POSITION)

/**
 * How solid a sheet is: a track from "See-through" to "Solid" with the number beside it. Its far left, one
 * notch left of 0%, leaves only the sheet's outline (Home, or the Left arrow from 0%). A whole drag, or a held
 * key, is one undo step, and the stage follows while it moves.
 */
export function SheetSlider({ position, text, label, onChange, off = false }: SheetSliderProps) {
  /** A key is stepping it: where such a step lands is `keyStep`'s to say. A pointer lands where it points. */
  const byKey = useRef(false)
  return (
    <span
      className={cx('layers__solid', off && 'is-off')}
      data-layers="sheet-slider"
      style={{ '--sheet-zero': ZERO_ALONG } as CSSProperties}
      onKeyDownCapture={() => {
        byKey.current = true
      }}
      onPointerDownCapture={() => {
        byKey.current = false
      }}
    >
      <span className="layers__solid-end" aria-hidden="true">
        {SEE_THROUGH}
      </span>
      <Slider
        value={position}
        min={OUTLINE_POSITION}
        max={SOLID_POSITION}
        step={SOLID_STEP}
        showValue={false}
        format={() => text}
        aria-label={label}
        disabled={off}
        onChange={(next) => onChange(byKey.current ? keyStep(position, next) : next)}
        onChangeStart={beginSheets}
        onChangeEnd={endSheets}
      />
      <span className="layers__solid-end" aria-hidden="true">
        {SOLID}
      </span>
      <span className="layers__solid-value" data-layers="sheet-value" data-room={OUTLINE_ONLY} data-outline={text === OUTLINE_ONLY || undefined}>
        {text}
      </span>
    </span>
  )
}

/**
 * The line under a layer's row: that layer's sheet, from see-through to solid. Under the row of the layer being
 * worked on it reads as the lower half of that row; under another row (with "Sheet sliders" on) it is plain. It
 * is a row of the layers grid of its own, so that the row above it keeps its one line (and its height, which
 * the list measures when a row is dragged).
 *
 * Under a row that is ticked among others it sets every ticked layer to the one number (`rowTargets`): their
 * lines follow while it moves, and its tooltip and what is read out say how many it sets before it does.
 */
export function RowSheet({ layer, active }: { layer: Layer; active: boolean }) {
  const position = positionOf(layer)
  const name = layer.name.trim() || 'this layer'
  const off = !useDoc((s) => s.doc.settings.showLayerPlanes)
  const ticks = useTicks((s) => s.ids)
  // Shallow: the line follows the layers it sets, not every change of a layer of the diagram.
  const targets = useDoc(useShallow((s) => rowTargets(layer.id, s.doc.layers, ticks)))
  return (
    <div
      role="row"
      className={cx('layers__sheet', active && 'is-active')}
      data-layers="row-sheet"
      data-sheet-of={layer.id}
      style={{ '--layer-color': layer.color } as CSSProperties}
    >
      <span role="gridcell" className="layers__sheet-cell">
        {/* Under the line: the row it speaks of ("this layer", and its box to untick) stays in sight above it. */}
        <Tooltip side="bottom" content={off ? SHEETS_OFF : rowSliderTooltip(targets.length)}>
          <span className="layers__sheet-line">
            <SheetSlider
              position={position}
              text={positionText(position)}
              label={rowSliderLabel(name, targets.length)}
              onChange={(next) => slideSheets(targets, next)}
              off={off}
            />
          </span>
        </Tooltip>
      </span>
    </div>
  )
}
