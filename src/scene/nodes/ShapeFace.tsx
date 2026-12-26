import { useThree } from '@react-three/fiber'
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useSyncExternalStore } from 'react'
import type { RefObject } from 'react'
import { BufferGeometry } from 'three'
import type { Camera, Group, Mesh, MeshBasicMaterial, Object3D } from 'three'
import type { DocFile } from '../../files/table'
import { ZONE_WALL, zoneWallOrders } from '../../geometry/zoneWall'
import type { CornerHanded } from '../../model/radiusWord'
import type { ID, ShapeKind, Size3 } from '../../model/types'
import { useSeatPicture } from '../../remote/files'
import { useUI } from '../../store/uiStore'
import { invalidate } from '../bridge'
import { noRaycast, ON_THE_TOP } from './constants'
import { AN_IMAGE_SHAPE, pixelsOnCard, usePicture, usePictureComes } from './imageTextures'
import { paintOpacity, usePresencePaint } from './presence'
import { holdFacePiece } from './shapeFacePiece'
import { faceNotDrawn } from './shapeFaceSays'
import { shapeFacesOn } from './shapeFaceTable'
import type { FaceSeat, FaceTwin, ShapeFaces } from './shapeFaceTable'
import { useDrawingTurn, useFacePictureShare } from './shapePictureShare'
import type { WornPicture } from './wornPicture'

/** The name of the flat piece on the top of a shape that wears a picture. */
export const SHAPE_FACE = 'shape-face'

/**
 * How far the piece lies above the top of its shape: under the line that a pen draws on that top
 * (freehandLine.ts `LINE_LIFT`) and far under a name that lies on it (labelLayout.ts `LABEL_LIFT`).
 */
const FACE_LIFT = 0.02

/** What a mesh draws until its piece is laid: nothing. */
const NO_PIECE = new BufferGeometry()

/**
 * The picture on the floor of a zone is blended and leaves the depth alone at every opacity, as the wall of the
 * zone does: no shape, connector or name inside the zone is hidden by it.
 */
const ON_A_FLOOR = { transparent: true, depthWrite: false } as const

/**
 * When the picture on the floor of a zone is drawn (`rank`: how many zones the zone is stacked on): half a step
 * after its own floor and wall, so before the floor of a zone that is stacked on it, before every line of a
 * zone and before everything at 0. Walls that are not shown change nothing of it: the floor is then drawn at 0,
 * over the picture, and what stands in the zone after both.
 */
function floorPictureOrder(rank: number): number {
  return zoneWallOrders(rank).wall + ZONE_WALL.orderStep / 2
}

/**
 * Holds the picture of `file` for every shape of the stage that wears it: the bytes through the door of the
 * canvas picture, proven by their first bytes before anything is drawn; the share of the stage, asked once a
 * frame for all of them; the load and the turn of a picture shape. It tells the table what the tops draw, and
 * the sentence of its picture where they draw nothing: the table says one sentence for all the pictures of the
 * stage (shapeFaceTable.ts). It draws nothing and says nothing itself.
 */
function FaceHolder({ file, faces, place }: { file: DocFile; faces: ShapeFaces; place: RefObject<Object3D | null> }) {
  const { src, says } = useSeatPicture(file, faceNotDrawn)
  const stands = useCallback((_holder: Object3D, camera: Camera) => faces.stands(file, camera, useUI.getState().selection.nodeIds), [faces, file])
  const { share, weighed } = useFacePictureShare(src, place, stands)
  const within = src !== undefined && share !== null && share > 0
  const picture = usePicture(within ? src : undefined, AN_IMAGE_SHAPE)
  const image = picture.status === 'ready' ? picture.image : null
  const pixels = image === null ? null : pixelsOnCard(image)
  useEffect(() => {
    if (pixels !== null) weighed(pixels)
  }, [pixels, weighed])
  const unread = within && picture.status !== 'ready' && picture.status !== 'loading'
  // A picture that the door handed over and that the stage does not draw: it gets no share of the pixels, or it cannot be read.
  const why = src === undefined ? null : share === 0 ? 'no-share' : unread ? 'unread' : null
  // A picture that turns out heavier than it asked for waits until the count has answered its true weight.
  const tooHeavy = pixels !== null && share !== null && pixels > share
  const turn = useDrawingTurn(pixels !== null && !tooHeavy ? pixels : null)
  const drawn = turn && !tooHeavy ? image : null
  // While the holder still asks (its share, the load, its turn) it says nothing: what the tops drew stays.
  const none = src === undefined || why !== null || tooHeavy
  useLayoutEffect(() => {
    if (drawn !== null) faces.shows(file, drawn)
    else if (none) faces.shows(file, null)
  }, [faces, file, drawn, none])
  // The same of its sentence: a holder that still asks leaves what the table was told of the picture.
  const undrawn = says ?? (why === null ? null : faceNotDrawn(file.name, why))
  const rests = drawn !== null || src === undefined || why !== null
  usePictureComes(useThree((state) => state.scene), !rests)
  const byShare = why === 'no-share'
  useEffect(() => faces.tells(file, rests ? { says: undrawn, byShare } : 'asks'), [faces, file, undrawn, rests, byShare])
  return null
}

interface FaceTilesProps {
  kind: ShapeKind
  size: Size3
  radius: CornerHanded | undefined
  tile: number
  twin: FaceTwin
  opacity: number
  rank: number
}

/**
 * The tiles on the top of one shape, or on the floor of one zone: one flat mesh of the piece that shapes of its
 * kind, size and tile share, with the twin that every seat of the picture shares. It is not lit, takes no
 * pointer and throws no shadow; the colour of the shape shows through the see-through parts of the picture; it
 * is as faint as its shape. On a floor it is drawn in the turn of that floor and never writes depth.
 */
function FaceTiles({ kind, size, radius, tile, twin, opacity, rank }: FaceTilesProps) {
  const mesh = useRef<Mesh>(null)
  const material = useRef<MeshBasicMaterial>(null)
  const onFloor = kind === 'zone'
  usePresencePaint((shown) => {
    const faint = opacity * shown
    if (!onFloor) paintOpacity(material.current, faint, true)
    else if (material.current && material.current.opacity !== faint) material.current.opacity = faint
  })
  const { width, depth, height } = size
  const { aspect } = twin
  useLayoutEffect(() => {
    const drawn = mesh.current
    if (drawn === null) return
    const held = holdFacePiece(kind, { width, depth, height }, tile, aspect, radius)
    drawn.geometry = held?.piece.geometry ?? NO_PIECE
    drawn.position.y = (held?.piece.y ?? 0) + FACE_LIFT
    invalidate()
    return held?.giveBack
  }, [kind, width, depth, height, tile, aspect, radius])
  return (
    <mesh ref={mesh} name={SHAPE_FACE} geometry={NO_PIECE} renderOrder={onFloor ? floorPictureOrder(rank) : 0} raycast={noRaycast}>
      <meshBasicMaterial ref={material} map={twin.map} toneMapped={false} {...ON_THE_TOP} {...(onFloor ? ON_A_FLOOR : null)} />
    </mesh>
  )
}

export interface ShapeFaceProps extends WornPicture {
  nodeId: ID
  kind: ShapeKind
  size: Size3
  /** The corners that the shape's style answers (`cornerHanded`): a radius, or cut straight. Absent: the corners of its kind. */
  radius?: CornerHanded
  /** 1, or less when the shape is dimmed or translucent: the wash of a zone, times its dimming. */
  opacity: number
  /** For a zone: how many zones it is stacked on (`stackRank`), as its body is told. */
  rank?: number
}

/**
 * The picture that a plain shape wears on its flat top, or a zone on its floor: repeated from the corner of the
 * shape at the least x and the least z, cut to the outline of the top inside its rounded edge, turning with the
 * shape. One flat mesh once the picture is drawn and none before; where it is not drawn the shape shows its
 * colour. The floor of a zone is the whole slab inside its rounded edge: the picture reaches under the wall.
 *
 * The shapes of one stage that wear one picture share its texture, its weight in the count of the stage and
 * its one sentence (shapeFaceTable.ts): one of them holds the picture for all.
 */
export const ShapeFace = memo(function ShapeFace({ nodeId, kind, size, radius, file, tile, opacity, rank = 0 }: ShapeFaceProps) {
  const stage = useThree((state) => state.scene)
  const faces = useMemo(() => shapeFacesOn(stage), [stage])
  const place = useRef<Group>(null)
  const seat = useMemo<FaceSeat>(() => ({ place, nodeId }), [nodeId])
  useLayoutEffect(() => faces.join(file, seat), [faces, file, seat])
  const holds = useSyncExternalStore(faces.watch, () => faces.holds(file, seat))
  const twin = useSyncExternalStore(faces.watch, () => faces.twinOf(file))
  return (
    <group ref={place}>
      {holds && <FaceHolder file={file} faces={faces} place={place} />}
      {twin !== null && <FaceTiles kind={kind} size={size} radius={radius} tile={tile} twin={twin} opacity={opacity} rank={rank} />}
    </group>
  )
})
