import { useFrame } from '@react-three/fiber'
import { useCallback, useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import type { Rect2 } from '../../../model/geometry'
import { gridStyleOf } from '../../../model/gridLook'
import type { Color, ID, Vec2 } from '../../../model/types'
import { canvasToolsFilmed, canvasToolsHidden } from '../../../store/canvasToolsHidden'
import { useUI } from '../../../store/uiStore'
import { presenceOpacity } from '../../layerDive'
import { stageView } from '../viewState'
import { gridShader, gridUniforms } from './gridMaterial'
import type { GridUniforms } from './gridMaterial'
import { RIM_SIDES, rimSides } from './gridRim'
import { noRaycast } from './noRaycast'
import { gridColors, gridColourReads } from './palette'

/** How far under its layer's plane the grid lies, in world units: above the sheet, below everything else. */
export const GRID_DROP = 0.3
/** Sheets and grid draw before the rest of the scene's see-through things, in a fixed order, so nothing flickers. */
export const GRID_RENDER_ORDER = -5

export interface GridPlaneProps {
  /** The layer the grid lies on and fades with: the active one, or the lowest that shows for the grid of the ground. */
  layerId: ID
  /** The grid's extent in the 3D view: the sheet of its layer, or the box of every sheet that shows where it lies on the ground. */
  rect: Rect2
  /** The rim of that sheet where it has an outline of its own (sheetBox.ts, `layerRim`): the grid ends there. */
  rim?: readonly Vec2[] | null
  /** Grid step in world units. */
  step: number
  background: Color
  /** The colour and the style that the drawing says for its grid, where it says them. */
  gridColor?: Color
  gridStyle?: string
  /** The surface of the sheet that the grid lies on in the 3D view, as one colour, where it lies on a sheet. */
  sheet?: Color
  /** That sheet wears more of the colour of its layer: a colour of the grid that does not read on it gives way to the usual grid there. */
  sheetWorn?: boolean
  /** Height of its layer: where the grid lies in the 3D view. */
  elevation: number
  /** Height of the lowest visible layer: in the 2D view the grid lies under everything, like a whiteboard. */
  floor: number
  /**
   * Whether its layer has a sheet in the 3D view: the layer is visible and "Show sheets" is on. The grid
   * lies on that sheet, so where no sheet is drawn there is no grid either; the flat view's whiteboard has no
   * sheet and asks for none.
   */
  hasSheet: boolean
  /**
   * The grid of the ground, drawn under the whole drawing while the layer in hand lies higher: of the 3D view
   * alone, the flat view's whiteboard being the grid in hand.
   */
  ground?: boolean
}

/**
 * A grid of the stage: confined to `rect` in the 3D view, endless in the 2D view, and something in between while
 * the view is switching. It fades to a ghost with its layer when the camera dives through it.
 */
export function GridPlane({ layerId, rect, rim = null, step, background, gridColor, gridStyle, sheet, sheetWorn = false, elevation, floor, hasSheet, ground = false }: GridPlaneProps) {
  const mesh = useRef<THREE.Mesh>(null)
  const material = useRef<THREE.ShaderMaterial>(null)
  const shader = useMemo(() => gridShader(), [])
  const style = gridStyleOf(gridStyle)
  const dots = style === 'dots'
  const rows = style === 'scanlines'
  // The flat view's whiteboard is the bare canvas; in the 3D view the grid may lie on a sheet and reach past it.
  const looks = useMemo(() => {
    const flat = gridColors(background, gridColor)
    const gridColorOnSheet = sheetWorn && sheet && !gridColourReads(sheet, gridColor) ? undefined : gridColor
    return { flat, risen: sheet ? gridColors(background, gridColorOnSheet, sheet) : flat }
  }, [background, gridColor, sheet, sheetWorn])
  /** Lays the ink and the strengths of the view that the stage is nearer to. */
  const layLook = useCallback(
    (u: GridUniforms) => {
      const colors = stageView.flat >= 0.5 ? looks.flat : looks.risen
      u.uColor.value.set(colors.ink)
      u.uMinor.value = dots ? colors.dotMinor : colors.minor
      u.uMajor.value = dots ? colors.dotMajor : colors.major
    },
    [looks, dots],
  )

  useLayoutEffect(() => {
    if (!material.current) return
    const u = gridUniforms(material.current)
    layLook(u)
    u.uDots.value = dots ? 1 : 0
    u.uRows.value = rows ? 1 : 0
    u.uStep.value = Math.max(step, 1)
    u.uRect.value.set(rect.minX, rect.minZ, rect.maxX, rect.maxZ)
    const sides = rimSides(rim, rect).slice(0, RIM_SIDES * 3)
    u.uSides.value.set(sides)
    u.uSideCount.value = sides.length / 3
  }, [layLook, dots, rows, step, rect, rim])

  useFrame(() => {
    const plane = mesh.current
    if (!plane || !material.current) return
    const flat = stageView.flat
    // Read straight from the store: a capture may render before React has re-rendered for what it set there.
    const ui = useUI.getState()
    // The film of a recording shows the grid of the ground alone in the 3D view, also where a raised layer is in hand.
    const onSheet = hasSheet && !(canvasToolsFilmed(ui) && !ground && elevation > floor) ? 1 - flat : 0
    const opacity = canvasToolsHidden(ui) ? 0 : (ground ? onSheet : onSheet + flat) * presenceOpacity(layerId)
    plane.visible = opacity > 0.003
    if (!plane.visible) return
    const u = gridUniforms(material.current)
    layLook(u)
    u.uOpacity.value = opacity
    u.uConfine.value = 1 - flat

    let { minX, maxX, minZ, maxZ } = rect
    if (flat > 0) {
      // Cover whatever the straight-down view can see, with room to spare for the frame the camera is ahead by.
      const reach = (0.75 * Math.hypot(stageView.width, stageView.height)) / Math.max(stageView.scale, 1e-6)
      minX = Math.min(minX, stageView.targetX - reach)
      maxX = Math.max(maxX, stageView.targetX + reach)
      minZ = Math.min(minZ, stageView.targetZ - reach)
      maxZ = Math.max(maxZ, stageView.targetZ + reach)
    }
    plane.position.set((minX + maxX) / 2, elevation + (floor - elevation) * flat - GRID_DROP, (minZ + maxZ) / 2)
    plane.scale.set(maxX - minX, maxZ - minZ, 1)
  })

  return (
    <mesh ref={mesh} rotation-x={-Math.PI / 2} raycast={noRaycast} renderOrder={GRID_RENDER_ORDER}>
      <planeGeometry />
      <shaderMaterial ref={material} args={[shader]} transparent depthWrite={false} side={THREE.DoubleSide} toneMapped={false} />
    </mesh>
  )
}
