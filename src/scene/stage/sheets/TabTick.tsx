import { Html } from '@react-three/drei'
import { Check } from 'lucide-react'
import type { ID } from '../../../model/types'
import { useDoc } from '../../../store/docStore'
import { IconButton } from '../../../ui/kit'
import { askTagMenu, untickLabel } from '../../../ui/layers/tagMenu'
import { setTick, useTicks } from '../../../ui/layers/ticks'
import '../../../ui/layers/layers.css'
import { interaction } from '../../interaction'
import { useEyeHost } from './eyeHost'
import { PAST_END, SIDE, useTabButtons } from './tabButtons'

/**
 * The tick beside the name of a ticked layer: the box of the layer's row in the list, standing on the stage, so
 * that the layers picked for one deed (a merge from the menu of one of their names) can be read off the drawing.
 * A layer is ticked there by a click on its name with Cmd held on a Mac, with Ctrl elsewhere (NameTab.tsx).
 *
 * It is there only while its layer is ticked. A button, as the eye beside it is (TabEye.tsx): a click, Enter and
 * Space untick the layer, and asked for a menu, by the other button or by the menu's key, it opens the layer's,
 * where the merge is. HTML over the canvas in the eyes' part of the page, and the editor's own: a picture, a
 * clip and a presented stage have none.
 */

/** The attribute of a tick on the stage that names its layer. */
export const TICK_ATTRIBUTE = 'data-layer-tick'

export interface TabTickProps {
  layerId: ID
  /** Where the plate ends, in the tab's own frame. */
  at: [number, number, number]
}

export function TabTick({ layerId, at }: TabTickProps) {
  const ticked = useTicks((s) => s.ids.includes(layerId))
  const layer = useDoc((s) => s.doc.layers.find((l) => l.id === layerId))
  const { onStage, pastPin } = useTabButtons(layerId)
  const host = useEyeHost()
  if (!ticked || !layer || !onStage) return null
  const [alongTab, acrossTab, above] = at
  return (
    <Html position={[alongTab + PAST_END, acrossTab, above]} portal={host} style={{ transform: `translate3d(calc(-50% + ${pastPin}px), -50%, 0)` }}>
      <IconButton
        size="sm"
        className="layers__pin--stage layers__tick--stage"
        style={{ width: SIDE, height: SIDE }}
        icon={<Check />}
        label={untickLabel(layer)}
        {...{ [TICK_ATTRIBUTE]: layerId }}
        // The press is the tick's own: unclaimed, the stage behind it would take it for a press on empty space.
        onPointerDown={(e) => interaction.claimPointer(e.nativeEvent)}
        onClick={() => setTick(layerId, false)}
        onContextMenu={(e) => {
          e.preventDefault()
          askTagMenu(layerId, { x: e.clientX, y: e.clientY })
        }}
      />
    </Html>
  )
}
