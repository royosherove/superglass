import { useFrame } from '@react-three/fiber'
import { Suspense, useEffect, useLayoutEffect, useRef } from 'react'
import { BufferAttribute, DoubleSide, Vector3 } from 'three'
import type { Camera, Group, Mesh, Object3D } from 'three'
import { inkFor, selectionColor } from '../../model/colors'
import { amountSaid, readSankeys } from '../../model/sankey'
import { SANKEY_PICTURE } from '../../model/sankeyStyle'
import type { Color, ID, NodeStyle } from '../../model/types'
import { getDoc, useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { invalidate } from '../bridge'
import { PICK_MARGIN, PICK_PX } from '../edges/EdgeHit'
import { FADED_ORDER } from '../edges/fade'
import { pixelScale } from '../handles/pointer'
import { interaction } from '../interaction'
import { rayAt } from '../interaction/pointer'
import { isSmall, lineWidth, nameFloor, ownSize, seenAcross } from '../names/nameRules'
import type { Pt } from '../names/nameRules'
import { FlatText } from '../nodes/NodeLabel'
import { noRaycast } from '../stage/sheets/noRaycast'
import { bandAt, bandEdges, bandsStanding, type BandEdges, type BandFound, type BandsStanding } from './bandAt'
import { edgesBeside, outlineArrays, platePlace } from './pickedOutline'

const { size: SIZE, line: LINE, platePad: PAD } = SANKEY_PICTURE.words

const FLAT: [number, number, number] = [-Math.PI / 2, 0, 0]

/** The outline is painted over the bands, wide and thin (./SankeyBandsView.tsx), and under every connector and its halo. */
const PICKED_ORDER = FADED_ORDER.halo - 1

/** How far over the band the plate with its amount lies: the band is see-through and must not be painted over the plate. */
const PLATE_OVER = 1

/** How many times its size the plate is drawn at the most, to be read: seen nearly from its edge a lying plate is read at no size. */
const PLATE_GROWS = 3

const point = new Vector3()

/** Where a place of a group of the stage is seen in a frame of this size, in pixels. */
function seenAt(stage: Object3D, camera: Camera, frame: { width: number; height: number }, x: number, y: number, z: number): Pt {
  stage.localToWorld(point.set(x, y, z)).project(camera)
  return { x: (point.x * 0.5 + 0.5) * frame.width, y: (0.5 - point.y * 0.5) * frame.height }
}

/**
 * The band of a Sankey under a pointer position (client pixels), as the stage asks at a press that nothing
 * claimed: a band with a face anywhere on its face, a band drawn as a line within the reach of a connector.
 */
function bandUnder(clientX: number, clientY: number): BandFound | null {
  const ray = rayAt(clientX, clientY)
  return ray && bandAt(bandsStanding(getDoc()), { ray, reach: (at) => Math.max(SANKEY_PICTURE.thinBand / 2 + PICK_MARGIN, PICK_PX * pixelScale(at)) })
}

/** The edges that the outline of a band runs along: its own two edges, or for a band drawn as a line the two beside it; none for a band that is not seen. */
function outlineOf(standing: readonly BandsStanding[], id: ID): BandEdges | null {
  const line = standing.flatMap(({ thin }) => thin).find((thin) => thin.id === id)
  return line ? edgesBeside(line) : bandEdges(standing, id)
}

/**
 * The bands of the Sankeys for the hand: this view says to the stage which band lies under a press
 * (./bandAt.ts), so a click anywhere on a band selects its connector, and it marks every selected band,
 * `sankey-picked:<connector>`, with a dashed outline in the colour of the selection and a plate that says its
 * amount, `sankey-amount:<connector>`, in the flat and in the tilted view, on a staircase along its slide.
 * In front of a room and in a picture the marks are not drawn. Nothing is asked or written at a frame.
 */
export function BandPicked() {
  const doc = useDoc((s) => s.doc)
  const picked = useUI((s) => s.selection.edgeIds)
  const plain = useUI((s) => s.presenting || s.exporting)
  const in3d = useUI((s) => s.viewMode === '3d')
  useEffect(() => {
    interaction.setBandProbe(bandUnder)
    return () => interaction.setBandProbe(null)
  }, [])
  if (plain || picked.length === 0) return null
  const read = readSankeys(doc)
  const standing = bandsStanding(doc)
  const canvas = doc.settings.background
  return (
    <group name="sankey-picked">
      {picked.map((id) => {
        const band = doc.edges[id]
        if (!band || !read.isBand(band)) return null
        const edges = outlineOf(standing, id)
        if (!edges) return null
        return <PickedBand key={id} id={id} edges={edges} amount={amountSaid(band.value, read.sankeyOf(id)?.unit)} canvas={canvas} style={doc.nodes[band.source.nodeId].style} in3d={in3d} />
      })}
    </group>
  )
}

/**
 * One selected band: its dashed outline, written when its edges differ and not else, and the plate with its
 * amount. The plate lies level over the band. Where its words would be seen smaller than the least size of read
 * words (the readable names' rule, ../names/nameRules.ts: the height across the line as it is seen), the plate
 * is drawn that much larger, so the amount of a picked band is read at a small zoom and in the tilted view.
 */
function PickedBand({ id, edges, amount, canvas, style, in3d }: { id: ID; edges: BandEdges; amount: string; canvas: Color; style: NodeStyle; in3d: boolean }) {
  const mesh = useRef<Mesh>(null)
  const plate = useRef<Group>(null)

  useLayoutEffect(() => {
    const geometry = mesh.current?.geometry
    if (!geometry) return
    const says = JSON.stringify(edges)
    if (geometry.userData.says === says) return
    geometry.userData.says = says
    const { points, corners } = outlineArrays(edges)
    // Buffers of another size: what the card held of this geometry goes first.
    geometry.dispose()
    geometry.setAttribute('position', new BufferAttribute(points, 3))
    geometry.setIndex(new BufferAttribute(corners, 1))
    invalidate()
  }, [edges])

  const width = lineWidth(amount, SIZE, 'bold')
  // As high as the band stands under the plate at its largest.
  const at = platePlace(edges, (width + PAD * 2) * PLATE_GROWS)
  const y = at.y + PLATE_OVER

  useFrame(({ camera, size }) => {
    const group = plate.current
    const stage = group?.parent
    if (!group || !stage) return
    const here = seenAt(stage, camera, size, at.x, y, at.z)
    const along = seenAt(stage, camera, size, at.x + 1, y, at.z)
    const up = seenAt(stage, camera, size, at.x, y, at.z - 1)
    const run = { x: along.x - here.x, y: along.y - here.y }
    const own = ownSize(SIZE, { facing: Math.hypot(run.x, run.y), seen: seenAcross(run, { x: up.x - here.x, y: up.y - here.y }) })
    const grows = isSmall(own, SIZE) && own > 0 ? Math.min(PLATE_GROWS, nameFloor(SIZE) / own) : 1
    if (group.scale.x !== grows) group.scale.setScalar(grows)
  })
  return (
    <>
      <mesh ref={mesh} name={`sankey-picked:${id}`} raycast={noRaycast} renderOrder={PICKED_ORDER} frustumCulled={false}>
        <bufferGeometry />
        <meshBasicMaterial color={selectionColor(canvas)} transparent depthWrite={false} side={DoubleSide} toneMapped={false} />
      </mesh>
      <group ref={plate} position={[at.x, y, at.z]}>
        <mesh name={`sankey-amount:${id}`} rotation={FLAT} raycast={noRaycast}>
          <planeGeometry args={[width + PAD * 2, SIZE * LINE + PAD * 2]} />
          <meshBasicMaterial color={canvas} toneMapped={false} />
        </mesh>
        <Suspense fallback={null}>
          {/* The width is measured in the usual font, so the amount is set in it whatever the font of the bar. */}
          <FlatText position={[-width / 2, 0, 0]} turn={in3d ? 0 : null} text={amount} style={{ ...style, bold: true, italic: false, font: undefined }} fontSize={SIZE} color={inkFor(canvas)} opacity={1} maxWidth={Infinity} anchorX="left" anchorY="middle" pickable={false} />
        </Suspense>
      </group>
    </>
  )
}
