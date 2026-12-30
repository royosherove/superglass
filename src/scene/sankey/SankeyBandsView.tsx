import { useFrame } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useMemo, useRef, type RefObject } from 'react'
import { BufferAttribute, DoubleSide, Sphere } from 'three'
import type { Mesh, MeshBasicMaterial } from 'three'
import { sankeyLaid, type SankeyLaid } from '../../geometry/sankeyLaid'
import { sankeyReach } from '../../geometry/sankeyReach'
import { backgroundOf } from '../../model/backgroundOf'
import { bandStrengthOn } from '../../model/sankeyColours'
import { sankeyStyleOf } from '../../model/sankeyStyle'
import type { ID } from '../../model/types'
import { bandHoveredDrawn } from '../../store/canvasToolsHidden'
import { useDocApart } from '../../store/shapeOnStage'
import { useUI } from '../../store/uiStore'
import { invalidate } from '../bridge'
import { FADED_ORDER } from '../edges/fade'
import { noRaycast } from '../stage/sheets/noRaycast'
import { prefersReducedMotion } from '../stage/sheets/pulse'
import { SankeyThinView } from './SankeyThinView'
import { bandArrays, bandsLit, gapsDrawn, type BandArrays, type GapDrawn } from './bandArrays'
import { fadeAfter, fadesByPoint, type FadeShare } from './bandFade'
import { useBandPointed } from './bandPointed'
import { useBandsOffStage } from './bandsOffStage'
import { useBarPointed } from './barPointed'
import { drawnAsStrongly, layerStrength } from './followsLayer'
import { thinBands } from './thinBands'

/** The bands lie under every connector and its halo, and over the sheets; the thin ones one step over the wide. */
const BANDS_ORDER = FADED_ORDER.halo - 3

/** The card paints see-through meshes by how far the middle of this sphere is: for a gap, the place where its mesh stands. */
const AT_ITS_MESH = new Sphere()

/**
 * The bands of one Sankey as flat see-through glass: the same in the flat and in the tilted view. A Sankey
 * that lies level is one mesh, `sankey-bands:<id>`. One that steps down is a mesh for each gap between two
 * columns (the first by that name, the next `sankey-bands:<id>:<n>`), each standing in the middle of its gap,
 * so the far gaps are painted before the near ones (./bandArrays.ts). Each band turns from the colour of the
 * bar it leaves to the colour of the bar it reaches, thinned by the strength at which the Sankey's style is drawn
 * on the canvas; where bands lie over each other both are seen. In a style of full strength a band hides what
 * is under it, the widest lie lowest, and a style with a hairline draws it in the same mesh. No mesh takes a press. A band that is too thin to be seen as a band is drawn beside
 * them as a line (./SankeyThinView.tsx), mounted only where the Sankey has one.
 *
 * A BAND THAT IS NOT ON THE STAGE (./bandsOffStage.ts: "show only" or a phase took a bar of it away, or the
 * band itself) is drawn neither as a band nor as a line, at once; the others lie where they lay.
 *
 * WHILE A BAR OR A BAND OF THE SANKEY IS POINTED AT, every band that is not up or down the flow from it
 * (../../geometry/sankeyReach.ts) is drawn at a share of its strength (./bandFade.ts); the change eases, and
 * is there at once for a person who asked for less motion. It ends when the pointer leaves. A picture has none
 * of it, also one that is taken while something is pointed at. A film that shows the hover of a recording fades
 * by the bar or the band that the recording holds, at once: a picture has no moment before it to ease from.
 */
export function SankeyBandsView({ id }: { id: ID }) {
  const doc = useDocApart()
  const off = useBandsOffStage(doc)
  const gaps = gapsDrawn(doc, id, off)
  const thin = thinBands(doc, id, off)
  const laid = sankeyLaid(doc, id)
  const strength = bandStrengthOn(sankeyStyleOf(laid?.sankey.style), backgroundOf(doc))
  const layer = laid?.bars[0]?.layerId
  const plain = useUI((s) => s.exporting)
  const reach = useReach(laid)
  const fade = useRef<FadeShare>({ value: 0 })
  const pointing = reach !== null

  // A capture holds no half of the change: the fade is whole or gone before its next frame is drawn, and gone once it ends.
  useLayoutEffect(() => {
    if (!plain) return
    const share = fade.current
    share.value = pointing ? 1 : 0
    return () => {
      share.value = 0
    }
  }, [plain, pointing])

  // The stage draws a frame when it is asked to: the first frame of the change is asked for here, the next by each frame until it is done.
  useEffect(() => invalidate(), [pointing])
  useFrame((_, seconds) => {
    const toward = pointing ? 1 : 0
    if (fade.current.value === toward) return
    fade.current.value = fadeAfter(fade.current.value, toward, seconds, prefersReducedMotion())
    invalidate()
  })

  return (
    <>
      {gaps.map((gap, nth) => (
        <GapMesh key={nth} name={nth === 0 ? `sankey-bands:${id}` : `sankey-bands:${id}:${nth}`} gap={gap} strength={strength} layer={layer} reach={reach} fade={fade} />
      ))}
      {thin.length > 0 && <SankeyThinView id={id} lines={thin} layer={layer} order={BANDS_ORDER + 1} />}
    </>
  )
}

/** The bands up and down the flow from the bar or the band of this Sankey that the canvas draws as pointed at; null while nothing of it is. */
function useReach(laid: SankeyLaid | undefined): ReadonlySet<ID> | null {
  const bar = useBarPointed(laid)
  const ofThePerson = useBandPointed()
  const band = useUI((s) => bandHoveredDrawn(s, ofThePerson))
  return useMemo(() => {
    const from = bar !== null ? { bar } : band !== null ? { band } : null
    const reach = laid && from ? sankeyReach(laid.bands, from) : null
    return reach && reach.size > 0 ? reach : null
  }, [laid, bar, band])
}

/**
 * The bands of one gap as one mesh that stands where the gap says.
 *
 * The numbers of the mesh are written when the drawing changes, and then only the rooms of the bands that
 * differ (./bandArrays.ts), into the buffers that the geometry holds for as long as the gap has as many
 * bands; a frame writes nothing. The bands follow the layer of the Sankey's first bar (./followsLayer.ts).
 *
 * A new reach writes how strongly each band is drawn into the rooms whose strength differs; no reach writes
 * nothing, and the share of the fade that the material reads (`fade`) decides what is seen.
 *
 * `userData` says `bands` (how many have a room) and `written` (how many rooms were written since the mesh was
 * mounted).
 */
function GapMesh({ name, gap, strength, layer, reach, fade }: { name: string; gap: GapDrawn; strength: number; layer: ID | undefined; reach: ReadonlySet<ID> | null; fade: RefObject<FadeShare> }) {
  const mesh = useRef<Mesh>(null)
  const material = useRef<MeshBasicMaterial>(null)
  const written = useRef(0)
  const { at, bands } = gap

  useLayoutEffect(() => {
    const geometry = mesh.current?.geometry
    if (!mesh.current || !geometry) return
    const held = geometry.userData.arrays as BandArrays | undefined
    const now = bandArrays(bands, held, at)
    if (now.arrays !== held) {
      geometry.userData.arrays = now.arrays
      geometry.setAttribute('position', new BufferAttribute(now.arrays.points, 3))
      geometry.setAttribute('color', new BufferAttribute(now.arrays.colours, 4))
      geometry.setIndex(new BufferAttribute(now.arrays.corners, 1))
    } else {
      if (now.points) geometry.getAttribute('position').needsUpdate = true
      if (now.colours) geometry.getAttribute('color').needsUpdate = true
      if (now.corners && geometry.index) geometry.index.needsUpdate = true
    }
    written.current += now.rooms
    mesh.current.userData = { bands: now.arrays.bands, written: written.current }
    if (now.points || now.colours || now.corners) invalidate()
  }, [bands, at])

  useLayoutEffect(() => {
    const geometry = mesh.current?.geometry
    const arrays = geometry?.userData.arrays as BandArrays | undefined
    if (!mesh.current || !geometry || !arrays) return
    const lit = bandsLit(arrays, bands, reach)
    if (lit === 0) return
    geometry.getAttribute('color').needsUpdate = true
    written.current += lit
    mesh.current.userData = { bands: arrays.bands, written: written.current }
    invalidate()
  }, [bands, at, reach])

  useLayoutEffect(() => {
    if (material.current) fadesByPoint(material.current, fade.current)
  }, [fade])

  useFrame(() => drawnAsStrongly(mesh.current, material.current, strength * layerStrength(layer)))

  return (
    <mesh ref={mesh} name={name} position={[at.x, at.y, at.z]} raycast={noRaycast} renderOrder={BANDS_ORDER} frustumCulled={false}>
      {/* A geometry of its own for each count of bands: the buffers of the one before go with it. */}
      <bufferGeometry key={bands.length} boundingSphere={AT_ITS_MESH} />
      <meshBasicMaterial ref={material} vertexColors transparent opacity={strength} depthWrite={false} side={DoubleSide} toneMapped={false} />
    </mesh>
  )
}
