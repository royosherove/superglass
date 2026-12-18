import { useFrame } from '@react-three/fiber'
import { useLayoutEffect, useRef } from 'react'
import { BufferAttribute, DoubleSide } from 'three'
import type { Mesh, MeshBasicMaterial } from 'three'
import { sankeyLaid } from '../../geometry/sankeyLaid'
import { bandStrengthOn } from '../../model/sankeyColours'
import { sankeyStyleOf } from '../../model/sankeyStyle'
import type { ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { invalidate } from '../bridge'
import { FADED_ORDER } from '../edges/fade'
import { noRaycast } from '../stage/sheets/noRaycast'
import { SankeyThinView } from './SankeyThinView'
import { bandArrays, bandsDrawn, type BandArrays } from './bandArrays'
import { drawnAsStrongly, layerStrength } from './followsLayer'
import { thinBands } from './thinBands'

/** The bands lie under every connector and its halo, and over the sheets; the thin ones one step over the wide. */
const BANDS_ORDER = FADED_ORDER.halo - 3

/**
 * All bands of one Sankey as one flat see-through mesh, `sankey-bands:<id>`: the same mesh in the flat and in
 * the tilted view. Each band wears the colour of the bar it leaves, thinned by the strength at which the
 * Sankey's style is drawn on the canvas; where bands lie over each other both are seen. The mesh takes no press.
 * A band that is too thin to be seen as a band is drawn beside it as a line (./SankeyThinView.tsx), mounted only
 * where the Sankey has one.
 *
 * The numbers of the mesh are written when the drawing changes, and then only the rooms of the bands that
 * differ (./bandArrays.ts), into the buffers that the geometry holds for as long as the Sankey has as many
 * bands; a frame writes nothing. The bands follow the layer of the Sankey's first bar (./followsLayer.ts).
 *
 * `userData` says `bands` (how many have a room) and `written` (how many rooms were written since the mesh was
 * mounted).
 */
export function SankeyBandsView({ id }: { id: ID }) {
  const doc = useDoc((s) => s.doc)
  const mesh = useRef<Mesh>(null)
  const material = useRef<MeshBasicMaterial>(null)
  const written = useRef(0)

  const bands = bandsDrawn(doc, id)
  const thin = thinBands(doc, id)
  const laid = sankeyLaid(doc, id)
  const strength = bandStrengthOn(sankeyStyleOf(laid?.sankey.style), doc.settings.background)
  const layer = laid?.bars[0]?.layerId

  useLayoutEffect(() => {
    const geometry = mesh.current?.geometry
    if (!mesh.current || !geometry) return
    const held = geometry.userData.arrays as BandArrays | undefined
    const now = bandArrays(bands, held)
    if (now.arrays !== held) {
      geometry.userData.arrays = now.arrays
      geometry.setAttribute('position', new BufferAttribute(now.arrays.points, 3))
      geometry.setAttribute('color', new BufferAttribute(now.arrays.colours, 3))
      geometry.setIndex(new BufferAttribute(now.arrays.corners, 1))
    } else {
      if (now.points) geometry.getAttribute('position').needsUpdate = true
      if (now.colours) geometry.getAttribute('color').needsUpdate = true
      if (now.corners && geometry.index) geometry.index.needsUpdate = true
    }
    written.current += now.rooms
    mesh.current.userData = { bands: now.arrays.bands, written: written.current }
    if (now.points || now.colours || now.corners) invalidate()
  }, [bands])

  useFrame(() => drawnAsStrongly(mesh.current, material.current, strength * layerStrength(layer)))

  return (
    <>
      <mesh ref={mesh} name={`sankey-bands:${id}`} raycast={noRaycast} renderOrder={BANDS_ORDER} frustumCulled={false}>
        {/* A geometry of its own for each count of bands: the buffers of the one before go with it. */}
        <bufferGeometry key={bands.length} />
        <meshBasicMaterial ref={material} vertexColors transparent opacity={strength} depthWrite={false} side={DoubleSide} toneMapped={false} />
      </mesh>
      {thin.length > 0 && <SankeyThinView id={id} lines={thin} layer={layer} order={BANDS_ORDER + 1} />}
    </>
  )
}
