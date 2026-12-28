import { memo, useEffect, useMemo } from 'react'
import { BufferGeometry, DoubleSide, Float32BufferAttribute, Matrix4, MeshBasicMaterial } from 'three'
import type { Camera, Object3D, Scene } from 'three'
import { useShallow } from 'zustand/react/shallow'
import { canvasOf } from '../../model/backgroundOf'
import type { RunInSeat } from '../../model/fillRun'
import { useDoc } from '../../store/docStore'
import { BACKDROP, backdropBands, backdropRun, backdropShows, sameBackdrop } from './backdropBands'
import type { BackdropBands } from './backdropBands'
import { GROUND_PICTURE_RENDER_ORDER } from './sheets/GroundPicture'
import { noRaycast } from './sheets/noRaycast'

/**
 * The backdrop is drawn before every other thing of the scene: before the canvas picture, and so before the
 * sheets and the grid.
 */
export const BACKDROP_RENDER_ORDER = GROUND_PICTURE_RENDER_ORDER - 100

/** What the renderer hands the hook of an object before it draws it, as far as the backdrop reads it. */
type AtRender = (this: Object3D, renderer: unknown, scene: Scene, camera: Camera, geometry: BufferGeometry) => void

/** The triangles of a backdrop and the paint of their corners, which is not lit and tests and writes no depth. */
function drawn(bands: BackdropBands): { geometry: BufferGeometry; material: MeshBasicMaterial } {
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(bands.positions, 3))
  geometry.setAttribute('color', new Float32BufferAttribute(bands.colours, 3))
  geometry.setIndex(bands.faces)
  // Its corners are laid where the projection of a render puts them, which may turn its triangles over.
  const material = new MeshBasicMaterial({ vertexColors: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false, side: DoubleSide })
  return { geometry, material }
}

/**
 * What the backdrop does each time it is about to be drawn. Its corners are said in the units of the picture, so
 * it takes the place that the camera of this render puts on the corners of the picture: whatever the camera is,
 * wherever it stands, and however a picture of the stage has squeezed, zoomed or shifted its projection. And it
 * is drawn in this render only over the background that it is the run of (`backdropShows`): it stays visible
 * and draws no triangle otherwise, since an object that is not visible is not asked again.
 */
function atRender(bands: BackdropBands): AtRender {
  const unprojected = new Matrix4()
  return function place(_renderer, scene, camera, geometry) {
    geometry.setDrawRange(0, backdropShows(scene.background, bands.middle) ? Infinity : 0)
    this.matrixWorld.multiplyMatrices(camera.matrixWorld, unprojected.copy(camera.projectionMatrix).invert())
  }
}

/** The backdrop of one run: one geometry and one paint for as long as the run stands, let go when it leaves. */
const Bands = memo(
  function Bands({ run }: { run: RunInSeat }) {
    const bands = useMemo(() => backdropBands(run), [run])
    const made = useMemo(() => bands && { ...drawn(bands), place: atRender(bands) }, [bands])
    useEffect(
      () => () => {
        made?.geometry.dispose()
        made?.material.dispose()
      },
      [made],
    )
    if (!made) return null
    return (
      <mesh
        name={BACKDROP}
        geometry={made.geometry}
        material={made.material}
        dispose={null}
        renderOrder={BACKDROP_RENDER_ORDER}
        frustumCulled={false}
        matrixAutoUpdate={false}
        matrixWorldAutoUpdate={false}
        raycast={noRaycast}
        onBeforeRender={made.place}
      />
    )
  },
  (was, now) => sameBackdrop(was.run, now.run),
)

/**
 * The canvas of a drawing that runs from one colour into another (src/model/fillRun.ts): the run fills the
 * picture behind everything like a sky, in the flat view and in the 3D view alike. It does not turn or zoom with
 * the drawing and has no edge. The colour of the scene stays the one colour of the canvas, the middle of the
 * run, and whatever reads it reads it as ever. Nothing is mounted where the canvas is one colour.
 */
export function Backdrop() {
  const canvas = useDoc(useShallow((s) => canvasOf(s.doc)))
  const run = useMemo(() => backdropRun(canvas), [canvas])
  return run ? <Bands run={run} /> : null
}
