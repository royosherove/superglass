import { CameraControls, OrthographicCamera, PerspectiveCamera } from '@react-three/drei'
import type { CameraControlsImpl } from '@react-three/drei'
import { useFrame, useStore, useThree } from '@react-three/fiber'
import { useLayoutEffect, useRef, useState } from 'react'
import type * as THREE from 'three'
import { viewGoesAlong } from '../viewGoesAlong'
import { FOV_DEG } from './constants'
import { registerRig, Rig } from './Rig'
import { StageControls } from './StageControls'

/**
 * Runs after camera-controls has applied the user's drags for the frame (drei updates it at priority −1) and
 * before every ordinary frame callback, so the rest of the scene always sees this frame's camera.
 * Not positive: a positive priority would take rendering away from react-three-fiber.
 */
const RIG_FRAME_PRIORITY = -0.5

/**
 * The stage's two cameras and its camera controls.
 *
 * Both cameras stay mounted; the rig decides which one is the default camera at any moment and swaps them
 * imperatively, because a swap has to take effect at once (an exporter may render the very next frame) rather than
 * on React's schedule.
 */
export function CameraRig() {
  const [lens, setLens] = useState<THREE.PerspectiveCamera | null>(null)
  const [parallel, setParallel] = useState<THREE.OrthographicCamera | null>(null)
  return (
    <>
      {/* The lens registers itself as the default camera; when the stage unmounts it hands the previous one back. */}
      <PerspectiveCamera ref={setLens} makeDefault fov={FOV_DEG} near={1} far={100000} />
      <OrthographicCamera ref={setParallel} near={1} far={100000} />
      {lens && parallel && <RigDriver lens={lens} parallel={parallel} />}
    </>
  )
}

function RigDriver({ lens, parallel }: { lens: THREE.PerspectiveCamera; parallel: THREE.OrthographicCamera }) {
  const store = useStore()
  const width = useThree((s) => s.size.width)
  const height = useThree((s) => s.size.height)
  const controlsRef = useRef<CameraControlsImpl>(null)
  const rigRef = useRef<Rig | null>(null)

  useLayoutEffect(() => {
    const controls = controlsRef.current
    if (!(controls instanceof StageControls)) return
    const rig = new Rig({ store, controls, lens, parallel })
    rigRef.current = rig
    rig.start()
    const unregister = registerRig(rig)
    return () => {
      unregister()
      rigRef.current = null
      rig.dispose()
    }
  }, [store, lens, parallel])

  useLayoutEffect(viewGoesAlong, [])

  useLayoutEffect(() => {
    rigRef.current?.resize()
  }, [width, height])

  useFrame((_, delta) => rigRef.current?.frame(delta), RIG_FRAME_PRIORITY)

  // `camera` pins the controls to one instance for the life of the stage: without it drei would build a new one
  // (losing the view) every time the default camera changes. The rig points it at the active camera itself.
  return <CameraControls ref={controlsRef} impl={StageControls} camera={lens} makeDefault />
}
