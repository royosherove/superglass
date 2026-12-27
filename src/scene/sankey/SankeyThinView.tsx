import { useFrame } from '@react-three/fiber'
import { useLayoutEffect, useRef } from 'react'
import { BufferAttribute, DoubleSide } from 'three'
import type { Mesh, MeshBasicMaterial } from 'three'
import { backgroundOf } from '../../model/backgroundOf'
import { inkFor } from '../../model/colors'
import type { ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { invalidate } from '../bridge'
import { noRaycast } from '../stage/sheets/noRaycast'
import { drawnAsStrongly, layerStrength } from './followsLayer'
import { thinArrays, thinCount, type ThinArrays, type ThinBand } from './thinBands'

/** Lays `now` into `held` where the two differ, and says whether it did. */
function laidInto(held: Float32Array | Uint32Array, now: Float32Array | Uint32Array): boolean {
  if (now.every((value, nth) => held[nth] === value)) return false
  held.set(now)
  return true
}

/**
 * The thin bands of one Sankey as one flat mesh, `sankey-thin:<id>`: a hairline for a band thinner than a
 * line, a row of dots for a band of nought (./thinBands.ts), the same in the flat and in the tilted view. It
 * is solid ink of the canvas in every style, painted at `order` (over the wide bands), and takes no press. It
 * is mounted only for a Sankey that has a thin band.
 *
 * Its numbers are worked and written when a thin line differs and not else: into the buffers it holds while
 * their sizes stay, into new ones where they change; a frame writes nothing. It follows the layer of the Sankey's first
 * bar as the wide bands do.
 *
 * `userData` says `hairlines` and `noughts` (how many bands are drawn as each) and `written` (how often its
 * numbers were handed to the card since it was mounted).
 */
export function SankeyThinView({ id, lines, layer, order }: { id: ID; lines: readonly ThinBand[]; layer: ID | undefined; order: number }) {
  const canvas = useDoc((s) => backgroundOf(s.doc))
  const mesh = useRef<Mesh>(null)
  const material = useRef<MeshBasicMaterial>(null)
  const written = useRef(0)

  useLayoutEffect(() => {
    const geometry = mesh.current?.geometry
    if (!mesh.current || !geometry) return
    mesh.current.userData = { ...thinCount(lines), written: written.current }
    // The same lines as were last written, though the bands were read anew: nothing is worked.
    const says = JSON.stringify(lines)
    if (geometry.userData.says === says) return
    geometry.userData.says = says
    const held = geometry.userData.arrays as ThinArrays | undefined
    const now = thinArrays(lines)
    let differs = true
    if (held && held.points.length === now.points.length && held.corners.length === now.corners.length) {
      const points = laidInto(held.points, now.points)
      const corners = laidInto(held.corners, now.corners)
      if (points) geometry.getAttribute('position').needsUpdate = true
      if (corners && geometry.index) geometry.index.needsUpdate = true
      differs = points || corners
    } else {
      // Buffers of another size: what the card held of this geometry goes first.
      geometry.dispose()
      geometry.userData.arrays = now
      geometry.setAttribute('position', new BufferAttribute(now.points, 3))
      geometry.setIndex(new BufferAttribute(now.corners, 1))
    }
    if (!differs) return
    mesh.current.userData.written = ++written.current
    invalidate()
  }, [lines])

  useFrame(() => drawnAsStrongly(mesh.current, material.current, layerStrength(layer)))

  return (
    <mesh ref={mesh} name={`sankey-thin:${id}`} raycast={noRaycast} renderOrder={order} frustumCulled={false}>
      <bufferGeometry />
      <meshBasicMaterial ref={material} color={inkFor(canvas)} transparent depthWrite={false} side={DoubleSide} toneMapped={false} />
    </mesh>
  )
}
