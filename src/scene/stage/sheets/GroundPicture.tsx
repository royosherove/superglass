import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useRef } from 'react'
import { PlaneGeometry } from 'three'
import type { Group, Mesh } from 'three'
import type { DocFile } from '../../../files/table'
import { fileWords } from '../../../files/words'
import { canvasOf } from '../../../model/backgroundOf'
import type { Rect2 } from '../../../model/geometry'
import { canvasPictureFill, PICTURE_TILE } from '../../../model/pictureFill'
import { useCanvasPicture } from '../../../remote/files'
import { usePartOnStage } from '../../../store/shapeOnStage'
import { AN_IMAGE_SHAPE, pixelsOnCard, usePicture, usePictureComes, useRepeatingTwin } from '../../nodes/imageTextures'
import { useCanvasPictureShare, useDrawingTurn } from '../../nodes/shapePictureShare'
import { notify } from '../../overlay/notify'
import { GRID_DROP } from './GridPlane'
import { GROUND_PICTURE, GROUND_PICTURE_PLACE, groundPictureShows } from './groundPictureShown'
import type { GroundPicturePlace } from './groundPictureShown'
import { tilesOver } from './groundTiles'
import { SHEET_RENDER_ORDER } from './LayerSheet'
import { noRaycast } from './noRaycast'
import { SHEET_DROP } from './solid'

/**
 * The canvas picture is drawn before every sheet, and the sheets before the grid. The orders between it and the
 * sheets, and every order under it, are left free: what lies under the picture is drawn before it.
 */
export const GROUND_PICTURE_RENDER_ORDER = SHEET_RENDER_ORDER - 100

/** How far the picture lies under the lowest sheet: as far as a grid lies under the plane of its layer. */
const PICTURE_DROP = SHEET_DROP + GRID_DROP

const UNIT_PLANE = new PlaneGeometry(1, 1)

interface TilesProps {
  src: string
  name: string
  box: Rect2
  height: number
  tile: number
  /** The pixels that the canvas may hold of what its stage holds. */
  within: number
  /** Hears the pixels that the card is handed, once the picture has loaded. */
  onWeighed: (pixels: number) => void
}

/**
 * The picture as tiles over the box of the ground: one flat piece that is not lit, takes no pointer and writes
 * no depth, so that the see-through parts of the picture show what lies under it. It paints no colour of its own.
 * Whether it shows is asked in every frame: a picture of the stage over another background hides it meanwhile.
 */
function Tiles({ src, name, box, height, tile, within, onWeighed }: TilesProps) {
  const mesh = useRef<Mesh>(null)
  useFrame(() => {
    if (mesh.current) mesh.current.visible = groundPictureShows()
  })
  const picture = usePicture(src, AN_IMAGE_SHAPE)
  const image = picture.status === 'ready' ? picture.image : null
  const pixels = image === null ? null : pixelsOnCard(image)
  useEffect(() => {
    if (pixels !== null) onWeighed(pixels)
  }, [pixels, onWeighed])
  const unread = picture.status !== 'ready' && picture.status !== 'loading'
  useEffect(() => {
    if (unread) notify(fileWords.canvasNotDrawn(name, 'unread'))
  }, [unread, name])
  const fits = pixels !== null && pixels <= within
  const turn = useDrawingTurn(fits ? pixels : null)
  usePictureComes(useThree((state) => state.scene), picture.status === 'loading' || (fits && !turn))
  const twin = useRepeatingTwin(turn ? image : null)
  const tiles = image === null ? null : tilesOver(box, tile, image.aspect)
  useLayoutEffect(() => {
    if (twin === null || tiles === null) return
    twin.repeat.set(tiles.repeat.x, tiles.repeat.y)
    twin.offset.set(tiles.offset.x, tiles.offset.y)
  }, [twin, tiles])
  if (twin === null || tiles === null) return null
  return (
    <mesh
      ref={mesh}
      name={GROUND_PICTURE}
      geometry={UNIT_PLANE}
      rotation-x={-Math.PI / 2}
      position={[(box.minX + box.maxX) / 2, height - PICTURE_DROP, (box.minZ + box.maxZ) / 2]}
      scale={[box.maxX - box.minX, box.maxZ - box.minZ, 1]}
      raycast={noRaycast}
      renderOrder={GROUND_PICTURE_RENDER_ORDER}
    >
      <meshBasicMaterial map={twin} transparent depthWrite={false} toneMapped={false} />
    </mesh>
  )
}

/** The picture of an entry over the ground, while the stage gives the canvas its share of the pixels that its pictures hold. */
function HeldGround({ file, box, height, tile }: { file: DocFile; box: Rect2 | null; height: number; tile: number }) {
  const place = useRef<Group>(null)
  const { src, says } = useCanvasPicture(file)
  // One sentence where the picture is not drawn, said once: the same sentence never stands twice on the page.
  useEffect(() => {
    if (says !== undefined) notify(says)
  }, [says])
  const { share, weighed } = useCanvasPictureShare(src, place)
  // Until the stage has answered the share of a picture that it may draw, the canvas waits for it.
  usePictureComes(useThree((state) => state.scene), src !== undefined && box !== null && share === null)
  const stands: GroundPicturePlace = { awaited: says === undefined && box !== null }
  return (
    <group ref={place} name={GROUND_PICTURE_PLACE} userData={stands}>
      {src !== undefined && box !== null && share !== null && share > 0 && <Tiles src={src} name={file.name} box={box} height={height} tile={tile} within={share} onWeighed={weighed} />}
    </group>
  )
}

/**
 * The picture that a drawing names for its canvas (src/model/pictureFill.ts), behind the drawing: it repeats
 * from the origin of the drawing under the lowest sheet and under the grid, as far as the ground reaches, in the
 * 3D view and in the flat view alike, with the sheets shown or not. It is the canvas: it fades with no layer and
 * stays in a picture, a film and a presented stage. It comes through the door of a picture shape and within
 * its bound; where it cannot be drawn the colour of the canvas stays and one sentence says why. A diagram
 * inside a shape that is drawn on a colour of its own shows none.
 *
 * `box`: the ground, the box of every sheet that shows; `height`: where the lowest of them lies.
 */
export function GroundPicture({ box, height }: { box: Rect2 | null; height: number }) {
  const file = usePartOnStage((drawn) => canvasPictureFill(drawn, canvasOf(drawn))?.entry)
  const tile = usePartOnStage((drawn) => canvasPictureFill(drawn, canvasOf(drawn))?.tile ?? PICTURE_TILE.usual)
  return file === undefined ? null : <HeldGround file={file} box={box} height={height} tile={tile} />
}
