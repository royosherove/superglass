import { Line } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { Color as ThreeColor } from 'three'
import { CONNECTOR_HALO, haloBandWidth, haloShown } from '../../look/glow'
import type { SaysGlow } from '../../look/glow'
import { breathShare } from '../../look/haloBreath'
import type { Color, Vec3 } from '../../model/types'
import { FADED_ORDER, fadeNow } from '../edges/fade'
import type { EdgeFade } from '../edges/fade'
import { haloPaint, paintHalo, tuneHaloMaterial } from '../edges/glow'
import { marchedMs, openDrawingIsLarge } from '../edges/march'
import { tuneLineMaterial } from '../edges/lineMaterial'
import type { EdgeLineObject } from '../edges/lineMaterial'
import { worldPerPixel } from '../edges/screen'
import { tintMemo } from '../edges/tint'
import { noRaycast } from '../nodes/constants'
import { CONNECTOR_HALO_NAME } from './names'
import { otherLightOnStage } from './standing'

/** Under the halo of a run and under the tie, which lie under every line. */
const STANDING_ORDER = FADED_ORDER.halo - 2
/** As deep as the halo of a run: behind the line of every connector. */
const STANDING_DEPTH_BIAS = -1

export interface ConnectorHaloProps {
  /** The style of the connector: how strongly it glows is read from it (`glowOf`). */
  style: SaysGlow
  /** The whole way of the connector as pairs of points, with no gap for its text. At least one pair. */
  way: readonly Vec3[]
  /** The colour the connector is drawn in. */
  color: Color
  /** The width its line is drawn at, in world units. */
  width: number
  /** The least width its line is drawn at, in pixels of the screen. */
  least: number
  /** A point of the connector, where the size of a screen pixel is measured. */
  anchor: Vec3
  /** What makes the line of the connector faint: its halo is as faint. */
  fade: EdgeFade
  /** The colour a lens gives the halo right now, read every frame; null while it has none. */
  tint: () => Color | null
  /** Whether the halo breathes: the style of its connector says `pulse`. A halo that is not told stands whole. */
  breathes?: boolean
}

/**
 * The standing halo of a connector whose style says glow: soft bands under its line in its own colour, never
 * dashed and with no gap at its text. It is part of the drawing, so a picture shows it. Each band is laid down as
 * the halo of a run is (edges/glow.ts), so nothing doubles where two halos cross. Its width goes by the line as
 * it is drawn this frame and has no least of its own, and it asks for no frame at rest.
 *
 * A halo that breathes is drawn at a share of that strength, never stronger: the share follows the sum of the
 * march (../edges/march.ts), whose one driver asks for the frames. It is whole on a stage whose frames are
 * stepped by hand, as a picture's are, and in a large drawing, where no step is taken.
 */
export function ConnectorHalo({ style, way, color, width, least, anchor, fade, tint, breathes = false }: ConnectorHaloProps) {
  const bands = useRef<Array<EdgeLineObject | null>>([])
  const points = useMemo(() => way.map((p): [number, number, number] => [p.x, p.y, p.z]), [way])
  const own = useMemo(() => haloPaint(color), [color])
  // The paint of a halo in the colour of a lens: made when the lens changes, not every frame.
  const lensPaint = useMemo(() => tintMemo(haloPaint), [])

  // Laid down, not blended, and not drawn until a frame has said how strong it is.
  useLayoutEffect(() => {
    for (const band of bands.current) {
      if (!band) continue
      tuneLineMaterial(band.material)
      tuneHaloMaterial(band.material)
      band.visible = false
    }
  }, [points])

  // A glow that is set, changed or taken away shows in the next frame, and so does a breath that begins or ends.
  const invalidate = useThree((state) => state.invalidate)
  useEffect(() => {
    invalidate()
    return () => invalidate()
  }, [style.glow, breathes, invalidate])

  useFrame(({ camera, size, scene, frameloop }) => {
    const behind = scene.background
    // With no background behind the scene there is nothing to glow against.
    const standing = behind instanceof ThreeColor ? haloShown(style, fadeNow(fade), otherLightOnStage()) : 0
    // Whether a halo is drawn at all is asked of its standing strength: the breath takes no halo away.
    const shown = breathes && frameloop !== 'never' && !openDrawingIsLarge() ? standing * breathShare(marchedMs()) : standing
    const tinted = tint()
    const paint = tinted === null ? own : lensPaint(tinted)
    const line = Math.max(width, least * worldPerPixel(camera, size.height, anchor))
    bands.current.forEach((band, index) => {
      if (!band) return
      const by = shown * CONNECTOR_HALO.strength * CONNECTOR_HALO.bands[index].share
      band.visible = by > 0
      if (!band.visible) return
      paintHalo(band.material, paint, behind as ThreeColor, by)
      band.material.linewidth = haloBandWidth(line, CONNECTOR_HALO.bands[index])
    })
  })

  return (
    <>
      {CONNECTOR_HALO.bands.map((band, index) => (
        <Line
          key={band.widths}
          ref={(object) => {
            bands.current[index] = object as EdgeLineObject | null
          }}
          name={CONNECTOR_HALO_NAME}
          segments
          points={points}
          color={color}
          lineWidth={width}
          worldUnits
          alphaToCoverage
          toneMapped={false}
          polygonOffset
          polygonOffsetFactor={0}
          polygonOffsetUnits={STANDING_DEPTH_BIAS}
          renderOrder={STANDING_ORDER - index}
          raycast={noRaycast}
        />
      ))}
    </>
  )
}
