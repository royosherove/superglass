import { backgroundOf } from '../model/backgroundOf'
import { useDoc } from '../store/docStore'
import { Backdrop } from './stage/Backdrop'
import { CameraRig } from './stage/CameraRig'
import { Lights } from './stage/Lights'
import { ViewCube } from './stage/ViewCube'

/**
 * The stage: what makes the scene feel like a whiteboard in the 2D view and like a 3D viewport in the 3D view.
 *
 *   background   the document's own colour (a solid THREE.Color on scene.background: exports rely on that)
 *   Backdrop     a canvas that runs from one colour into another, over that colour and behind everything else
 *   Lights       colour-true lighting, and one soft shadow when the document asks for shadows (stage/lighting.ts)
 *   CameraRig    the two cameras, the controls and `bridge.camera` (stage/Rig.ts); it also drives the dive
 *                through the layers (scene/layerDive.ts), since it is what knows where the camera is
 *   ViewCube     the orientation cube in the corner of the 3D view
 *
 * The layer sheets, their name tabs and the grid live next door in LayerSheets.tsx and follow the rig through
 * stage/viewState.ts.
 */
export function Stage() {
  const background = useDoc((s) => backgroundOf(s.doc))
  return (
    <>
      <color attach="background" args={[background]} />
      <Backdrop />
      <Lights />
      <CameraRig />
      <ViewCube />
    </>
  )
}
