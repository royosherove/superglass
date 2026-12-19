import type { ID } from '../../../model/types'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { layersAboveCut } from '../../layerDive'
import { pageIsFilm } from '../cubeShown'
import { cutLayerOf } from './layerCut'
import { TAB } from './tabSlide'

/*
 * What the buttons at the end of a layer's name tab share (the eye, TabEye.tsx; the tick of a ticked layer,
 * TabTick.tsx): their size, where they stand past the end of the plate, and when they can be on the stage.
 */

/**
 * The side of such a button, in pixels: under the distance between the names of a stack as a diagram of eight
 * layers opens (22 px and more), so that no button lies on the button of the next layer.
 */
export const SIDE = 20

/**
 * How far past the end of the plate the middle of the first button stands, in the tab's own units along its own
 * line: the names of a stack run aslant, and a button beside the end of its plate rather than on its line would
 * lie on the end of a longer name above or beneath it.
 */
export const PAST_END = TAB.height * 0.75

/** Where the pin of the cut stands at this tab, the buttons stand this far further, in pixels: the pin's width and its gap (TabPin.tsx). */
const PAST_PIN = 32

/**
 * Whether the buttons at the end of a layer's tab can be on the stage at all (`onStage`), and how far past the
 * end of the plate they stand for the pin of the cut, in pixels (`pastPin`: nought where the cut is at another layer).
 */
export function useTabButtons(layerId: ID): { onStage: boolean; pastPin: number } {
  const stack = useDoc((s) => s.doc.layers)
  const spatial = useUI((s) => s.viewMode === '3d')
  const bare = useUI((s) => s.exporting || s.presenting || pageIsFilm(s))
  const cutAt = useUI((s) => cutLayerOf(s, { layers: stack }))
  const hiddenHere = useUI((s) => s.asideLayerIds.includes(layerId))
  // A layer the cut has taken off the stage has no tab, hidden or not; nor has a layer that is hidden in this window.
  const onStage = spatial && !bare && !hiddenHere && !layersAboveCut({ layers: stack }, cutAt).includes(layerId)
  return { onStage, pastPin: cutAt === layerId ? PAST_PIN : 0 }
}
