import { Pin } from 'lucide-react'
import type { ID } from '../../model/types'
import { clearCut, cutIn, justPinnedByHold, PIN_ATTRIBUTE } from '../../scene/stage/sheets/layerCut'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { cx, IconButton } from '../kit'
import { chordOf, useRegistryVersion } from '../rail/run'
import { pinLabel } from './layerMath'
import './layers.css'

export interface CutPinProps {
  layerId: ID
  /** The layer's name, for the pin's own words. */
  name: string
  /** Where it stands: at the end of the layer's row in the pane, or beside its name tab on the stage. */
  where: 'row' | 'stage'
}

/**
 * The pin of the cut: at the end of a layer's row and beside its name tab while that layer is held or the cut
 * is pinned at it (scene/stage/sheets/layerCut.ts).
 *
 * While the layer is held it is where to let go to keep the view: the hold finds it by `data-layer-pin`. Once
 * the cut is pinned it is a button that takes the cut away. Nothing when the cut is at another layer.
 */
export function CutPin({ layerId, name, where }: CutPinProps) {
  useRegistryVersion()
  const held = useUI((s) => s.layerCutHeldId === layerId)
  const pinned = useUI((s) => s.layerCutId === layerId)
  /** The cut stands at this layer: it is the one held, or the pinned one while no other is held. */
  const here = useUI((s) => (s.layerCutHeldId ?? s.layerCutId) === layerId)
  const active = useUI((s) => s.activeLayerId === layerId)
  /** The layers beside this one that show, as one string: the pin names them, and says so again when one is hidden or shown. */
  const mates = useDoc((s) => (here ? cutIn(useUI.getState(), s.doc)?.mates.join('\n') : undefined))
  if (!here) return null
  const kept = pinned && !held
  return (
    <IconButton
      size="sm"
      className={cx('layers__pin', `layers__pin--${where}`, held && 'is-offered')}
      icon={<Pin />}
      label={pinLabel(name, held, mates ? mates.split('\n') : [])}
      // The hotkey works on the active layer, so only its pin can honestly show it.
      shortcut={kept && active ? chordOf('layer.cut') : undefined}
      active={kept}
      {...{ [PIN_ATTRIBUTE]: layerId }}
      onClick={() => {
        // Letting go of a held layer on the pin is what pinned it: that release is not a click on the pin.
        if (justPinnedByHold()) return
        clearCut()
      }}
    />
  )
}
