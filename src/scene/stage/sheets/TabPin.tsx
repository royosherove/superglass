import { Html } from '@react-three/drei'
import type { CSSProperties } from 'react'
import type { ID } from '../../../model/types'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { CutPin } from '../../../ui/layers/CutPin'

/**
 * The pin of the cut beside a layer's name tab: there while that layer is held (let go on it and the view is
 * kept) or the cut is pinned at it (a click takes the cut away). See layerCut.ts.
 *
 * It is HTML over the canvas rather than a plate in the scene, as a handle's read-out is: a tab lies flat and is
 * a sliver from most viewpoints, and a pin has to be a target a pointer can be let go on. It is the editor's
 * own, so a picture or a clip of the stage has none, and neither has a stage that is being presented.
 */

/** Just past the end of the plate, level with the name. */
const PLACE: CSSProperties = { transform: 'translate3d(6px, -50%, 0)' }

/** Like a handle's read-out: over the floating bars (the overlay is at 20), under menus and dialogs (40 and up). */
const STACKING: [number, number] = [30, 30]

export interface TabPinProps {
  layerId: ID
  /** Where the plate ends, in the tab's own frame. */
  at: [number, number, number]
}

export function TabPin({ layerId, at }: TabPinProps) {
  const here = useUI((s) => (s.layerCutHeldId ?? s.layerCutId) === layerId)
  const spatial = useUI((s) => s.viewMode === '3d')
  const bare = useUI((s) => s.exporting || s.presenting)
  const name = useDoc((s) => s.doc.layers.find((l) => l.id === layerId)?.name ?? '')
  if (!here || !spatial || bare) return null
  return (
    <Html position={at} zIndexRange={STACKING} style={PLACE}>
      <CutPin layerId={layerId} name={name} where="stage" />
    </Html>
  )
}
