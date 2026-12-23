import { useThree } from '@react-three/fiber'
import { useMemo, useSyncExternalStore } from 'react'
import type { DocFile } from '../../files/table'
import { PICTURE_TILE, shapeFacePicture } from '../../model/pictureFill'
import type { NodeItem } from '../../model/types'
import { usePartOnStage } from '../../store/shapeOnStage'
import { shapeFacesOn } from './shapeFaceTable'

/** The picture that a shape wears on its top, or a zone on its floor: the entry of the table of files, and the width of one tile in the units of the drawing. */
export interface WornPicture {
  file: DocFile
  tile: number
}

/**
 * The picture that the stage draws on the top of this shape or on the floor of this zone (src/model/pictureFill.ts `shapeFacePicture`), as
 * the file says it, whether its bytes have come or not; null for a shape that draws none.
 */
export function useWornPicture(node: Pick<NodeItem, 'kind' | 'style'>): WornPicture | null {
  const file = usePartOnStage((drawn) => shapeFacePicture(drawn, node)?.entry)
  const tile = usePartOnStage((drawn) => shapeFacePicture(drawn, node)?.tile ?? PICTURE_TILE.usual)
  return useMemo(() => (file === undefined ? null : { file, tile }), [file, tile])
}

/** Whether the tops and the floors of the stage draw the picture of `file` now: false until it is drawn, and where it is not. */
export function useFaceDrawn(file: DocFile): boolean {
  const stage = useThree((state) => state.scene)
  const faces = useMemo(() => shapeFacesOn(stage), [stage])
  return useSyncExternalStore(faces.watch, () => faces.twinOf(file) !== null)
}
